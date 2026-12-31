using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Agenda;

public record RemarcarPeloLembreteRequest(DateTime Data, string Hora);
public record DuvidaPeloLembreteRequest(string? Texto);

// O link do lembrete do dia anterior, sem login: a cliente confirma, remarca ou cancela o PRÓPRIO horário.
// Só o código secreto do link abre o horário. A página mostra o primeiro nome, o serviço, o dia e a hora, e mais nada:
// nem o celular, nem outros horários com nome de ninguém (os horários livres saem só como "09:00", "10:00"...).
// As regras da loja valem aqui: cancelar ou remarcar em cima da hora, numa loja que cobra por isso, só falando com ela.
[ApiController]
[Route("api/publico/lembretes/{token}")]
[EnableRateLimiting("publico")]
// Página pública (sem login), de propósito: o login obrigatório por padrão não vale aqui.
[Microsoft.AspNetCore.Authorization.AllowAnonymous]
public class LembretePublicoController : ControllerBase
{
    public const string TituloConfirmou = "Cliente confirmou pelo lembrete";
    public const string TituloCancelou = "Cliente cancelou pelo lembrete";
    public const string TituloRemarcou = "Cliente remarcou pelo lembrete";
    public const string TituloDuvida = "Cliente tem uma dúvida";
    public const int MinDuvida = 3;
    // Dúvidas por horário a cada 24 horas: o sininho da dona não vira caixa de spam.
    public const int MaxDuvidasPorDia = 5;
    public const int DiasParaRemarcar = 60;

    private readonly AppDbContext Context;

    public LembretePublicoController(AppDbContext context)
    {
        Context = context;
    }

    // Hora "de agora" no jeito da agenda (hora de Brasília). Os testes trocam para um relógio fixo.
    public Func<DateTime> Agora { get; set; } = ContasDoSalao.AgoraBrasilia;

    private async Task<Agendamento?> BuscarAsync(string token)
    {
        if (string.IsNullOrWhiteSpace(token) || token.Length > 64)
            return null;
        var a = await Context.Agendamentos.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.TokenLembrete == token);
        if (a is null)
            return null;
        Context.EmpresaAtualId = a.EmpresaId; // daqui em diante tudo fica preso a esta loja
        // Loja que não usa (ou desligou) a agenda: o link não abre. Loja antiga sem configuração de módulos segue liberada.
        var temConfiguracao = await Context.ModulosEmpresa.AnyAsync(m => m.EmpresaId == a.EmpresaId);
        if (temConfiguracao && !await Context.ModulosEmpresa.AnyAsync(m => m.EmpresaId == a.EmpresaId && m.Modulo == Modulo.Agenda && m.Habilitado))
            return null;
        return a;
    }

    // O que a cliente pode fazer agora, já com as regras da loja.
    internal record Regras(bool Encerrado, bool PodeConfirmar, bool PodeMudar, bool FalarComALoja, int HorasMinimas);

    private async Task<Regras> RegrasAsync(Agendamento a)
    {
        var config = await Context.ConfiguracoesAgenda.AsNoTracking().FirstOrDefaultAsync(c => c.EmpresaId == a.EmpresaId);
        var horasMinimas = config?.HorasMinimasCancelamento ?? 24;
        var cobra = (config?.CobrarCancelamentoForaPrazo ?? false) && a.Valor > 0;
        var agora = Agora();

        var aberto = a.Status is StatusAgendamento.Agendado or StatusAgendamento.Confirmado;
        var encerrado = !aberto || a.DataHora <= agora;
        var foraDoPrazo = (a.DataHora - agora).TotalHours < horasMinimas;
        // Loja que cobra cancelamento em cima da hora: a cliente não desmarca sozinha, conversa com a loja.
        var falar = !encerrado && foraDoPrazo && cobra;
        return new Regras(encerrado, !encerrado && a.Status == StatusAgendamento.Agendado, !encerrado && !falar, falar, horasMinimas);
    }

    private static string PrimeiroNome(string nome) => (nome ?? "").Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? "";

    private void Avisar(Agendamento a, string titulo, string clienteNome) => Context.Notificacoes.Add(new Notificacao
    {
        EmpresaId = a.EmpresaId,
        Titulo = titulo,
        ClienteNome = clienteNome,
        ServicoNome = a.ServicoNome,
        DataHoraAgendamento = a.DataHora,
        AgendamentoId = a.Id,
    });

    [EnableRateLimiting("publico-leitura")]
    [HttpGet]
    public async Task<IActionResult> Obter(string token)
    {
        var a = await BuscarAsync(token);
        if (a is null)
            return NotFound(new { mensagem = "Link inválido." });

        var empresa = await Context.Empresas.AsNoTracking().Where(e => e.Id == a.EmpresaId).Select(e => new { e.Nome, e.WhatsApp }).FirstAsync();
        var nome = await Context.Clientes.Where(c => c.Id == a.ClienteId).Select(c => c.Nome).FirstOrDefaultAsync() ?? "";
        var r = await RegrasAsync(a);

        return Ok(new
        {
            empresaNome = empresa.Nome,
            empresaWhatsApp = empresa.WhatsApp,
            primeiroNome = PrimeiroNome(nome),
            servicoNome = a.ServicoNome,
            dataHora = a.DataHora,
            duracaoMinutos = a.DuracaoMinutos,
            status = a.Status.ToString(),
            resposta = a.RespostaCliente?.ToString(),
            passou = a.DataHora <= Agora(),
            podeConfirmar = r.PodeConfirmar,
            podeMudar = r.PodeMudar,
            falarComALoja = r.FalarComALoja,
            horasMinimasCancelamento = r.HorasMinimas,
        });
    }

    [HttpPost("confirmar")]
    public async Task<IActionResult> Confirmar(string token)
    {
        var a = await BuscarAsync(token);
        if (a is null)
            return NotFound(new { mensagem = "Link inválido." });

        // Toque repetido: já está confirmado, nada muda e ninguém é avisado de novo.
        if (a.Status == StatusAgendamento.Confirmado && a.DataHora > Agora())
            return Ok(new { status = a.Status.ToString() });

        var r = await RegrasAsync(a);
        if (!r.PodeConfirmar)
            return Conflict(new { mensagem = r.Encerrado ? "Esse horário não pode mais ser confirmado." : "Esse horário já está confirmado." });

        a.Status = StatusAgendamento.Confirmado;
        a.RespostaCliente = RespostaLembrete.Confirmou;
        a.RespostaClienteEm = DateTime.UtcNow;
        var nome = await Context.Clientes.Where(c => c.Id == a.ClienteId).Select(c => c.Nome).FirstOrDefaultAsync() ?? "";
        Avisar(a, TituloConfirmou, nome);
        await Context.SaveChangesAsync();
        return Ok(new { status = a.Status.ToString() });
    }

    [HttpPost("cancelar")]
    public async Task<IActionResult> Cancelar(string token)
    {
        var a = await BuscarAsync(token);
        if (a is null)
            return NotFound(new { mensagem = "Link inválido." });

        if (a.Status == StatusAgendamento.Cancelado)
            return Ok(new { status = a.Status.ToString() });

        var r = await RegrasAsync(a);
        if (r.FalarComALoja)
            return Conflict(new { mensagem = $"Para cancelar com menos de {r.HorasMinimas} horas, fale com a loja pelo WhatsApp." });
        if (!r.PodeMudar)
            return Conflict(new { mensagem = "Esse horário não pode mais ser cancelado por aqui." });

        a.Status = StatusAgendamento.Cancelado;
        a.RespostaCliente = RespostaLembrete.Cancelou;
        a.RespostaClienteEm = DateTime.UtcNow;
        var nome = await Context.Clientes.Where(c => c.Id == a.ClienteId).Select(c => c.Nome).FirstOrDefaultAsync() ?? "";
        Avisar(a, TituloCancelou, nome);
        await Context.SaveChangesAsync();
        // O horário ficou livre: oferece para a próxima da lista de espera.
        await ListaDeEspera.AoVagarAsync(Context, a, a.DataHora, Agora());
        return Ok(new { status = a.Status.ToString() });
    }

    // Horários livres de um dia para remarcar: a mesma duração do horário de hoje, dentro do expediente da loja,
    // sem contar o próprio horário como ocupado.
    [EnableRateLimiting("publico-leitura")]
    [HttpGet("horarios")]
    public async Task<IActionResult> Horarios(string token, [FromQuery] DateTime data)
    {
        var a = await BuscarAsync(token);
        if (a is null)
            return NotFound(new { mensagem = "Link inválido." });
        var r = await RegrasAsync(a);
        if (!r.PodeMudar || await TesteGratis.EmpresaParadaAsync(Context, a.EmpresaId))
            return Ok(Array.Empty<string>());

        var dia = DateTime.SpecifyKind(data.Date, DateTimeKind.Utc);
        var agora = Agora();
        if (dia < agora.Date || dia > agora.Date.AddDays(DiasParaRemarcar))
            return Ok(Array.Empty<string>());
        var janela = await AgendamentoPublicoController.JanelaDoDiaAsync(Context, dia);
        if (janela is null)
            return Ok(Array.Empty<string>());

        var ocupados = await OcupadosDoDiaAsync(dia, a.Id);
        return Ok(AgendamentoPublicoController.HorariosLivres(
            AgendamentoPublicoController.CombinarDataHora(dia, janela.Value.Inicio),
            AgendamentoPublicoController.CombinarDataHora(dia, janela.Value.Fim),
            a.DuracaoMinutos, agora, ocupados));
    }

    private async Task<List<(DateTime, int)>> OcupadosDoDiaAsync(DateTime dia, int ignorarId)
    {
        var proximo = dia.AddDays(1);
        var lista = await Context.Agendamentos
            .Where(x => x.Id != ignorarId && x.Status != StatusAgendamento.Cancelado && x.DataHora >= dia && x.DataHora < proximo)
            .Select(x => new { x.DataHora, x.DuracaoMinutos })
            .ToListAsync();
        return lista.Select(x => (x.DataHora, x.DuracaoMinutos)).ToList();
    }

    [HttpPost("remarcar")]
    public async Task<IActionResult> Remarcar(string token, RemarcarPeloLembreteRequest request)
    {
        var a = await BuscarAsync(token);
        if (a is null)
            return NotFound(new { mensagem = "Link inválido." });
        if (await TesteGratis.EmpresaParadaAsync(Context, a.EmpresaId))
            return Conflict(new { mensagem = TesteGratis.MensagemLinkParado });

        var r = await RegrasAsync(a);
        if (r.FalarComALoja)
            return Conflict(new { mensagem = $"Para remarcar com menos de {r.HorasMinimas} horas, fale com a loja pelo WhatsApp." });
        if (!r.PodeMudar)
            return Conflict(new { mensagem = "Esse horário não pode mais ser remarcado por aqui." });

        if (!HorarioTrabalho.HoraValida(request.Hora))
            return BadRequest(new { mensagem = "Horário inválido." });
        var novo = AgendamentoPublicoController.CombinarDataHora(request.Data, request.Hora);
        var agora = Agora();
        if (novo < agora)
            return BadRequest(new { mensagem = "Esse horário já passou." });
        if (novo.Date > agora.Date.AddDays(DiasParaRemarcar))
            return BadRequest(new { mensagem = $"Escolha um dia nos próximos {DiasParaRemarcar} dias." });
        if (novo == a.DataHora)
            return BadRequest(new { mensagem = "Esse já é o seu horário. Escolha outro." });

        // Só vale o que a página oferece: a grade do serviço dentro do expediente do dia.
        var janela = await AgendamentoPublicoController.JanelaDoDiaAsync(Context, novo.Date);
        if (janela is null)
            return BadRequest(new { mensagem = "Não atendemos nesse dia. Escolha outro dia." });
        var grade = AgendamentoPublicoController.GradeDoDia(
            AgendamentoPublicoController.CombinarDataHora(novo.Date, janela.Value.Inicio),
            AgendamentoPublicoController.CombinarDataHora(novo.Date, janela.Value.Fim), a.DuracaoMinutos);
        if (!grade.Contains(novo))
            return BadRequest(new { mensagem = "Esse horário está fora do nosso horário de atendimento. Escolha outro." });

        // Mesma trava da página de agendar: quem marca no mesmo dia da mesma loja entra um de cada vez.
        // (O banco de teste em memória não tem transação nem trava; lá o passo é pulado.)
        await using var transacao = Context.Database.IsRelational() ? await Context.Database.BeginTransactionAsync() : null;
        if (transacao is not null)
        {
            await ConcorrenciaUtil.TravarChaveAsync(Context, ConcorrenciaUtil.ChaveAgenda(a.EmpresaId, novo));
            await Context.Entry(a).ReloadAsync();
            if (a.Status is not (StatusAgendamento.Agendado or StatusAgendamento.Confirmado))
                return Conflict(new { mensagem = "Esse horário não pode mais ser remarcado por aqui." });
        }

        var fim = novo.AddMinutes(a.DuracaoMinutos);
        var ocupados = await OcupadosDoDiaAsync(novo.Date, a.Id);
        if (ocupados.Any(o => o.Item1 < fim && novo < o.Item1.AddMinutes(o.Item2)))
            return Conflict(new { mensagem = "Esse horário acabou de ficar indisponível. Escolha outro horário." });

        var horarioAntigo = a.DataHora;
        a.DataHora = novo;
        a.HoraChegada = null;
        a.Status = StatusAgendamento.Confirmado; // foi ela quem escolheu o horário novo
        a.RespostaCliente = RespostaLembrete.Remarcou;
        a.RespostaClienteEm = DateTime.UtcNow;
        var nome = await Context.Clientes.Where(c => c.Id == a.ClienteId).Select(c => c.Nome).FirstOrDefaultAsync() ?? "";
        Avisar(a, TituloRemarcou, nome);
        await Context.SaveChangesAsync();
        if (transacao is not null)
            await transacao.CommitAsync();
        // O horário antigo ficou livre: oferece para a próxima da lista de espera.
        await ListaDeEspera.AoVagarAsync(Context, a, horarioAntigo, Agora());

        return Ok(new { dataHora = a.DataHora, status = a.Status.ToString() });
    }
    // "Tenho uma dúvida": a pergunta vai para o sininho da loja, que responde pelo WhatsApp com um toque.
    // Vale enquanto o horário não passou, mesmo cancelado (a dúvida pode ser sobre isso).
    [HttpPost("duvida")]
    public async Task<IActionResult> Duvida(string token, DuvidaPeloLembreteRequest request)
    {
        var a = await BuscarAsync(token);
        if (a is null)
            return NotFound(new { mensagem = "Link inválido." });

        var texto = (request.Texto ?? "").Trim();
        if (texto.Length < MinDuvida)
            return BadRequest(new { mensagem = "Escreva a sua dúvida." });
        if (texto.Length > Notificacao.MaxTexto)
            return BadRequest(new { mensagem = $"A dúvida pode ter até {Notificacao.MaxTexto} letras." });
        if (a.DataHora.AddHours(12) < Agora())
            return Conflict(new { mensagem = "Esse horário já passou. Fale com a loja pelo WhatsApp." });

        var desde = DateTime.UtcNow.AddDays(-1);
        var enviadas = await Context.Notificacoes.CountAsync(n => n.AgendamentoId == a.Id && n.Titulo == TituloDuvida && n.DataCriacao >= desde);
        if (enviadas >= MaxDuvidasPorDia)
            return Conflict(new { mensagem = "Você já mandou várias dúvidas hoje. A loja vai te responder pelo WhatsApp." });

        var nome = await Context.Clientes.Where(c => c.Id == a.ClienteId).Select(c => c.Nome).FirstOrDefaultAsync() ?? "";
        Context.Notificacoes.Add(new Notificacao
        {
            EmpresaId = a.EmpresaId,
            Titulo = TituloDuvida,
            ClienteNome = nome,
            ServicoNome = a.ServicoNome,
            DataHoraAgendamento = a.DataHora,
            AgendamentoId = a.Id,
            Texto = texto,
        });
        await Context.SaveChangesAsync();
        return Ok(new { enviada = true });
    }
}
