using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Produtos;

// Ficha kardex: o histórico de entradas e saídas de cada produto (tabela MovimentacoesEstoque).
// Toda baixa de venda, estorno, compra, conferência e ajuste grava uma linha aqui, com o saldo depois.
public static class Kardex
{
    // Produto controlado em fração (garrafa em ml, saco de gelo em g): o saldo é o total em ml/g.
    public static bool EmFracao(Produto p) => p.ConteudoMl > 0;

    public static string Unidade(Produto p) =>
        p.ConteudoMl <= 0 ? UnidadesMedida.Unidade : p.UnidadeMedida == UnidadesMedida.Grama ? UnidadesMedida.Grama : UnidadesMedida.Ml;

    // Saldo na unidade do produto: unidades, ou ml/g somando as embalagens fechadas e a aberta.
    public static decimal Saldo(Produto p) => EmFracao(p) ? Combos.MlDisponivel(p) : p.Estoque;

    // Quanto sai de cada insumo numa venda, já somado por insumo. Unidades e ml/g separados (como o estoque guarda).
    // VendidoId: o produto vendido que puxou a baixa, quando é um só (o copão); nulo se veio de vários ou é o próprio produto.
    public static List<(int ProdutoId, int Unidades, int Ml, int? VendidoId)> LinhasDaVenda(
        IEnumerable<(int ProdutoId, int Quantidade)> vendidos,
        IReadOnlyDictionary<int, List<(int ProdutoId, int Quantidade)>> combos,
        IReadOnlyDictionary<int, List<(int ProdutoId, int Ml)>> combosMl)
    {
        var ordem = new List<int>();
        var un = new Dictionary<int, int>();
        var ml = new Dictionary<int, int>();
        var origem = new Dictionary<int, HashSet<int>>();
        void Somar(int insumo, int unidades, int mls, int? vendido)
        {
            if (!origem.ContainsKey(insumo)) { ordem.Add(insumo); origem[insumo] = new(); }
            un[insumo] = un.GetValueOrDefault(insumo) + unidades;
            ml[insumo] = ml.GetValueOrDefault(insumo) + mls;
            origem[insumo].Add(vendido ?? -1);
        }
        foreach (var (produtoId, quantidade) in vendidos)
        {
            var temUn = combos.TryGetValue(produtoId, out var itens) && itens.Count > 0;
            var temMl = combosMl.TryGetValue(produtoId, out var doses) && doses.Count > 0;
            if (!temUn && !temMl)
            {
                Somar(produtoId, quantidade, 0, null);
                continue;
            }
            if (temUn)
                foreach (var item in itens!)
                    Somar(item.ProdutoId, item.Quantidade * quantidade, 0, produtoId);
            if (temMl)
                foreach (var dose in doses!)
                    Somar(dose.ProdutoId, 0, dose.Ml * quantidade, produtoId);
        }
        return ordem.Select(id =>
        {
            var vendidosDoInsumo = origem[id];
            int? vendido = vendidosDoInsumo.Count == 1 && !vendidosDoInsumo.Contains(-1) ? vendidosDoInsumo.First() : null;
            return (id, un[id], ml[id], vendido);
        }).ToList();
    }

    // Grava as linhas do kardex depois que o estoque já mudou. sinal = -1 para saída (venda), +1 para entrada (estorno).
    // Lê o saldo atual direto do banco, para o "saldo depois" ser o de verdade.
    public static async Task RegistrarAsync(
        AppDbContext context, int empresaId, string tipo, int sinal,
        IEnumerable<(int ProdutoId, int Unidades, int Ml, int? VendidoId)> linhas,
        Venda? venda, string? usuarioId = null, string? motivo = null)
    {
        foreach (var (produtoId, unidades, mls, vendidoId) in linhas)
        {
            var produto = await LerAsync(context, produtoId);
            if (produto is null || produto.EmpresaId != empresaId) continue;
            var quantidade = EmFracao(produto) ? unidades * (decimal)produto.ConteudoMl + mls : unidades;
            if (quantidade == 0) continue;
            context.MovimentacoesEstoque.Add(new MovimentacaoEstoque
            {
                EmpresaId = empresaId,
                ProdutoId = produtoId,
                ProdutoVendidoId = vendidoId,
                Venda = venda,
                VendaId = venda?.Id is > 0 ? venda.Id : null,
                Tipo = tipo,
                Quantidade = sinal * quantidade,
                Unidade = Unidade(produto),
                SaldoDepois = Saldo(produto),
                UsuarioId = usuarioId,
                Motivo = motivo,
            });
        }
    }

    // Uma linha só (compra, conferência, ajuste manual), com a diferença já calculada na unidade do produto.
    public static void Registrar(AppDbContext context, Produto produto, string tipo, decimal quantidade, string? usuarioId, string? motivo)
    {
        if (quantidade == 0 && tipo != TiposMovimentacao.Conferencia) return;
        context.MovimentacoesEstoque.Add(new MovimentacaoEstoque
        {
            EmpresaId = produto.EmpresaId,
            ProdutoId = produto.Id,
            Tipo = tipo,
            Quantidade = quantidade,
            Unidade = Unidade(produto),
            SaldoDepois = Saldo(produto),
            UsuarioId = usuarioId,
            Motivo = string.IsNullOrWhiteSpace(motivo) ? null : motivo.Trim()[..Math.Min(motivo.Trim().Length, MovimentacaoEstoque.MaxMotivo)],
        });
    }

    // Estorno pelo kardex: devolve exatamente o que a venda tirou (mesmo se a ficha mudou depois).
    // Retorna false quando a venda não tem linhas no kardex (venda antiga): aí quem chama usa a ficha atual.
    public static async Task<bool> EstornarPeloKardexAsync(AppDbContext context, Venda venda, string? usuarioId)
    {
        var saidas = await context.MovimentacoesEstoque.IgnoreQueryFilters()
            .Where(m => m.VendaId == venda.Id && m.EmpresaId == venda.EmpresaId)
            .Select(m => new { m.ProdutoId, m.Quantidade, m.Tipo, m.ProdutoVendidoId })
            .ToListAsync();
        var vendidas = saidas.Where(s => s.Tipo == TiposMovimentacao.Venda).ToList();
        if (vendidas.Count == 0) return false;

        var porProduto = vendidas.GroupBy(s => s.ProdutoId)
            .Select(g => (ProdutoId: g.Key, Quantidade: -g.Sum(s => s.Quantidade), Vendido: g.Select(s => s.ProdutoVendidoId).Distinct().Count() == 1 ? g.First().ProdutoVendidoId : null))
            .Where(x => x.Quantidade != 0)
            .ToList();
        foreach (var (produtoId, devolver, vendido) in porProduto)
        {
            var produto = await TravarAsync(context, produtoId);
            if (produto is null) continue;
            if (EmFracao(produto))
                Combos.DevolverMl(produto, (int)Math.Round(devolver));
            else
                produto.Estoque += (int)Math.Round(devolver);
            await GravarEstoqueAsync(context, produto);
            context.MovimentacoesEstoque.Add(new MovimentacaoEstoque
            {
                EmpresaId = venda.EmpresaId,
                ProdutoId = produtoId,
                ProdutoVendidoId = vendido,
                VendaId = venda.Id,
                Tipo = TiposMovimentacao.Estorno,
                Quantidade = devolver,
                Unidade = Unidade(produto),
                SaldoDepois = Saldo(produto),
                UsuarioId = usuarioId,
            });
        }
        return true;
    }

    // Insumos que ficaram no estoque mínimo ou abaixo, para o aviso na tela ("Whisky: restam 850 ml").
    // Só olha produtos com estoque mínimo cadastrado.
    public static async Task<List<string>> EstoqueBaixoAsync(AppDbContext context, IEnumerable<int> produtoIds)
    {
        var ids = produtoIds.Distinct().ToList();
        if (ids.Count == 0) return new();
        var produtos = await context.Produtos.AsNoTracking()
            .Where(p => ids.Contains(p.Id) && p.EstoqueMinimo > 0 && !p.Excluido)
            .ToListAsync();
        return produtos
            .Where(p => EmFracao(p) ? Combos.MlDisponivel(p) <= p.EstoqueMinimo * (decimal)p.ConteudoMl : p.Estoque <= p.EstoqueMinimo)
            .Select(p => $"{p.Nome} (restam {TextoSaldo(p)})")
            .ToList();
    }

    public static string TextoSaldo(Produto p)
    {
        if (!EmFracao(p)) return $"{p.Estoque} un";
        var total = Math.Round(Combos.MlDisponivel(p));
        return $"{total:0} {Unidade(p)}";
    }

    // Lê o produto sem rastrear (no Postgres, valor do banco; no banco de teste em memória, o rastreado se houver).
    private static async Task<Produto?> LerAsync(AppDbContext context, int produtoId)
    {
        if (!context.Database.IsRelational())
            return context.Produtos.Local.FirstOrDefault(p => p.Id == produtoId)
                ?? await context.Produtos.IgnoreQueryFilters().FirstOrDefaultAsync(p => p.Id == produtoId);
        return await context.Produtos.IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(p => p.Id == produtoId);
    }

    // Trava a linha do produto (FOR UPDATE) e lê o estoque atual: duas vendas ao mesmo tempo não leem o mesmo saldo.
    public static async Task<Produto?> TravarAsync(AppDbContext context, int produtoId)
    {
        if (context.Database.IsRelational())
            await context.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM \"Produtos\" WHERE \"Id\" = {produtoId} FOR UPDATE");
        return await LerAsync(context, produtoId);
    }

    public static async Task GravarEstoqueAsync(AppDbContext context, Produto produto)
    {
        if (context.Database.IsRelational())
            await context.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE \"Produtos\" SET \"Estoque\" = {produto.Estoque}, \"EstoqueMl\" = {produto.EstoqueMl} WHERE \"Id\" = {produto.Id}");
        // Em memória o produto lido já é o rastreado: a mudança vai junto no SaveChanges.
    }
}
