using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Agenda;

[ApiController]
[Route("api/empresas/{empresaId:int}/notificacoes")]
[Authorize]
public class NotificacoesController : TenantControllerBase
{
    public NotificacoesController(AppDbContext context) : base(context) { }

    [HttpGet]
    public async Task<IActionResult> Listar(int empresaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId);
        if (empresaAutorizada is null)
            return Forbid();

        var (agenda, estoque) = await TiposVisiveisAsync(empresaAutorizada.Value);
        var notificacoes = await Context.Notificacoes
            .Where(n => n.Tipo == TiposNotificacao.Estoque ? estoque : agenda)
            .OrderByDescending(n => n.DataCriacao)
            .Take(50)
            .Select(n => new
            {
                n.Id,
                n.Titulo,
                n.ClienteNome,
                n.ServicoNome,
                n.DataHoraAgendamento,
                n.AgendamentoId,
                n.Lida,
                n.DataCriacao,
                n.Tipo,
                n.ProdutoId,
                n.Texto,
            })
            .ToListAsync();

        return Ok(notificacoes);
    }

    [HttpGet("nao-lidas")]
    public async Task<IActionResult> ContagemNaoLidas(int empresaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId);
        if (empresaAutorizada is null)
            return Forbid();

        var (agenda, estoque) = await TiposVisiveisAsync(empresaAutorizada.Value);
        var quantidade = await Context.Notificacoes.CountAsync(n => !n.Lida && (n.Tipo == TiposNotificacao.Estoque ? estoque : agenda));
        return Ok(new { quantidade });
    }

    [HttpPut("{notificacaoId:int}/marcar-lida")]
    public async Task<IActionResult> MarcarLida(int empresaId, int notificacaoId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId);
        if (empresaAutorizada is null)
            return Forbid();

        var notificacao = await Context.Notificacoes.FirstOrDefaultAsync(n => n.Id == notificacaoId);
        if (notificacao is null)
            return NotFound();

        notificacao.Lida = true;
        await Context.SaveChangesAsync();

        return Ok(new { notificacao.Id, notificacao.Lida });
    }

    // Trava por ramo: avisos da agenda só para quem tem Agenda; avisos de estoque só para quem tem Produtos.
    private async Task<(bool Agenda, bool Estoque)> TiposVisiveisAsync(int empresaId)
    {
        var linhas = await Context.ModulosEmpresa.AsNoTracking()
            .Where(m => m.EmpresaId == empresaId)
            .Select(m => new { m.Modulo, m.Habilitado })
            .ToListAsync();
        bool Liberado(Modulo modulo) => linhas.Count == 0
            ? !ModulosPadrao.SoComLigacaoExplicita.Contains(modulo)
            : linhas.Any(l => l.Modulo == modulo && l.Habilitado);
        return (Liberado(Modulo.Agenda), Liberado(Modulo.Produtos));
    }
}
