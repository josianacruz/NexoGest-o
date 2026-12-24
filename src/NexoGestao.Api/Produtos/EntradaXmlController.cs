using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Produtos;

public record EntradaXmlRequest(string Xml, List<decimal?>? PrecosVenda = null);

// Entrada de mercadoria pelo XML da nota do fornecedor: primeiro confere (nada grava),
// depois confirma e o estoque sobe. A mesma nota não entra duas vezes (chave de 44 números).
[ApiController]
[Route("api/empresas/{empresaId:int}/produtos/entrada-xml")]
[Authorize]
public class EntradaXmlController : TenantControllerBase
{
    public EntradaXmlController(AppDbContext context) : base(context) { }

    [HttpPost("conferir")]
    public async Task<IActionResult> Conferir(int empresaId, EntradaXmlRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos);
        if (empresa is null) return Forbid();
        var (erro, nota) = NotaFornecedorXml.Ler(request.Xml);
        if (erro is not null) return BadRequest(new { mensagem = erro });

        var jaImportada = await Context.NotasFornecedorImportadas.AnyAsync(n => n.Chave == nota!.Chave);
        var itens = new List<object>();
        foreach (var item in nota!.Itens)
        {
            var existente = await AcharProdutoAsync(item);
            itens.Add(new
            {
                item.Nome, item.CodigoBarras, item.Ncm, item.Quantidade, item.CustoUnitario,
                produtoId = existente?.Id, estoqueAtual = existente?.Estoque,
                precoAtual = existente?.Preco, novo = existente is null,
            });
        }
        return Ok(new { nota.Chave, nota.Fornecedor, nota.Numero, nota.ValorTotal, jaImportada, itens });
    }

    [HttpPost("confirmar")]
    public async Task<IActionResult> Confirmar(int empresaId, EntradaXmlRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos);
        if (empresa is null) return Forbid();
        var (erro, nota) = NotaFornecedorXml.Ler(request.Xml);
        if (erro is not null) return BadRequest(new { mensagem = erro });
        if (await Context.NotasFornecedorImportadas.AnyAsync(n => n.Chave == nota!.Chave))
            return BadRequest(new { mensagem = "Essa nota já foi dada entrada. O estoque não foi mexido de novo." });

        var criados = 0; var atualizados = 0;
        for (var i = 0; i < nota!.Itens.Count; i++)
        {
            var item = nota.Itens[i];
            var quantidade = (int)Math.Round(item.Quantidade, MidpointRounding.AwayFromZero);
            var produto = await AcharProdutoAsync(item);
            if (produto is null)
            {
                var preco = request.PrecosVenda is { } precos && i < precos.Count && precos[i] is > 0
                    ? precos[i]!.Value : item.CustoUnitario;
                Context.Produtos.Add(new Produto
                {
                    EmpresaId = empresa.Value, Nome = item.Nome, Preco = preco,
                    Custo = item.CustoUnitario, Estoque = quantidade,
                    CodigoBarras = item.CodigoBarras, Ncm = item.Ncm,
                });
                criados++;
            }
            else
            {
                produto.Estoque += quantidade;
                if (item.CustoUnitario > 0) produto.Custo = item.CustoUnitario;
                if (item.Ncm is not null) produto.Ncm = item.Ncm;
                if (produto.CodigoBarras is null) produto.CodigoBarras = item.CodigoBarras;
                produto.Excluido = false; produto.Ativo = true;
                atualizados++;
            }
        }
        Context.NotasFornecedorImportadas.Add(new NotaFornecedorImportada
        {
            EmpresaId = empresa.Value, Chave = nota.Chave, Fornecedor = nota.Fornecedor,
            Numero = nota.Numero, ValorTotal = nota.ValorTotal, ImportadaEm = DateTime.UtcNow,
        });
        try { await Context.SaveChangesAsync(); }
        catch (DbUpdateException)
        {
            return BadRequest(new { mensagem = "Essa nota já foi dada entrada. O estoque não foi mexido de novo." });
        }
        return Ok(new { mensagem = $"Entrada feita: {criados} produto(s) novo(s) e {atualizados} atualizado(s).", criados, atualizados });
    }

    // Acha pelo código de barras; sem código, pelo nome igual. Combo nunca recebe entrada.
    private async Task<Produto?> AcharProdutoAsync(ItemNotaFornecedor item)
    {
        if (item.CodigoBarras is not null)
        {
            var porCodigo = await Context.Produtos.FirstOrDefaultAsync(p => p.CodigoBarras == item.CodigoBarras && !p.EhCombo);
            if (porCodigo is not null) return porCodigo;
        }
        var nome = item.Nome.Trim().ToLower();
        return await Context.Produtos.FirstOrDefaultAsync(p => p.Nome.ToLower() == nome && !p.EhCombo);
    }
}
