using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Agenda;

// O link da vaga oferecida para quem está na lista de espera, sem login: a cliente aceita o horário ou diz que não pode.
// Só o código secreto do link abre a vaga. A página mostra o primeiro nome, o serviço, o dia e a hora, e mais nada.
// Ao aceitar, o horário entra na agenda já confirmado; ao recusar (ou vencer o prazo), a vaga vai para a próxima da lista.
[ApiController]
[Route("api/publico/espera/{token}")]
[EnableRateLimiting("publico")]
// Página pública (sem login), de propósito: o login obrigatório por padrão não vale aqui.
[Microsoft.AspNetCore.Authorization.AllowAnonymous]
public class OfertaPublicaController : ControllerBase
{
    private readonly AppDbContext Context;

    public OfertaPublicaController(AppDbContext context)
    {
        Context = context;
    }

    // Hora "de agora" no jeito da agenda (Brasília). Os testes trocam para um relógio fixo.
    public Func<DateTime> Agora { get; set; } = ContasDoSalao.AgoraBrasilia;

    private async Task<OfertaDeVaga?> BuscarAsync(string token)
    {
        if (string.IsNullOrWhiteSpace(token) || token.Length > 64)
            return null;
        var empresaId = await Context.OfertasDeVaga.IgnoreQueryFilters().Where(o => o.Token == token).Select(o => (int?)o.EmpresaId).FirstOrDefaultAsync();
        if (empresaId is null)
            return null;
        Context.EmpresaAtualId = empresaId; // daqui em diante tudo fica preso a esta loja
        // Loja que não usa (ou desligou) a agenda: o link não abre. Loja antiga sem configuração de módulos segue liberada.
        var temConfiguracao = await Context.ModulosEmpresa.AnyAsync(m => m.EmpresaId == empresaId);
        if (temConfiguracao && !await Context.ModulosEmpresa.AnyAsync(m => m.EmpresaId == empresaId && m.Modulo == Modulo.Agenda && m.Habilitado))
            return null;
        // Prazo vencido ou horário que alguém ocupou: fecha antes de mostrar (e passa a vaga para a próxima).
        await ListaDeEspera.ConferirAsync(Context, Agora());
        return await Context.OfertasDeVaga.Include(o => o.Espera).FirstOrDefaultAsync(o => o.Token == token);
    }

    private static string PrimeiroNome(string nome) => (nome ?? "").Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? "";

    private static string Mensagem(StatusOferta s) => s switch
    {
        StatusOferta.Aceita => "Pronto! Esse horário é seu.",
        StatusOferta.Recusada => "Tudo bem! Você continua na lista de espera.",
        StatusOferta.SemResposta => "O prazo para responder acabou e o horário foi oferecido para outra pessoa. Você continua na lista de espera.",
        _ => "Esse horário não está mais disponível. Você continua na lista de espera.",
    };

    [EnableRateLimiting("publico-leitura")]
    [HttpGet]
    public async Task<IActionResult> Obter(string token)
    {
        var o = await BuscarAsync(token);
        if (o is null)
            return NotFound(new { mensagem = "Link inválido." });

        var empresa = await Context.Empresas.AsNoTracking().Where(e => e.Id == o.EmpresaId).Select(e => new { e.Nome, e.WhatsApp }).FirstAsync();
        var nome = await Context.Clientes.Where(c => c.Id == o.Espera.ClienteId).Select(c => c.Nome).FirstOrDefaultAsync() ?? "";

        return Ok(new
        {
            empresaNome = empresa.Nome,
            empresaWhatsApp = empresa.WhatsApp,
            primeiroNome = PrimeiroNome(nome),
            servicoNome = o.Espera.ServicoNome,
            dataHora = o.DataHora,
            duracaoMinutos = o.Espera.DuracaoMinutos,
            status = o.Status.ToString(),
            expiraEm = o.ExpiraEm,
            mensagem = o.Status == StatusOferta.Aguardando ? null : Mensagem(o.Status),
        });
    }

    [HttpPost("aceitar")]
    public async Task<IActionResult> Aceitar(string token)
    {
        var o = await BuscarAsync(token);
        if (o is null)
            return NotFound(new { mensagem = "Link inválido." });
        if (o.Status == StatusOferta.Aceita)
            return Ok(new { status = o.Status.ToString(), dataHora = o.DataHora });
        if (o.Status != StatusOferta.Aguardando)
            return Conflict(new { mensagem = Mensagem(o.Status) });
        if (await TesteGratis.EmpresaParadaAsync(Context, o.EmpresaId))
            return Conflict(new { mensagem = TesteGratis.MensagemLinkParado });

        // Mesma trava da página de agendar: quem marca no mesmo dia da mesma loja entra um de cada vez.
        // (O banco de teste em memória não tem transação nem trava; lá o passo é pulado.)
        await using var transacao = Context.Database.IsRelational() ? await Context.Database.BeginTransactionAsync() : null;
        if (transacao is not null)
        {
            await ConcorrenciaUtil.TravarChaveAsync(Context, ConcorrenciaUtil.ChaveAgenda(o.EmpresaId, o.DataHora));
            await ConcorrenciaUtil.TravarChaveAsync(Context, $"oferta:{o.Id}");
            await Context.Entry(o).ReloadAsync();
            if (o.Status == StatusOferta.Aceita)
                return Ok(new { status = o.Status.ToString(), dataHora = o.DataHora });
            if (o.Status != StatusOferta.Aguardando)
                return Conflict(new { mensagem = Mensagem(o.Status) });
        }

        var agora = Agora();
        var livres = await ListaDeEspera.MinutosLivresAsync(Context, o.DataHora, o.Espera.DuracaoMinutos);
        if (o.DataHora <= agora || livres < o.Espera.DuracaoMinutos)
        {
            ListaDeEspera.Fechar(o, StatusOferta.Cancelada, agora);
            await Context.SaveChangesAsync();
            if (transacao is not null)
                await transacao.CommitAsync();
            return Conflict(new { mensagem = Mensagem(StatusOferta.Cancelada) });
        }

        var novo = new Agendamento
        {
            EmpresaId = o.EmpresaId,
            ClienteId = o.Espera.ClienteId,
            ServicoId = o.Espera.ServicoId,
            ServicoNome = o.Espera.ServicoNome,
            DataHora = o.DataHora,
            DuracaoMinutos = o.Espera.DuracaoMinutos,
            Valor = o.Espera.Valor,
            // Ela mesma escolheu o horário agora: já entra confirmado.
            Status = StatusAgendamento.Confirmado,
            Origem = OrigemAgendamento.ListaDeEspera,
            EntrouNoLugarDeId = o.AgendamentoCanceladoId,
        };
        Context.Agendamentos.Add(novo);
        o.Status = StatusOferta.Aceita;
        o.RespondidaEm = agora;
        o.Espera.Status = StatusEspera.EntrouNoLugar;
        o.Espera.DataSaida = agora;
        await Context.SaveChangesAsync();
        o.AgendamentoNovoId = novo.Id;

        var nome = await Context.Clientes.Where(c => c.Id == o.Espera.ClienteId).Select(c => c.Nome).FirstOrDefaultAsync() ?? "";
        ListaDeEspera.Avisar(Context, o.EmpresaId, ListaDeEspera.TituloEntrou, nome, novo.ServicoNome, novo.DataHora, novo.Id);
        await Context.SaveChangesAsync();
        if (transacao is not null)
            await transacao.CommitAsync();

        return Ok(new { status = o.Status.ToString(), dataHora = o.DataHora });
    }

    [HttpPost("recusar")]
    public async Task<IActionResult> Recusar(string token)
    {
        var o = await BuscarAsync(token);
        if (o is null)
            return NotFound(new { mensagem = "Link inválido." });
        if (o.Status == StatusOferta.Recusada)
            return Ok(new { status = o.Status.ToString() });
        if (o.Status != StatusOferta.Aguardando)
            return Conflict(new { mensagem = Mensagem(o.Status) });

        var agora = Agora();
        ListaDeEspera.Fechar(o, StatusOferta.Recusada, agora);
        await Context.SaveChangesAsync();
        // A vaga vai para a próxima da lista.
        await ListaDeEspera.OferecerProximaAsync(Context, o.EmpresaId, o.DataHora, await ListaDeEspera.DuracaoQueVagouAsync(Context, o), o.AgendamentoCanceladoId, agora, avisarSeNinguem: true);
        await Context.SaveChangesAsync();
        return Ok(new { status = o.Status.ToString() });
    }
}
