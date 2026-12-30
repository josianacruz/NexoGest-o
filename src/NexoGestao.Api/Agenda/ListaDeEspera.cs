using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Agenda;

// Regras da lista de espera, usadas pela agenda da dona, pelo link do lembrete e pelo link da vaga.
//
// Quando um horário vaga, a vaga vai para a PRIMEIRA da lista (ordem de chegada) que cabe nele: dia e faixa de horário
// que ela aceita, e o serviço dela cabe no tempo livre. Só uma pessoa por vez fica com a vaga "Aguardando"; se ela diz
// que não pode, ou não responde no prazo, a vaga passa para a próxima. Assim nunca duas pessoas ficam com o mesmo horário.
//
// Nada é mandado sozinho (o WhatsApp oficial cobra por mensagem): o sistema monta a mensagem com o link e a dona toca
// em "Enviar". O prazo começa a contar nesse toque. Sem servidor ligado o tempo todo (o Render grátis dorme), o prazo
// vencido é conferido sempre que a dona abre a agenda ou a cliente abre o link.
//
// Tudo no relógio de Brasília, igual à agenda (hora "de parede" marcada como UTC).
public static class ListaDeEspera
{
    // Quanto tempo a cliente tem para responder depois que a dona envia a mensagem.
    public const int MinutosParaResponder = 60;

    public const string TituloOferecer = "Vaga para oferecer à lista de espera";
    public const string TituloEntrou = "Lista de espera: cliente entrou no lugar";
    public const string TituloNinguem = "Lista de espera: ninguém pode nesse horário";
    public const string TituloEntrouNaLista = "Cliente entrou na lista de espera pelo link";
    public const int MaxNaLista = 200;

    public static string GerarToken() => LembretesController.GerarToken();

    private static bool Ativo(StatusAgendamento s) => s is not (StatusAgendamento.Cancelado or StatusAgendamento.Faltou);

    // Minutos livres a partir do horário que vagou: até o próximo atendimento do dia ou o fim do expediente.
    // Zero se outro atendimento já ocupa esse começo.
    public static async Task<int> MinutosLivresAsync(AppDbContext context, DateTime dataHora, int duracaoQueVagou, int? ignorarAgendamentoId = null)
    {
        var dia = DateTime.SpecifyKind(dataHora.Date, DateTimeKind.Utc);
        var doDia = await context.Agendamentos
            .Where(a => a.DataHora >= dia && a.DataHora < dia.AddDays(1))
            .Where(a => a.Status != StatusAgendamento.Cancelado && a.Status != StatusAgendamento.Faltou)
            .Where(a => ignorarAgendamentoId == null || a.Id != ignorarAgendamentoId)
            .Select(a => new { a.DataHora, a.DuracaoMinutos })
            .ToListAsync();

        if (doDia.Any(a => a.DataHora <= dataHora && a.DataHora.AddMinutes(a.DuracaoMinutos) > dataHora))
            return 0;

        DateTime? limite = doDia.Where(a => a.DataHora > dataHora).Select(a => (DateTime?)a.DataHora).Min();
        var janela = await AgendamentoPublicoController.JanelaDoDiaAsync(context, dia);
        if (janela is not null)
        {
            var fimExpediente = AgendamentoPublicoController.CombinarDataHora(dia, janela.Value.Fim);
            // O horário que vagou conta inteiro, mesmo passando do expediente (já estava marcado assim).
            var fim = fimExpediente > dataHora.AddMinutes(duracaoQueVagou) ? fimExpediente : dataHora.AddMinutes(duracaoQueVagou);
            limite = limite is null || fim < limite ? fim : limite;
        }
        limite ??= dataHora.AddMinutes(duracaoQueVagou);
        return Math.Max(0, (int)(limite.Value - dataHora).TotalMinutes);
    }

    private static int? Minutos(string? hora)
    {
        if (!HorarioTrabalho.HoraValida(hora)) return null;
        var p = hora!.Split(':');
        return int.Parse(p[0]) * 60 + int.Parse(p[1]);
    }

    // A pessoa da lista aceita esse horário? (dia e faixa de horário que ela escolheu)
    public static bool AceitaHorario(EsperaAgenda e, DateTime dataHora)
    {
        if (e.Dia is { } dia && dia.Date != dataHora.Date)
            return false;
        var inicio = dataHora.Hour * 60 + dataHora.Minute;
        if (Minutos(e.HoraDe) is { } de && inicio < de)
            return false;
        if (Minutos(e.HoraAte) is { } ate && inicio + e.DuracaoMinutos > ate)
            return false;
        return true;
    }

    // Oferece o horário para a próxima da lista que cabe nele. Devolve a oferta criada (ou nula se ninguém cabe ou se a
    // vaga já está com alguém). Não salva: quem chama salva junto com o que mudou.
    public static async Task<OfertaDeVaga?> OferecerProximaAsync(AppDbContext context, int empresaId, DateTime dataHora, int duracaoQueVagou, int? agendamentoCanceladoId, DateTime agora, bool avisarSeNinguem = false)
    {
        if (dataHora <= agora)
            return null;
        // Uma pessoa por vez: se a vaga desse horário já está com alguém, espera a resposta dela.
        var jaOferecida = await context.OfertasDeVaga.AnyAsync(o => o.DataHora == dataHora && o.Status == StatusOferta.Aguardando)
                          || context.OfertasDeVaga.Local.Any(o => o.EmpresaId == empresaId && o.DataHora == dataHora && o.Status == StatusOferta.Aguardando);
        if (jaOferecida)
            return null;

        var livres = await MinutosLivresAsync(context, dataHora, duracaoQueVagou);
        if (livres <= 0)
            return null;

        // Quem já recebeu este mesmo horário (e disse que não pode ou não respondeu) não recebe de novo.
        var jaTiveram = await context.OfertasDeVaga.Where(o => o.DataHora == dataHora).Select(o => o.EsperaId).ToListAsync();
        int? clienteQueVagou = agendamentoCanceladoId is null ? null
            : await context.Agendamentos.Where(a => a.Id == agendamentoCanceladoId).Select(a => (int?)a.ClienteId).FirstOrDefaultAsync();

        var fila = await context.EsperasAgenda
            .Where(e => e.Status == StatusEspera.Esperando && e.DuracaoMinutos <= livres)
            .Where(e => e.Dia == null || e.Dia == DateTime.SpecifyKind(dataHora.Date, DateTimeKind.Utc))
            .OrderBy(e => e.DataCriacao).ThenBy(e => e.Id)
            .ToListAsync();

        foreach (var e in fila)
        {
            if (jaTiveram.Contains(e.Id) || e.ClienteId == clienteQueVagou || !AceitaHorario(e, dataHora))
                continue;
            // Ela já tem outro horário que bate com esse? Então não oferece.
            var fim = dataHora.AddMinutes(e.DuracaoMinutos);
            var dia = DateTime.SpecifyKind(dataHora.Date, DateTimeKind.Utc);
            var choca = (await context.Agendamentos
                    .Where(a => a.ClienteId == e.ClienteId && a.DataHora >= dia && a.DataHora < dia.AddDays(1))
                    .Where(a => a.Status != StatusAgendamento.Cancelado && a.Status != StatusAgendamento.Faltou)
                    .Select(a => new { a.DataHora, a.DuracaoMinutos }).ToListAsync())
                .Any(a => a.DataHora < fim && dataHora < a.DataHora.AddMinutes(a.DuracaoMinutos));
            if (choca)
                continue;

            var oferta = new OfertaDeVaga
            {
                EmpresaId = empresaId,
                EsperaId = e.Id,
                AgendamentoCanceladoId = agendamentoCanceladoId,
                DataHora = dataHora,
                Token = GerarToken(),
                CriadaEm = agora,
            };
            e.Status = StatusEspera.Oferecida;
            context.OfertasDeVaga.Add(oferta);
            var nome = await context.Clientes.Where(c => c.Id == e.ClienteId).Select(c => c.Nome).FirstOrDefaultAsync() ?? "";
            Avisar(context, empresaId, TituloOferecer, nome, e.ServicoNome, dataHora, agendamentoCanceladoId);
            return oferta;
        }

        if (avisarSeNinguem && fila.Count > 0)
            Avisar(context, empresaId, TituloNinguem, "", "", dataHora, agendamentoCanceladoId);
        return null;
    }

    // Um horário ficou livre (cancelou ou remarcou) e a mudança JÁ FOI SALVA: chama a lista de espera e salva a oferta.
    // Nunca atrapalha o cancelamento: se algo der errado aqui, o horário continua cancelado e a dona pode tocar em
    // "Oferecer à lista de espera" na agenda.
    public static async Task AoVagarAsync(AppDbContext context, Agendamento vagou, DateTime dataHoraQueVagou, DateTime agora)
    {
        try
        {
            if (!await context.EsperasAgenda.AnyAsync(e => e.Status == StatusEspera.Esperando))
                return;
            var oferta = await OferecerProximaAsync(context, vagou.EmpresaId, dataHoraQueVagou, vagou.DuracaoMinutos, vagou.Id, agora);
            if (oferta is not null)
                await context.SaveChangesAsync();
        }
        catch (Exception)
        {
            foreach (var e in context.ChangeTracker.Entries().Where(x => x.Entity is OfertaDeVaga or Notificacao && x.State == EntityState.Added).ToList())
                e.State = EntityState.Detached;
        }
    }

    // Pessoa nova na lista: horários cancelados dos próximos 15 dias, ainda livres e sem vaga em andamento, podem servir
    // para ela (ou para quem chegou antes dela). Não salva.
    public static async Task<OfertaDeVaga?> OferecerVagasAbertasAsync(AppDbContext context, EsperaAgenda espera, DateTime agora)
    {
        var ate = agora.Date.AddDays(15);
        var cancelados = await context.Agendamentos
            .Where(a => a.Status == StatusAgendamento.Cancelado && a.DataHora > agora && a.DataHora < ate)
            .Where(a => espera.Dia == null || (a.DataHora >= espera.Dia && a.DataHora < espera.Dia.Value.AddDays(1)))
            .OrderBy(a => a.DataHora)
            .Take(30)
            .ToListAsync();
        foreach (var c in cancelados)
        {
            var oferta = await OferecerProximaAsync(context, c.EmpresaId, c.DataHora, c.DuracaoMinutos, c.Id, agora);
            if (oferta is not null)
                return oferta;
            if (espera.Status != StatusEspera.Esperando)
                break;
        }
        return null;
    }

    // Prazo vencido, horário que passou ou que alguém já ocupou: fecha a oferta e passa para a próxima.
    // Chamado quando a dona abre a agenda e quando a cliente abre o link (o servidor grátis não fica ligado o tempo todo).
    public static async Task<bool> ConferirAsync(AppDbContext context, DateTime agora)
    {
        var mudou = false;

        // Quem marcou um dia que já passou sai da lista sozinha.
        var hoje = DateTime.SpecifyKind(agora.Date, DateTimeKind.Utc);
        var vencidas = await context.EsperasAgenda.Where(e => e.Status == StatusEspera.Esperando && e.Dia != null && e.Dia < hoje).ToListAsync();
        foreach (var e in vencidas)
        {
            e.Status = StatusEspera.Saiu;
            e.DataSaida = agora;
            mudou = true;
        }

        var abertas = await context.OfertasDeVaga.Include(o => o.Espera)
            .Where(o => o.Status == StatusOferta.Aguardando)
            .OrderBy(o => o.CriadaEm)
            .ToListAsync();
        foreach (var o in abertas)
        {
            if (o.DataHora <= agora)
            {
                Fechar(o, StatusOferta.Cancelada, agora);
                mudou = true;
                continue;
            }
            var livres = await MinutosLivresAsync(context, o.DataHora, o.Espera.DuracaoMinutos);
            if (livres < o.Espera.DuracaoMinutos)
            {
                // Alguém já ocupou o horário (a dona marcou outra pessoa ou a cliente voltou atrás).
                Fechar(o, StatusOferta.Cancelada, agora);
                mudou = true;
                continue;
            }
            if (o.ExpiraEm is { } expira && expira <= agora)
            {
                Fechar(o, StatusOferta.SemResposta, agora);
                await context.SaveChangesAsync();
                await OferecerProximaAsync(context, o.EmpresaId, o.DataHora, await DuracaoQueVagouAsync(context, o), o.AgendamentoCanceladoId, agora, avisarSeNinguem: true);
                mudou = true;
            }
        }

        if (mudou)
            await context.SaveChangesAsync();
        return mudou;
    }

    public static async Task<int> DuracaoQueVagouAsync(AppDbContext context, OfertaDeVaga o)
    {
        if (o.AgendamentoCanceladoId is { } id)
        {
            var d = await context.Agendamentos.Where(a => a.Id == id).Select(a => (int?)a.DuracaoMinutos).FirstOrDefaultAsync();
            if (d is > 0) return d.Value;
        }
        return o.Espera?.DuracaoMinutos ?? 30;
    }

    // Fecha a oferta e devolve a pessoa para a lista (ela continua esperando outro horário).
    public static void Fechar(OfertaDeVaga o, StatusOferta status, DateTime agora)
    {
        o.Status = status;
        o.RespondidaEm = agora;
        if (o.Espera is { Status: StatusEspera.Oferecida } e)
            e.Status = StatusEspera.Esperando;
    }

    // A dona tocou em "Enviar": começa o prazo (nunca passa do próprio horário). Tocar de novo não renova o prazo.
    public static void MarcarEnviada(OfertaDeVaga o, DateTime agora)
    {
        if (o.EnviadaEm is not null)
            return;
        o.EnviadaEm = agora;
        var prazo = agora.AddMinutes(MinutosParaResponder);
        o.ExpiraEm = prazo < o.DataHora ? prazo : o.DataHora;
    }

    public static void Avisar(AppDbContext context, int empresaId, string titulo, string clienteNome, string servicoNome, DateTime dataHora, int? agendamentoId) =>
        context.Notificacoes.Add(new Notificacao
        {
            EmpresaId = empresaId,
            Titulo = titulo,
            ClienteNome = clienteNome,
            ServicoNome = servicoNome,
            DataHoraAgendamento = dataHora,
            AgendamentoId = agendamentoId,
        });
}
