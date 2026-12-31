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

        var (agenda, estoque, fiado) = await TiposVisiveisAsync(empresaAutorizada.Value);
        var notificacoes = await Context.Notificacoes
            .Where(n => n.Tipo == TiposNotificacao.Estoque ? estoque : n.Tipo == TiposNotificacao.Fiado ? fiado : agenda)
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
                n.ContaReceberId,
                // Avisos da agenda (dúvida da cliente, lista de espera): o celular dela, para o botão Responder no WhatsApp.
                ClienteTelefone = n.AgendamentoId == null ? null : Context.Agendamentos
                    .Where(a => a.Id == n.AgendamentoId)
                    .Select(a => a.Cliente.Telefone)
                    .FirstOrDefault(),
                // Aviso de fiado: como a conta está agora (pode ter sido paga ou prorrogada depois do aviso)
                // e o telefone da cliente, para o botão Enviar cobrança abrir o WhatsApp da dona.
                Fiado = n.ContaReceberId == null ? null : Context.ContasReceber
                    .Where(c => c.Id == n.ContaReceberId)
                    .Select(c => new
                    {
                        c.ValorPendente,
                        c.DataVencimento,
                        Pago = c.Status == StatusContaReceber.Pago,
                        ClienteTelefone = c.Cliente.Telefone,
                    })
                    .FirstOrDefault(),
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

        var (agenda, estoque, fiado) = await TiposVisiveisAsync(empresaAutorizada.Value);
        var quantidade = await Context.Notificacoes.CountAsync(n => !n.Lida && (n.Tipo == TiposNotificacao.Estoque ? estoque : n.Tipo == TiposNotificacao.Fiado ? fiado : agenda));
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

    // Trava por ramo: avisos da agenda só para quem tem Agenda; de estoque só para quem tem Produtos;
    // de fiado só para quem tem Cobrancas.
    private async Task<(bool Agenda, bool Estoque, bool Fiado)> TiposVisiveisAsync(int empresaId)
    {
        var linhas = await Context.ModulosEmpresa.AsNoTracking()
            .Where(m => m.EmpresaId == empresaId)
            .Select(m => new { m.Modulo, m.Habilitado })
            .ToListAsync();
        bool Liberado(Modulo modulo) => linhas.Count == 0
            ? !ModulosPadrao.SoComLigacaoExplicita.Contains(modulo)
            : linhas.Any(l => l.Modulo == modulo && l.Habilitado);
        return (Liberado(Modulo.Agenda), Liberado(Modulo.Produtos), Liberado(Modulo.Cobrancas));
    }
}
