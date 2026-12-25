using NexoGestao.Api.Domain;
using NexoGestao.Api.Fiscal;
using Xunit;

namespace NexoGestao.Tests;

// Combo fechado para levar sai desmembrado no cupom: cada componente com o próprio NCM e o desconto do combo rateado,
// fechando no valor cobrado. Copão (insumo em ml) continua 1 item com o NCM do próprio copão.
public class ItensDaNotaTests
{
    private static readonly Produto Whisky = new() { Id = 1, Nome = "Whisky 1L", Preco = 80, Ncm = "22083020", ConteudoMl = 1000 };
    private static readonly Produto Energetico = new() { Id = 2, Nome = "Energético", Preco = 10, Ncm = "22029900" };
    private static readonly Produto Gelo = new() { Id = 3, Nome = "Gelo", Preco = 8, Ncm = "22019000" };
    private static readonly Produto Combo = new() { Id = 10, Nome = "Combo Uísque", Preco = 99, EhCombo = true };
    private static readonly Produto Copao = new() { Id = 11, Nome = "Copão", Preco = 18, EhCombo = true, Ncm = "22089000" };

    private static Dictionary<int, Produto> Produtos() => new[] { Whisky, Energetico, Gelo, Combo, Copao }.ToDictionary(p => p.Id);
    private static Dictionary<int, List<ItemCombo>> Fichas() => new()
    {
        [10] = new() { new() { ComboId = 10, ProdutoId = 1, Quantidade = 1 }, new() { ComboId = 10, ProdutoId = 2, Quantidade = 4 }, new() { ComboId = 10, ProdutoId = 3, Quantidade = 1 } },
        [11] = new() { new() { ComboId = 11, ProdutoId = 1, Ml = 100 }, new() { ComboId = 11, ProdutoId = 2, Quantidade = 1 } },
    };

    [Fact]
    public void Combo_fechado_sai_desmembrado_com_o_ncm_de_cada_item_e_o_desconto_rateado()
    {
        // Cheio: 80 + 4x10 + 8 = 128. Cobrado: 2 combos de 99 = 198, contra 256 cheio: desconto de 58.
        var itens = ItensDaNota.Montar(new[] { new ItemVenda { ProdutoId = 10, Quantidade = 2, PrecoUnitario = 99 } }, Produtos(), Fichas());

        Assert.Equal(new[] { "22083020", "22029900", "22019000" }, itens.Select(i => i.Ncm));
        Assert.Equal(new[] { 2, 8, 2 }, itens.Select(i => i.Quantidade));
        Assert.Equal(58m, itens.Sum(i => i.Desconto));
        Assert.Equal(198m, itens.Sum(i => i.Quantidade * i.PrecoUnitario - i.Desconto));
        Assert.All(itens, i => Assert.Equal("Combo Uísque", i.Combo));
        // Rateio proporcional: o whisky (160 de 256) leva 62,5% do desconto.
        Assert.Equal(36.25m, itens[0].Desconto);
    }

    [Fact]
    public void Combo_mais_caro_que_os_itens_vira_acrescimo_e_fecha_no_valor()
    {
        var itens = ItensDaNota.Montar(new[] { new ItemVenda { ProdutoId = 10, Quantidade = 1, PrecoUnitario = 130 } }, Produtos(), Fichas());
        Assert.Equal(2m, itens.Sum(i => i.Acrescimo));
        Assert.All(itens, i => Assert.Equal(0m, i.Desconto));
        Assert.Equal(130m, itens.Sum(i => i.Quantidade * i.PrecoUnitario + i.Acrescimo));
    }

    [Fact]
    public void Copao_e_produto_comum_saem_como_um_item()
    {
        var itens = ItensDaNota.Montar(new[]
        {
            new ItemVenda { ProdutoId = 11, Quantidade = 3, PrecoUnitario = 18 },
            new ItemVenda { ProdutoId = 2, Quantidade = 2, PrecoUnitario = 10 },
        }, Produtos(), Fichas());
        Assert.Equal(new[] { ("Copão", "22089000", 3), ("Energético", "22029900", 2) }, itens.Select(i => (i.Nome, i.Ncm, i.Quantidade)));
        Assert.All(itens, i => Assert.Equal(0m, i.Desconto));
    }

    [Fact]
    public void Ncm_conferido_e_o_dos_componentes_do_combo()
    {
        var produtos = Produtos();
        produtos[3] = new Produto { Id = 3, Nome = "Gelo", Preco = 8 }; // gelo sem NCM
        var conferidos = ItensDaNota.ProdutosDoCupom(new[] { new ItemVenda { ProdutoId = 10, Quantidade = 1, PrecoUnitario = 99 } }, produtos, Fichas()).ToList();
        Assert.Equal(new[] { "Whisky 1L", "Energético", "Gelo" }, conferidos.Select(p => p.Nome));
        Assert.DoesNotContain(conferidos, p => p.Nome == "Combo Uísque");
    }
}
