using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Agenda;

public record EntrarNaEsperaRequest(int ClienteId, int? ServicoId, string? ServicoNome, int? DuracaoMinutos, DateTime? Dia, string? HoraDe, string? HoraAte);
public record OferecerVagaRequest(int AgendamentoId);

// Lado da dona: a lista de espera da agenda e as vagas oferecidas. A regra (quem recebe, uma por vez, prazo) fica
// em ListaDeEspera; o link da cliente fica no OfertaPublicaController. Só para quem tem a Agenda ligada (salão).
[ApiController]
[Route("api/empresas/{empresaId:int}/agenda/espera")]
[Authorize]
public class EsperaController : TenantControllerBase
{
    public EsperaController(AppDbContext context) : base(context) { }

    // Hora "de agora" no jeito da agenda (Brasília). Os testes trocam para um relógio fixo.
    public Func<DateTime> Agora { get; set; } = ContasDoSalao.AgoraBrasilia;

    public const int MaxNaLista = 200;

    [HttpGet]
    public async Task<IActionResult> Listar(int empresaId)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresa is null)
            return Forbid();

        var agora = Agora();
        await ListaDeEspera.ConferirAsync(Context, agora);

        var esperando = await Context.EsperasAgenda
            .Where(e => e.Status == StatusEspera.Esperando || e.Status == StatusEspera.Oferecida)
            .OrderBy(e => e.DataCriacao).ThenBy(e => e.Id)
            .Select(e => new
            {
                e.Id,
                e.ClienteId,
                ClienteNome = e.Cliente.Nome,
                ClienteTelefone = e.Cliente.Telefone,
                e.ServicoId,
                e.ServicoNome,
                e.DuracaoMinutos,
                e.Dia,
                e.HoraDe,
                e.HoraAte,
                Status = e.Status.ToString(),
                e.DataCriacao,
            })
            .ToListAsync();

        // Vagas oferecidas: as que esperam resposta e as dos últimos 7 dias (para a agenda mostrar quem entrou no lugar).
        var desde = agora.Date.AddDays(-7);
        var ofertas = await Context.OfertasDeVaga
            .Where(o => o.Status == StatusOferta.Aguardando || o.CriadaEm >= desde)
            .OrderByDescending(o => o.CriadaEm).ThenByDescending(o => o.Id)
            .Take(100)
            .Select(o => new
            {
                o.Id,
                o.EsperaId,
                ClienteNome = o.Espera.Cliente.Nome,
                ClienteTelefone = o.Espera.Cliente.Telefone,
                o.Espera.ServicoNome,
                o.DataHora,
                o.AgendamentoCanceladoId,
                o.AgendamentoNovoId,
                Status = o.Status.ToString(),
                Token = o.Status == StatusOferta.Aguardando ? o.Token : null,
                o.EnviadaEm,
                o.ExpiraEm,
                o.RespondidaEm,
            })
            .ToListAsync();

        return Ok(new { esperando, ofertas, minutosParaResponder = ListaDeEspera.MinutosParaResponder });
    }

    [HttpPost]
    public async Task<IActionResult> Entrar(int empresaId, EntrarNaEsperaRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresa is null)
            return Forbid();

        var cliente = await Context.Clientes.FirstOrDefaultAsync(c => c.Id == request.ClienteId);
        if (cliente is null)
            return BadRequest(new { mensagem = "Escolha a cliente." });

        string nome;
        int duracao;
        decimal valor = 0;
        int? servicoId = null;
        if (request.ServicoId is { } sid)
        {
            var servico = await Context.Servicos.FirstOrDefaultAsync(s => s.Id == sid && s.Ativo);
            if (servico is null)
                return BadRequest(new { mensagem = "Serviço não encontrado." });
            servicoId = servico.Id;
            nome = servico.Nome;
            duracao = servico.DuracaoMinutos;
            valor = servico.Preco;
        }
        else
        {
            nome = (request.ServicoNome ?? "").Trim();
            duracao = request.DuracaoMinutos ?? 0;
            if (nome.Length == 0)
                return BadRequest(new { mensagem = "Escolha o serviço." });
        }
        if (nome.Length > EsperaAgenda.MaxServicoNome)
            nome = nome[..EsperaAgenda.MaxServicoNome];
        if (duracao is < 5 or > 720)
            return BadRequest(new { mensagem = "Informe a duração do serviço (de 5 minutos a 12 horas)." });

        var horaDe = string.IsNullOrWhiteSpace(request.HoraDe) ? null : request.HoraDe.Trim();
        var horaAte = string.IsNullOrWhiteSpace(request.HoraAte) ? null : request.HoraAte.Trim();
        if ((horaDe is not null && !HorarioTrabalho.HoraValida(horaDe)) || (horaAte is not null && !HorarioTrabalho.HoraValida(horaAte)))
            return BadRequest(new { mensagem = "Horário inválido. Use o formato 09:00." });
        if (horaDe is not null && horaAte is not null && string.CompareOrdinal(horaDe, horaAte) >= 0)
            return BadRequest(new { mensagem = "O horário final precisa ser depois do inicial." });

        var agora = Agora();
        DateTime? dia = request.Dia is { } d ? DateTime.SpecifyKind(d.Date, DateTimeKind.Utc) : null;
        if (dia is not null && dia < agora.Date)
            return BadRequest(new { mensagem = "Esse dia já passou." });
        if (dia is not null && dia > agora.Date.AddDays(120))
            return BadRequest(new { mensagem = "Escolha um dia nos próximos 4 meses." });

        var naLista = Context.EsperasAgenda.Where(e => e.Status == StatusEspera.Esperando || e.Status == StatusEspera.Oferecida);
        if (await naLista.AnyAsync(e => e.ClienteId == cliente.Id && e.Dia == dia))
            return Conflict(new { mensagem = $"{cliente.Nome} já está na lista de espera para esse dia." });
        if (await naLista.CountAsync() >= MaxNaLista)
            return BadRequest(new { mensagem = $"A lista de espera já tem {MaxNaLista} pessoas. Tire quem não precisa mais." });

        var espera = new EsperaAgenda
        {
            EmpresaId = empresa.Value,
            ClienteId = cliente.Id,
            ServicoId = servicoId,
            ServicoNome = nome,
            DuracaoMinutos = duracao,
            Valor = valor,
            Dia = dia,
            HoraDe = horaDe,
            HoraAte = horaAte,
            DataCriacao = DateTime.UtcNow,
        };
        Context.EsperasAgenda.Add(espera);
        await Context.SaveChangesAsync();

        // Já existe um horário vago que serve para ela? (alguém cancelou e ninguém da lista coube) Oferece agora.
        var oferta = await OferecerVagasAbertasAsync(espera, agora);
        await Context.SaveChangesAsync();

        return Ok(new { espera.Id, ofertaId = oferta?.Id });
    }

    // Horários cancelados dos próximos dias, ainda livres e sem vaga em andamento: a pessoa nova pode servir.
    private async Task<OfertaDeVaga?> OferecerVagasAbertasAsync(EsperaAgenda espera, DateTime agora)
    {
        var ate = agora.Date.AddDays(15);
        var cancelados = await Context.Agendamentos
            .Where(a => a.Status == StatusAgendamento.Cancelado && a.DataHora > agora && a.DataHora < ate)
            .Where(a => espera.Dia == null || (a.DataHora >= espera.Dia && a.DataHora < espera.Dia.Value.AddDays(1)))
            .OrderBy(a => a.DataHora)
            .Take(30)
            .ToListAsync();
        foreach (var c in cancelados)
        {
            var oferta = await ListaDeEspera.OferecerProximaAsync(Context, c.EmpresaId, c.DataHora, c.DuracaoMinutos, c.Id, agora);
            if (oferta is not null)
                return oferta;
            if (espera.Status != StatusEspera.Esperando)
                break;
        }
        return null;
    }

    [HttpDelete("{esperaId:int}")]
    public async Task<IActionResult> Sair(int empresaId, int esperaId)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresa is null)
            return Forbid();

        var espera = await Context.EsperasAgenda.FirstOrDefaultAsync(e => e.Id == esperaId);
        if (espera is null)
            return NotFound(new { mensagem = "Não está na lista de espera." });
        if (espera.Status is StatusEspera.Saiu or StatusEspera.EntrouNoLugar)
            return Ok(new { espera.Id });

        var agora = Agora();
        // Se ela estava com uma vaga, a vaga passa para a próxima.
        var aberta = await Context.OfertasDeVaga.Include(o => o.Espera).FirstOrDefaultAsync(o => o.EsperaId == espera.Id && o.Status == StatusOferta.Aguardando);
        espera.Status = StatusEspera.Saiu;
        espera.DataSaida = agora;
        if (aberta is not null)
        {
            aberta.Status = StatusOferta.Cancelada;
            aberta.RespondidaEm = agora;
            await Context.SaveChangesAsync();
            await ListaDeEspera.OferecerProximaAsync(Context, aberta.EmpresaId, aberta.DataHora, await ListaDeEspera.DuracaoQueVagouAsync(Context, aberta), aberta.AgendamentoCanceladoId, agora);
        }
        await Context.SaveChangesAsync();
        return Ok(new { espera.Id });
    }

    // A dona tocou em "Enviar" no WhatsApp: começa o prazo para a cliente responder.
    [HttpPut("ofertas/{ofertaId:int}/enviada")]
    public async Task<IActionResult> MarcarEnviada(int empresaId, int ofertaId)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresa is null)
            return Forbid();

        var oferta = await Context.OfertasDeVaga.FirstOrDefaultAsync(o => o.Id == ofertaId);
        if (oferta is null)
            return NotFound(new { mensagem = "Vaga não encontrada." });
        if (oferta.Status != StatusOferta.Aguardando)
            return Conflict(new { mensagem = "Essa vaga já foi respondida." });

        ListaDeEspera.MarcarEnviada(oferta, Agora());
        await Context.SaveChangesAsync();
        return Ok(new { oferta.Id, oferta.EnviadaEm, oferta.ExpiraEm });
    }

    // "Passar para a próxima": a cliente não respondeu (ou disse por mensagem que não pode).
    [HttpPost("ofertas/{ofertaId:int}/pular")]
    public async Task<IActionResult> Pular(int empresaId, int ofertaId)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresa is null)
            return Forbid();

        var oferta = await Context.OfertasDeVaga.Include(o => o.Espera).FirstOrDefaultAsync(o => o.Id == ofertaId);
        if (oferta is null)
            return NotFound(new { mensagem = "Vaga não encontrada." });
        if (oferta.Status != StatusOferta.Aguardando)
            return Conflict(new { mensagem = "Essa vaga já foi respondida." });

        var agora = Agora();
        ListaDeEspera.Fechar(oferta, StatusOferta.SemResposta, agora);
        await Context.SaveChangesAsync();
        var proxima = await ListaDeEspera.OferecerProximaAsync(Context, oferta.EmpresaId, oferta.DataHora, await ListaDeEspera.DuracaoQueVagouAsync(Context, oferta), oferta.AgendamentoCanceladoId, agora, avisarSeNinguem: true);
        await Context.SaveChangesAsync();
        return Ok(new { proximaId = proxima?.Id });
    }

    // Oferecer à lista de espera um horário cancelado (o botão no horário cancelado da agenda).
    [HttpPost("oferecer")]
    public async Task<IActionResult> Oferecer(int empresaId, OferecerVagaRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresa is null)
            return Forbid();

        var agendamento = await Context.Agendamentos.FirstOrDefaultAsync(a => a.Id == request.AgendamentoId);
        if (agendamento is null)
            return NotFound(new { mensagem = "Agendamento não encontrado." });
        if (agendamento.Status is not (StatusAgendamento.Cancelado or StatusAgendamento.Faltou))
            return Conflict(new { mensagem = "Esse horário não está vago." });

        var agora = Agora();
        if (agendamento.DataHora <= agora)
            return Conflict(new { mensagem = "Esse horário já passou." });
        await ListaDeEspera.ConferirAsync(Context, agora);
        if (await Context.OfertasDeVaga.AnyAsync(o => o.DataHora == agendamento.DataHora && o.Status == StatusOferta.Aguardando))
            return Conflict(new { mensagem = "Esse horário já está oferecido para alguém da lista. Espere a resposta." });

        var oferta = await ListaDeEspera.OferecerProximaAsync(Context, agendamento.EmpresaId, agendamento.DataHora, agendamento.DuracaoMinutos, agendamento.Id, agora);
        if (oferta is null)
            return Conflict(new { mensagem = "Ninguém da lista de espera pode nesse horário." });
        await Context.SaveChangesAsync();
        return Ok(new { oferta.Id });
    }
}
