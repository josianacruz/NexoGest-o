using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Ajuda;

// Tirar dúvida com IA: só para quem é da loja (a mesma trava de empresa de toda a API).
[ApiController]
[Route("api/empresas/{empresaId:int}/ajuda")]
[Authorize]
public class AjudaController : TenantControllerBase
{
    // As consultas prontas que o site sabe fazer (lib/buscaDeDuvidas.ts). A IA só pode escolher uma destas.
    public static readonly HashSet<string> ConsultasConhecidas = new() { "vendas-hoje", "vendas-semana", "vendas-mes", "mais-vendido", "quem-me-deve", "estoque-baixo", "agenda-hoje" };

    private readonly AssistenteDeDuvidas _assistente;
    private readonly LimiteDaAjudaIa _limite;

    public AjudaController(AppDbContext context, AssistenteDeDuvidas assistente, LimiteDaAjudaIa limite) : base(context)
    {
        _assistente = assistente;
        _limite = limite;
    }

    [HttpPost("perguntar")]
    public async Task<IActionResult> Perguntar(int empresaId, [FromBody] PerguntaIaRequest req, CancellationToken ct)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId) is null)
            return Forbid();
        if (!_assistente.Ligado)
            return Ok(new { ligada = false });
        if (string.IsNullOrWhiteSpace(req.Pergunta))
            return BadRequest(new { mensagem = "Escreva a sua dúvida." });

        // Nomes dos clientes desta loja (a trava por empresa do banco já filtra) para não irem para a IA.
        var nomes = AssistenteDeDuvidas.PalavrasDeNomes(await Context.Clientes.AsNoTracking().Select(c => c.Nome).ToListAsync(ct));
        var pergunta = AssistenteDeDuvidas.LimparPergunta(req.Pergunta, nomes);
        if (pergunta.Length == 0)
            return BadRequest(new { mensagem = "Escreva a sua dúvida." });

        if (!_limite.TentarUsar(empresaId, LimiteDaAjudaIa.HojeEmBrasilia(DateTime.UtcNow), out var restantes))
            return Ok(new { ligada = true, limite = true });

        var limpo = req with
        {
            Pergunta = pergunta,
            Consultas = (req.Consultas ?? new()).Where(ConsultasConhecidas.Contains).Distinct().ToList(),
            Historico = (req.Historico ?? new()).TakeLast(2).Select(h => new TrocaAnterior(AssistenteDeDuvidas.LimparPergunta(h.Pergunta, nomes), AssistenteDeDuvidas.LimparPergunta(h.Resposta, nomes))).ToList(),
        };
        var resposta = await _assistente.PerguntarAsync(limpo, pergunta, ct);
        if (resposta is null)
            return Ok(new { ligada = true, erro = true });
        return Ok(new { ligada = true, texto = resposta.Texto, ids = resposta.Ids, consulta = resposta.Consulta, naoSei = resposta.NaoSei, restantes });
    }
}
