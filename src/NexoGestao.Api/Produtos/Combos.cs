using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Produtos;

public record ItemComboRequest(int ProdutoId, int Quantidade, int Ml = 0);

// Combo = produto com preço fechado que, na venda, baixa o estoque de cada item de dentro.
// Ex.: "Saquinho + 2 Jesus + Folha" por R$ 25 baixa 1 saquinho, 2 Jesus e 1 folha.
public static class Combos
{
    public const int MaxItens = 20;
    public const int MaxQuantidade = 999;

    // Itens de cada combo entre os produtos informados (produtos comuns não aparecem no resultado).
    public static async Task<Dictionary<int, List<(int ProdutoId, int Quantidade)>>> CarregarAsync(AppDbContext context, IEnumerable<int> produtoIds)
    {
        var ids = produtoIds.Distinct().ToList();
        var itens = await context.ItensCombo
            .AsNoTracking()
            .Where(i => ids.Contains(i.ComboId) && i.Ml == 0)
            .Select(i => new { i.ComboId, i.ProdutoId, i.Quantidade })
            .ToListAsync();
        return itens
            .GroupBy(i => i.ComboId)
            .ToDictionary(g => g.Key, g => g.Select(i => (i.ProdutoId, i.Quantidade)).ToList());
    }

    // Transforma o que foi vendido no que sai do estoque: combo vira os itens de dentro (vezes a quantidade),
    // produto comum continua ele mesmo. Soma o mesmo produto quando ele aparece mais de uma vez.
    public static List<(int ProdutoId, int Quantidade)> BaixasDeEstoque(
        IEnumerable<(int ProdutoId, int Quantidade)> vendidos,
        IReadOnlyDictionary<int, List<(int ProdutoId, int Quantidade)>> combos)
    {
        var ordem = new List<int>();
        var total = new Dictionary<int, int>();
        void Somar(int produtoId, int quantidade)
        {
            if (!total.ContainsKey(produtoId))
            {
                ordem.Add(produtoId);
                total[produtoId] = 0;
            }
            total[produtoId] += quantidade;
        }

        foreach (var (produtoId, quantidade) in vendidos)
        {
            if (combos.TryGetValue(produtoId, out var itens) && itens.Count > 0)
                foreach (var item in itens)
                    Somar(item.ProdutoId, item.Quantidade * quantidade);
            else
                Somar(produtoId, quantidade);
        }
        return ordem.Select(id => (id, total[id])).ToList();
    }

    // Itens em ml de cada combo (a dose do copão), separados dos itens por unidade.
    public static async Task<Dictionary<int, List<(int ProdutoId, int Ml)>>> CarregarMlAsync(AppDbContext context, IEnumerable<int> produtoIds)
    {
        var ids = produtoIds.Distinct().ToList();
        var itens = await context.ItensCombo.AsNoTracking()
            .Where(i => ids.Contains(i.ComboId) && i.Ml > 0)
            .Select(i => new { i.ComboId, i.ProdutoId, i.Ml })
            .ToListAsync();
        return itens.GroupBy(i => i.ComboId)
            .ToDictionary(g => g.Key, g => g.Select(i => (i.ProdutoId, i.Ml)).ToList());
    }

    // Ml que sai de cada garrafa: 2 copões de 60 ml = 120 ml de whisky.
    public static List<(int ProdutoId, int Ml)> BaixasMl(
        IEnumerable<(int ProdutoId, int Quantidade)> vendidos,
        IReadOnlyDictionary<int, List<(int ProdutoId, int Ml)>> combosMl)
    {
        var total = new Dictionary<int, int>();
        foreach (var (produtoId, quantidade) in vendidos)
            if (combosMl.TryGetValue(produtoId, out var itens))
                foreach (var item in itens)
                    total[item.ProdutoId] = total.GetValueOrDefault(item.ProdutoId) + item.Ml * quantidade;
        return total.Select(kv => (kv.Key, kv.Value)).ToList();
    }

    public static decimal CustoPorMl(decimal custoGarrafa, int conteudoMl) =>
        conteudoMl > 0 ? custoGarrafa / conteudoMl : 0;

    // Custo de um item da ficha: dose em ml paga por ml; unidade paga o custo inteiro.
    public static decimal CustoItem(decimal custo, int conteudoMl, int quantidade, int ml) =>
        ml > 0 ? CustoPorMl(custo, conteudoMl) * ml : custo * quantidade;

    // Ml total disponível: garrafas fechadas + o que sobrou na aberta.
    public static decimal MlDisponivel(Produto p) => p.Estoque * (decimal)p.ConteudoMl + p.EstoqueMl;

    // Baixa a dose abrindo garrafa quando precisa; sem ml suficiente fica negativo (venda sem estoque).
    public static void BaixarMl(Produto p, int ml) => AjustarMl(p, -ml);
    public static void DevolverMl(Produto p, int ml) => AjustarMl(p, ml);

    private static void AjustarMl(Produto p, int deltaMl)
    {
        if (p.ConteudoMl <= 0) return;
        var resta = MlDisponivel(p) + deltaMl;
        if (resta < 0) { p.Estoque = 0; p.EstoqueMl = resta; return; }
        p.Estoque = (int)(resta / p.ConteudoMl);
        p.EstoqueMl = resta - p.Estoque * p.ConteudoMl;
    }

    // Aplica a baixa/devolução em ml no banco (dentro da transação da venda/comanda).
    public static async Task AplicarBaixasMlAsync(AppDbContext context, List<(int ProdutoId, int Ml)> baixas, bool devolver = false)
    {
        foreach (var (produtoId, ml) in baixas)
        {
            var produto = await context.Produtos.AsNoTracking().FirstOrDefaultAsync(p => p.Id == produtoId);
            if (produto is null || produto.ConteudoMl <= 0) continue;
            if (devolver) DevolverMl(produto, ml); else BaixarMl(produto, ml);
            if (context.Database.IsRelational())
                await context.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE \"Produtos\" SET \"Estoque\" = {produto.Estoque}, \"EstoqueMl\" = {produto.EstoqueMl} WHERE \"Id\" = {produtoId}");
            else
            {
                var rastreado = await context.Produtos.FirstAsync(p => p.Id == produtoId);
                rastreado.Estoque = produto.Estoque;
                rastreado.EstoqueMl = produto.EstoqueMl;
            }
        }
    }

    // Quantos combos dá pra montar com o estoque atual dos itens (o item que acaba primeiro manda).
    public static int Disponivel(IEnumerable<(int Estoque, int Quantidade)> itens)
    {
        var lista = itens.ToList();
        if (lista.Count == 0)
            return 0;
        return Math.Max(0, lista.Min(i => i.Quantidade <= 0 ? 0 : i.Estoque / i.Quantidade));
    }

    // Estoque que vale para vender: o próprio no produto comum; no combo, quantos dá pra montar com os itens.
    // Ignora o filtro por empresa de propósito (páginas públicas), mas só olha itens da mesma empresa do combo.
    public static async Task<int> EstoqueParaVenderAsync(AppDbContext context, Produto produto)
    {
        if (!produto.EhCombo)
            return produto.Estoque;
        var itens = await context.ItensCombo.IgnoreQueryFilters().AsNoTracking()
            .Where(i => i.ComboId == produto.Id && i.EmpresaId == produto.EmpresaId)
            .Select(i => new { i.Produto.Estoque, i.Produto.ConteudoMl, i.Produto.EstoqueMl, i.Quantidade, i.Ml })
            .ToListAsync();
        if (itens.Count == 0) return 0;
        return Math.Max(0, itens.Min(i => i.Ml > 0
            ? (int)((i.Estoque * (decimal)i.ConteudoMl + i.EstoqueMl) / i.Ml)
            : i.Quantidade <= 0 ? 0 : i.Estoque / i.Quantidade));
    }

    // Confere os itens pedidos para um combo: tem que ter item, quantidade válida, produto da empresa e não pode ser outro combo.
    // Custo também volta calculado: soma do custo de cada item vezes a quantidade.
    public static async Task<(string? Erro, List<ItemCombo> Itens, decimal Custo)> ValidarAsync(
        AppDbContext context, int empresaId, int? comboId, IReadOnlyList<ItemComboRequest> pedidos)
    {
        if (pedidos.Count == 0)
            return ("Escolha pelo menos um produto para o combo.", new(), 0);
        if (pedidos.Count > MaxItens)
            return ($"O combo pode ter no máximo {MaxItens} produtos diferentes.", new(), 0);
        if (pedidos.Any(p => p.Ml < 0 || p.Ml > 5000))
            return ("A dose de cada produto do copão vai de 1 a 5000 ml.", new(), 0);
        if (pedidos.Any(p => p.Ml == 0 && (p.Quantidade < 1 || p.Quantidade > MaxQuantidade)))
            return ($"A quantidade de cada produto do combo vai de 1 a {MaxQuantidade}.", new(), 0);
        if (pedidos.Select(p => p.ProdutoId).Distinct().Count() != pedidos.Count)
            return ("O mesmo produto apareceu duas vezes no combo. Junte numa linha só e mude a quantidade.", new(), 0);
        if (comboId is not null && pedidos.Any(p => p.ProdutoId == comboId))
            return ("O combo não pode ter ele mesmo dentro.", new(), 0);

        var ids = pedidos.Select(p => p.ProdutoId).ToList();
        var produtos = await context.Produtos
            .Where(p => ids.Contains(p.Id) && !p.Excluido)
            .Select(p => new { p.Id, p.Nome, p.EhCombo, p.Custo, p.ConteudoMl })
            .ToListAsync();
        if (produtos.Count != ids.Count)
            return ("Um ou mais produtos do combo não foram encontrados nessa empresa.", new(), 0);
        if (produtos.FirstOrDefault(p => p.EhCombo) is { } outroCombo)
            return ($"\"{outroCombo.Nome}\" já é um combo. Monte o combo só com produtos comuns.", new(), 0);

        if (pedidos.FirstOrDefault(p => p.Ml > 0 && produtos.First(x => x.Id == p.ProdutoId).ConteudoMl <= 0) is { } semConteudo)
            return ($"\"{produtos.First(x => x.Id == semConteudo.ProdutoId).Nome}\" ainda não tem o conteúdo da garrafa em ml. Cadastre o conteúdo (ex.: 1000 ml) nele antes de usar no copão.", new(), 0);

        var custo = pedidos.Sum(p =>
        {
            var prod = produtos.First(x => x.Id == p.ProdutoId);
            return CustoItem(prod.Custo, prod.ConteudoMl, p.Quantidade, p.Ml);
        });

        return (null, pedidos.Select(p => new ItemCombo
        {
            EmpresaId = empresaId,
            ProdutoId = p.ProdutoId,
            Quantidade = p.Ml > 0 ? 1 : p.Quantidade,
            Ml = p.Ml,
        }).ToList(), custo);
    }
}
