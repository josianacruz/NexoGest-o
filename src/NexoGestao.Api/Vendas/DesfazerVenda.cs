using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Vendas;

// Cancelar ou excluir uma venda: devolve ao estoque o que ela tirou (no combo, os itens de dentro)
// e apaga o dinheiro que ela tinha lançado (pagamentos, conta a receber, registro de "vendeu sem estoque"),
// para ela sair do caixa e dos relatórios. O chamador salva tudo numa transação.
public static class DesfazerVenda
{
    // Erro em texto simples quando a venda não pode ser desfeita; null quando pode.
    public static async Task<string?> PodeDesfazerAsync(AppDbContext context, Venda venda)
    {
        if (venda.CaixaId is { } caixaId &&
            await context.Caixas.IgnoreQueryFilters().AnyAsync(c => c.Id == caixaId && c.FechadoEm != null))
            return "Essa venda é de um caixa que já foi fechado, então não dá para mexer nela.";
        // Fiado pago depois: se algum pagamento dela entrou num caixa já fechado, também não mexe.
        var caixasDosPagamentos = await context.Pagamentos.Where(p => p.VendaId == venda.Id && p.CaixaId != null).Select(p => p.CaixaId!.Value).ToListAsync();
        if (caixasDosPagamentos.Count > 0 &&
            await context.Caixas.IgnoreQueryFilters().AnyAsync(c => caixasDosPagamentos.Contains(c.Id) && c.FechadoEm != null))
            return "Um pagamento dessa venda entrou num caixa que já foi fechado, então não dá para mexer nela.";
        return null;
    }

    public static async Task DesfazerAsync(AppDbContext context, Venda venda, string? usuarioId = null)
    {
        var itens = await context.ItensVenda.Where(i => i.VendaId == venda.Id).Select(i => new { i.ProdutoId, i.Quantidade }).ToListAsync();
        // Venda com kardex: devolve exatamente o que ela tirou de cada insumo, mesmo que a ficha tenha mudado depois.
        if (!venda.Cancelada && itens.Count > 0 && !await Kardex.EstornarPeloKardexAsync(context, venda, usuarioId))
        {
            // Venda antiga (de antes do kardex): devolve pela ficha de hoje, como sempre foi.
            var combos = await Combos.CarregarAsync(context, itens.Select(i => i.ProdutoId).Distinct());
            var devolver = Combos.BaixasDeEstoque(itens.Select(i => (i.ProdutoId, i.Quantidade)), combos);
            foreach (var (produtoId, quantidade) in devolver)
            {
                if (context.Database.IsRelational())
                {
                    var atual = await EstoqueUtil.TravarEObterEstoqueAsync(context, produtoId);
                    await EstoqueUtil.DefinirEstoqueAsync(context, produtoId, atual + quantidade);
                }
                else
                {
                    var produto = await context.Produtos.FirstOrDefaultAsync(p => p.Id == produtoId);
                    if (produto is not null) produto.Estoque += quantidade;
                }
            }
            var combosMl = await Combos.CarregarMlAsync(context, itens.Select(i => i.ProdutoId).Distinct());
            await Combos.AplicarBaixasMlAsync(context,
                Combos.BaixasMl(itens.Select(i => (i.ProdutoId, i.Quantidade)), combosMl), devolver: true);
            await Kardex.RegistrarAsync(context, venda.EmpresaId, TiposMovimentacao.Estorno, +1,
                Kardex.LinhasDaVenda(itens.Select(i => (i.ProdutoId, i.Quantidade)), combos, combosMl), venda, usuarioId);
        }

        context.Pagamentos.RemoveRange(await context.Pagamentos.Where(p => p.VendaId == venda.Id).ToListAsync());
        context.ContasReceber.RemoveRange(await context.ContasReceber.Where(c => c.VendaId == venda.Id).ToListAsync());
        context.RegistrosVendaSemEstoque.RemoveRange(await context.RegistrosVendaSemEstoque.Where(r => r.VendaId == venda.Id).ToListAsync());
        venda.SaldoDevedor = null;
    }
}
