using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Avaliacoes;

public record ResponderAvaliacaoRequest(decimal Valor, int DuracaoMinutos, string? Mensagem, int? DiasValidade);
public record RecusarAvaliacaoRequest(string? Mensagem);

// Lado da DONA (com login, módulo Agenda): vê os pedidos com as fotos e responde com valor e duração, ou recusa.
// Faz parte da Agenda porque o fim do caminho é um agendamento.
[ApiController]
[Route("api/empresas/{empresaId:int}/avaliacoes")]
[Authorize]
public class AvaliacoesController : TenantControllerBase
{
    public AvaliacoesController(AppDbContext context) : base(context) { }

    [HttpGet]
    public async Task<IActionResult> Listar(int empresaId, [FromQuery] StatusAvaliacao? status = null)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda) is null)
            return Forbid();

        var consulta = Context.AvaliacoesServico.AsNoTracking();
        if (status is not null)
            consulta = consulta.Where(a => a.Status == status);

        var lista = await consulta
            .OrderBy(a => a.Status == StatusAvaliacao.AguardandoAvaliacao ? 0 : 1)
            .ThenByDescending(a => a.DataCriacao)
            .Take(100)
            .Select(a => new
            {
                a.Id,
                a.Token,
                a.Status,
                ClienteNome = a.Cliente.Nome,
                ClienteTelefone = a.Cliente.Telefone,
                a.ServicoNome,
                a.Comentario,
                a.ValorProposto,
                a.DuracaoMinutos,
                a.RespostaDona,
                a.ValidaAte,
                a.AgendamentoId,
                a.DataCriacao,
                a.DataResposta,
                FotoIds = a.Fotos.OrderBy(f => f.Id).Select(f => f.Id).ToList(), // as fotos em si vêm pela rota com login abaixo
            })
            .ToListAsync();

        return Ok(lista);
    }

    [HttpGet("aguardando")]
    public async Task<IActionResult> ContarAguardando(int empresaId)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda) is null)
            return Forbid();
        return Ok(new { quantidade = await Context.AvaliacoesServico.CountAsync(a => a.Status == StatusAvaliacao.AguardandoAvaliacao) });
    }

    // A foto só abre aqui: com login, da própria empresa (o filtro por empresa garante isso) e com a Agenda ligada.
    [HttpGet("{avaliacaoId:int}/fotos/{fotoId:int}")]
    public async Task<IActionResult> Foto(int empresaId, int avaliacaoId, int fotoId)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda) is null)
            return Forbid();

        var f = await Context.FotosAvaliacao.AsNoTracking()
            .Where(x => x.Id == fotoId && x.AvaliacaoId == avaliacaoId)
            .Select(x => new { x.Dados, x.ContentType })
            .FirstOrDefaultAsync();
        if (f is null)
            return NotFound();
        Response.Headers.CacheControl = "private, no-store";
        return File(f.Dados, f.ContentType);
    }

    [HttpPost("{avaliacaoId:int}/responder")]
    public async Task<IActionResult> Responder(int empresaId, int avaliacaoId, ResponderAvaliacaoRequest request)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda) is null)
            return Forbid();

        if (request.Valor <= 0 || request.Valor > 100_000)
            return BadRequest(new { mensagem = "Informe um valor maior que zero." });
        if (request.DuracaoMinutos < 5 || request.DuracaoMinutos > 12 * 60)
            return BadRequest(new { mensagem = "Informe uma duração entre 5 minutos e 12 horas." });
        var mensagem = (request.Mensagem ?? "").Trim();
        if (mensagem.Length > AvaliacaoServico.MaxResposta)
            return BadRequest(new { mensagem = $"A mensagem pode ter até {AvaliacaoServico.MaxResposta} letras." });
        var dias = request.DiasValidade ?? AvaliacaoServico.DiasValidadePadrao;
        if (dias is < 1 or > 60)
            return BadRequest(new { mensagem = "O orçamento pode valer de 1 a 60 dias." });

        var a = await Context.AvaliacoesServico.FirstOrDefaultAsync(x => x.Id == avaliacaoId);
        if (a is null)
            return NotFound(new { mensagem = "Pedido não encontrado." });
        // Pode responder quem ainda espera, e também corrigir um orçamento que ainda não virou agendamento.
        if (a.Status is not (StatusAvaliacao.AguardandoAvaliacao or StatusAvaliacao.Orcada or StatusAvaliacao.Expirada))
            return Conflict(new { mensagem = "Esse pedido já foi agendado ou recusado." });

        var agora = DateTime.UtcNow;
        a.Status = StatusAvaliacao.Orcada;
        a.ValorProposto = Math.Round(request.Valor, 2);
        a.DuracaoMinutos = request.DuracaoMinutos;
        a.RespostaDona = mensagem.Length == 0 ? null : mensagem;
        a.ValidaAte = agora.AddDays(dias);
        a.DataResposta = agora;
        await Context.SaveChangesAsync();

        return Ok(new { a.Id, a.Status, a.ValorProposto, a.DuracaoMinutos, a.RespostaDona, a.ValidaAte, a.Token });
    }

    // "Preciso ver pessoalmente" ou "não faço": a cliente vê a mensagem pelo link.
    [HttpPost("{avaliacaoId:int}/recusar")]
    public async Task<IActionResult> Recusar(int empresaId, int avaliacaoId, RecusarAvaliacaoRequest request)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda) is null)
            return Forbid();

        var mensagem = (request.Mensagem ?? "").Trim();
        if (mensagem.Length > AvaliacaoServico.MaxResposta)
            return BadRequest(new { mensagem = $"A mensagem pode ter até {AvaliacaoServico.MaxResposta} letras." });

        var a = await Context.AvaliacoesServico.FirstOrDefaultAsync(x => x.Id == avaliacaoId);
        if (a is null)
            return NotFound(new { mensagem = "Pedido não encontrado." });
        if (a.Status == StatusAvaliacao.Agendada)
            return Conflict(new { mensagem = "Esse pedido já virou agendamento. Cancele pela Agenda." });

        a.Status = StatusAvaliacao.Recusada;
        a.RespostaDona = mensagem.Length == 0 ? "Precisamos ver pessoalmente antes de passar o valor." : mensagem;
        a.ValorProposto = null;
        a.ValidaAte = null;
        a.DataResposta = DateTime.UtcNow;
        await Context.SaveChangesAsync();

        return Ok(new { a.Id, a.Status, a.RespostaDona, a.Token });
    }
}
