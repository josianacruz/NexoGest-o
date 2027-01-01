using System.Security.Cryptography;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Agenda;

// Lado da dona: os lembretes de amanhã. Cada horário ganha um link secreto (confirmar, remarcar ou cancelar) para ir
// na mensagem do WhatsApp. Nada é enviado sozinho: a dona toca em "Avisar" e confirma o envio no próprio celular.
// O lado da cliente (o link) fica no LembretePublicoController.
[ApiController]
[Route("api/empresas/{empresaId:int}/agendamentos/lembretes")]
[Authorize]
public class LembretesController : TenantControllerBase
{
    public LembretesController(AppDbContext context) : base(context) { }

    // 24 bytes aleatórios (192 bits), igual às vagas e à avaliação: impossível de adivinhar.
    public static string GerarToken() => Convert.ToHexString(RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();

    // Todo horário que ainda vai acontecer (Agendado/Confirmado) ganha o link da cliente, para qualquer botão
    // "Confirmar" da agenda mandar o link junto, não só o lembrete de amanhã. Só uma vez: depois o mesmo link vale.
    public static async Task GarantirLinksAsync(AppDbContext context, DateTime de, DateTime ate)
    {
        var desde = ContasDoSalao.AgoraBrasilia().AddHours(-12);
        if (de < desde) de = desde;
        if (ate <= de) return;
        var semLink = await context.Agendamentos
            .Where(a => a.DataHora >= de && a.DataHora < ate && a.TokenLembrete == null)
            .Where(a => a.Status == StatusAgendamento.Agendado || a.Status == StatusAgendamento.Confirmado)
            .ToListAsync();
        foreach (var a in semLink)
            a.TokenLembrete = GerarToken();
        if (semLink.Count > 0)
            await context.SaveChangesAsync();
    }

    // Amanhã em Brasília, no mesmo jeito que a agenda grava os horários (hora "de parede", marcada como UTC).
    public static (DateTime Inicio, DateTime Fim) Amanha(DateTime agoraBrasilia)
    {
        var inicio = DateTime.SpecifyKind(agoraBrasilia.Date.AddDays(1), DateTimeKind.Utc);
        return (inicio, inicio.AddDays(1));
    }

    // Lista de amanhã: quem ainda vem (Agendado/Confirmado) e quem cancelou pelo link, para a dona ver na hora.
    // Quem ainda não tem link ganha um aqui (só uma vez; depois o mesmo link vale até o horário).
    [HttpGet("amanha")]
    public async Task<IActionResult> Amanha(int empresaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresaAutorizada is null)
            return Forbid();

        var (de, ate) = Amanha(ContasDoSalao.AgoraBrasilia());
        var doDia = Context.Agendamentos
            .Where(a => a.DataHora >= de && a.DataHora < ate)
            .Where(a => a.Status == StatusAgendamento.Agendado || a.Status == StatusAgendamento.Confirmado
                        || (a.Status == StatusAgendamento.Cancelado && a.RespostaCliente == RespostaLembrete.Cancelou));

        var semLink = await doDia.Where(a => a.TokenLembrete == null && a.Status != StatusAgendamento.Cancelado).ToListAsync();
        foreach (var a in semLink)
            a.TokenLembrete = GerarToken();
        if (semLink.Count > 0)
            await Context.SaveChangesAsync();

        var lista = await doDia
            .OrderBy(a => a.DataHora)
            .Select(a => new
            {
                a.Id,
                ClienteNome = a.Cliente.Nome,
                ClienteTelefone = a.Cliente.Telefone,
                a.ServicoNome,
                a.DataHora,
                Status = a.Status.ToString(),
                Token = a.Status == StatusAgendamento.Cancelado ? null : a.TokenLembrete,
                a.LembreteEnviadoEm,
                RespostaCliente = a.RespostaCliente == null ? null : a.RespostaCliente.ToString(),
                a.RespostaClienteEm,
            })
            .ToListAsync();

        return Ok(lista);
    }

    // A dona tocou em "Avisar": guarda no servidor (vale em qualquer celular ou computador dela).
    [HttpPut("{agendamentoId:int}/enviado")]
    public async Task<IActionResult> MarcarEnviado(int empresaId, int agendamentoId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresaAutorizada is null)
            return Forbid();

        var agendamento = await Context.Agendamentos.FirstOrDefaultAsync(a => a.Id == agendamentoId);
        if (agendamento is null)
            return NotFound(new { mensagem = "Agendamento não encontrado." });

        agendamento.TokenLembrete ??= GerarToken();
        agendamento.LembreteEnviadoEm = DateTime.UtcNow;
        await Context.SaveChangesAsync();

        return Ok(new { agendamento.Id, agendamento.LembreteEnviadoEm, Token = agendamento.TokenLembrete });
    }
}
