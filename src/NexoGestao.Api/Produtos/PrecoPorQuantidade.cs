using System.Text.Json;

namespace NexoGestao.Api.Produtos;

// "Leve mais, pague menos": 2 por R$ 25, 3 por R$ 35... O preço de 1 unidade continua sendo o Preco do produto.
public record FaixaPreco(int Quantidade, decimal Preco);

public static class PrecoPorQuantidade
{
    public const int MaxFaixas = 5;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static List<FaixaPreco> Ler(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
            return new();
        try
        {
            return (JsonSerializer.Deserialize<List<FaixaPreco>>(json, Json) ?? new())
                .Where(f => f.Quantidade >= 2 && f.Preco > 0)
                .OrderBy(f => f.Quantidade)
                .ToList();
        }
        catch (JsonException)
        {
            return new();
        }
    }

    // Confere as faixas da tela. Devolve o JSON para gravar (nulo quando não tem faixa).
    public static (string? Erro, string? Json) Sanitizar(IReadOnlyList<FaixaPreco>? faixas)
    {
        if (faixas is null || faixas.Count == 0)
            return (null, null);
        if (faixas.Count > MaxFaixas)
            return ($"Coloque no máximo {MaxFaixas} preços por quantidade.", null);
        if (faixas.Any(f => f.Quantidade < 2 || f.Quantidade > 999))
            return ("O preço por quantidade vale a partir de 2 unidades (até 999). O preço de 1 unidade é o campo Preço.", null);
        if (faixas.Any(f => f.Preco <= 0 || f.Preco > 1_000_000))
            return ("Cada preço por quantidade precisa ser maior que zero.", null);
        if (faixas.Select(f => f.Quantidade).Distinct().Count() != faixas.Count)
            return ("A mesma quantidade apareceu duas vezes nos preços por quantidade.", null);
        var ordenadas = faixas.OrderBy(f => f.Quantidade).Select(f => new FaixaPreco(f.Quantidade, Math.Round(f.Preco, 2))).ToList();
        return (null, JsonSerializer.Serialize(ordenadas, Json));
    }

    // Quanto cobrar por "quantidade" unidades: usa primeiro o pacote maior que couber (2 por R$ 25),
    // o que sobrar sai pelo preço de 1 unidade. Volta em linhas (quantidade x preço unitário) que somam
    // o valor exato em centavos, para a venda e os relatórios baterem.
    public static List<(int Quantidade, decimal PrecoUnitario)> Linhas(decimal precoUnitario, IReadOnlyList<FaixaPreco> faixas, int quantidade)
    {
        var linhas = new List<(int Quantidade, decimal PrecoUnitario)>();
        var resta = quantidade;
        foreach (var faixa in faixas.Where(f => f.Quantidade >= 2).OrderByDescending(f => f.Quantidade))
        {
            var pacotes = resta / faixa.Quantidade;
            if (pacotes == 0)
                continue;
            resta -= pacotes * faixa.Quantidade;
            var unitario = Math.Floor(faixa.Preco / faixa.Quantidade * 100) / 100;
            if (unitario * faixa.Quantidade == faixa.Preco)
            {
                linhas.Add((pacotes * faixa.Quantidade, unitario));
            }
            else
            {
                // Ex.: 3 por R$ 10 = 2 x 3,33 + 1 x 3,34 (fecha os 10 certinho).
                linhas.Add((pacotes * (faixa.Quantidade - 1), unitario));
                linhas.Add((pacotes, faixa.Preco - unitario * (faixa.Quantidade - 1)));
            }
        }
        if (resta > 0)
            linhas.Add((resta, precoUnitario));

        return linhas
            .GroupBy(l => l.PrecoUnitario)
            .Select(g => (g.Sum(l => l.Quantidade), g.Key))
            .ToList();
    }

    public static decimal Total(decimal precoUnitario, IReadOnlyList<FaixaPreco> faixas, int quantidade) =>
        Linhas(precoUnitario, faixas, quantidade).Sum(l => l.Quantidade * l.PrecoUnitario);
}
