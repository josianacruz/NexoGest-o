using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Pix;

public record PixDaLojaRequest(TipoChavePix? TipoChavePix, string? ChavePix, string? NomeRecebedor, string? CidadeRecebedor);

// A chave Pix da loja, uma só para o sistema inteiro (caixa, comandas, contas do salão, agenda, cobranças e pedido pelo site).
// Qualquer pessoa da loja lê, porque quem atende no balcão precisa mostrar o QR Code. Só a dona muda (a chave decide para onde vai o dinheiro).
[ApiController]
[Route("api/empresas/{empresaId:int}/pix")]
[Authorize]
public class PixDaLojaController : TenantControllerBase
{
    public PixDaLojaController(AppDbContext context) : base(context) { }

    [HttpGet]
    public async Task<IActionResult> Obter(int empresaId)
    {
        var autorizada = await ObterEmpresaAutorizadaAsync(empresaId);
        if (autorizada is null)
            return Forbid();
        var pix = await PixDaLoja.ObterAsync(Context, autorizada.Value);
        return Ok(Resposta(pix));
    }

    [HttpPut]
    public async Task<IActionResult> Salvar(int empresaId, PixDaLojaRequest request)
    {
        var autorizada = await ObterEmpresaDonoAsync(empresaId);
        if (autorizada is null)
            return Forbid();

        var pix = await Context.ConfiguracoesPix.FirstOrDefaultAsync(c => c.EmpresaId == autorizada.Value);

        // Chave vazia = a loja não usa Pix pelo sistema (o QR Code some de todas as telas).
        if (string.IsNullOrWhiteSpace(request.ChavePix))
        {
            if (pix is not null)
            {
                Context.ConfiguracoesPix.Remove(pix);
                await Context.SaveChangesAsync();
            }
            return Ok(Resposta(null));
        }

        if (request.TipoChavePix is null || !Enum.IsDefined(request.TipoChavePix.Value))
            return BadRequest(new { mensagem = "Escolha o tipo da chave Pix." });
        var chave = PixCopiaECola.NormalizarChave(request.TipoChavePix.Value, request.ChavePix);
        if (chave is null)
            return BadRequest(new { mensagem = "Essa chave Pix não parece certa para o tipo escolhido. Confira os números." });
        var nome = PixCopiaECola.Limpar(request.NomeRecebedor ?? "", 25);
        var cidade = PixCopiaECola.Limpar(request.CidadeRecebedor ?? "", 15);
        if (nome.Length < 2)
            return BadRequest(new { mensagem = "Informe o nome de quem recebe o Pix (como aparece no banco)." });
        if (cidade.Length < 2)
            return BadRequest(new { mensagem = "Informe a cidade da loja." });

        if (pix is null)
        {
            pix = new ConfiguracaoPix { EmpresaId = autorizada.Value };
            Context.ConfiguracoesPix.Add(pix);
        }
        pix.TipoChavePix = request.TipoChavePix.Value;
        pix.ChavePix = chave;
        pix.NomeRecebedor = nome;
        pix.CidadeRecebedor = cidade;
        await Context.SaveChangesAsync();
        return Ok(Resposta(pix));
    }

    private static object Resposta(ConfiguracaoPix? p) => new
    {
        temPix = p is not null,
        tipoChavePix = p?.TipoChavePix,
        chavePix = p?.ChavePix,
        nomeRecebedor = p?.NomeRecebedor,
        cidadeRecebedor = p?.CidadeRecebedor,
    };
}

// Leitura do Pix da loja, igual para as telas da loja e as páginas públicas.
public static class PixDaLoja
{
    public static Task<ConfiguracaoPix?> ObterAsync(AppDbContext context, int empresaId) =>
        context.ConfiguracoesPix.AsNoTracking().FirstOrDefaultAsync(c => c.EmpresaId == empresaId);

    public static string Gerar(ConfiguracaoPix pix, decimal valor, string identificador) =>
        PixCopiaECola.Gerar(pix.TipoChavePix, pix.ChavePix, pix.NomeRecebedor, pix.CidadeRecebedor, valor, identificador);
}
