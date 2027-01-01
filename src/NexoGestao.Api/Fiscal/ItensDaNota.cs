using NexoGestao.Api.Domain;
using NexoGestao.Api.Fiscal.Reforma;

namespace NexoGestao.Api.Fiscal;

// Monta os itens do cupom/nota a partir da venda gravada.
// Combo fechado para levar (kit só com itens por unidade: garrafa + energéticos + gelo) sai desmembrado:
// cada componente com o próprio NCM e o preço normal dele, e a diferença do combo vai rateada em cada item
// (desconto quando o combo é mais barato que os itens somados, acréscimo quando é mais caro), fechando
// certinho no valor cobrado. Copão e dose (combo com insumo em ml) é bebida preparada: sai como 1 item, com o NCM do próprio copão.
public static class ItensDaNota
{
    public static bool Desmembra(Produto p, IReadOnlyDictionary<int, List<ItemCombo>> itensCombo) =>
        p.EhCombo && itensCombo.TryGetValue(p.Id, out var itens) && itens.Count > 0 && itens.All(i => i.Ml == 0 && i.Quantidade > 0);

    // Os produtos que entram no cupom (os componentes no lugar do combo desmembrado), para conferir o NCM.
    public static IEnumerable<Produto> ProdutosDoCupom(IEnumerable<ItemVenda> itens, IReadOnlyDictionary<int, Produto> produtos, IReadOnlyDictionary<int, List<ItemCombo>> itensCombo)
    {
        foreach (var i in itens)
        {
            if (!produtos.TryGetValue(i.ProdutoId, out var p))
                continue;
            if (Desmembra(p, itensCombo))
            {
                foreach (var c in itensCombo[p.Id])
                    if (produtos.TryGetValue(c.ProdutoId, out var comp))
                        yield return comp;
            }
            else
                yield return p;
        }
    }

    // cfg/dia: com a configuração da loja, cada item leva também o CEST e o IBS/CBS da reforma (ver Reforma/TributosDoItem).
    public static List<ItemDaNota> Montar(IEnumerable<ItemVenda> itens, IReadOnlyDictionary<int, Produto> produtos, IReadOnlyDictionary<int, List<ItemCombo>> itensCombo,
        ConfiguracaoFiscal? cfg = null, DateOnly? dia = null)
    {
        var hoje = dia ?? DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-3));
        var saida = new List<ItemDaNota>();
        foreach (var item in itens)
        {
            var p = produtos[item.ProdutoId];
            if (!Desmembra(p, itensCombo))
            {
                saida.Add(new ItemDaNota(p.Nome, Digitos(p.Ncm), p.CodigoBarras, item.Quantidade, item.PrecoUnitario,
                    Cest: Cest(p), Tributos: MontarTributos.Do(p, item.PrecoUnitario * item.Quantidade, cfg, hoje)));
                continue;
            }

            var cobrado = decimal.Round(item.PrecoUnitario * item.Quantidade, 2);
            var partes = itensCombo[p.Id]
                .Where(c => produtos.ContainsKey(c.ProdutoId))
                .Select(c =>
                {
                    var comp = produtos[c.ProdutoId];
                    var qtd = c.Quantidade * item.Quantidade;
                    return (Comp: comp, Qtd: qtd, Cheio: decimal.Round(comp.Preco * qtd, 2));
                })
                .ToList();
            var somaCheia = partes.Sum(x => x.Cheio);
            if (somaCheia <= 0)
            {
                // Componentes sem preço: o valor do combo é dividido pela quantidade de cada um.
                var totalQtd = partes.Sum(x => x.Qtd);
                partes = partes.Select(x => (x.Comp, x.Qtd, Cheio: decimal.Round(cobrado * x.Qtd / totalQtd, 2))).ToList();
                somaCheia = partes.Sum(x => x.Cheio);
            }

            var diferenca = somaCheia - cobrado; // > 0: desconto do combo; < 0: acréscimo
            var restante = Math.Abs(diferenca);
            for (var k = 0; k < partes.Count; k++)
            {
                var (comp, qtd, cheio) = partes[k];
                var parte = k == partes.Count - 1 ? restante : decimal.Round(Math.Abs(diferenca) * cheio / somaCheia, 2);
                parte = Math.Min(parte, restante);
                restante -= parte;
                // Preço unitário = valor cheio da linha / quantidade (até 4 casas, como a nota aceita).
                var unitario = decimal.Round(cheio / qtd, 4);
                var desconto = diferenca > 0 ? parte : 0;
                var acrescimo = diferenca < 0 ? parte : 0;
                saida.Add(new ItemDaNota(comp.Nome, Digitos(comp.Ncm), comp.CodigoBarras, qtd, unitario,
                    Desconto: desconto, Acrescimo: acrescimo, Combo: p.Nome,
                    Cest: Cest(comp), Tributos: MontarTributos.Do(comp, cheio - desconto + acrescimo, cfg, hoje)));
            }
        }
        return saida;
    }

    private static string? Cest(Produto p) => Digitos(p.Cest) is { Length: 7 } c ? c : null;

    private static string Digitos(string? texto) => new((texto ?? "").Where(char.IsDigit).ToArray());
}
