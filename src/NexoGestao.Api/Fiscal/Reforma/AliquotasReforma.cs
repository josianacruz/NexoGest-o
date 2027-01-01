namespace NexoGestao.Api.Fiscal.Reforma;

// Alíquotas do IBS e da CBS por ano (regime regular). Fonte: Ministério da Fazenda, "CBS: o que muda no seu dia a dia
// em 2027" (dez/2026): em 2027 a CBS é 10,4% (referência 10,5% da Resolução do Senado 61/2026, menos 0,1 ponto;
// LC 214/2025 arts. 347 e 349) e o IBS é 0,1% (0,05% do estado + 0,05% do município; ADCT art. 127).
// Em 2026 (ano de teste): CBS 0,9% e IBS 0,1% só estadual. De 2029 em diante o IBS sobe aos poucos e a lei ainda
// depende de resoluções novas: até lá o sistema usa as de 2028 e avisa para conferir.
public record Aliquotas(int Ano, decimal Cbs, decimal IbsUf, decimal IbsMun, bool Confirmada)
{
    public decimal Ibs => IbsUf + IbsMun;
}

public static class AliquotasReforma
{
    public const string Fonte = "Ministério da Fazenda (dez/2026), LC 214/2025 e Resolução do Senado 61/2026";

    public static Aliquotas DoAno(int ano) => ano switch
    {
        <= 2026 => new(2026, 0.9m, 0.1m, 0m, true),
        2027 or 2028 => new(ano, 10.4m, 0.05m, 0.05m, true),
        _ => new(ano, 10.4m, 0.05m, 0.05m, false),
    };
}

public record ValoresIbsCbs(decimal Base, decimal PIbsUf, decimal VIbsUf, decimal PIbsMun, decimal VIbsMun, decimal PCbs, decimal VCbs)
{
    public decimal VIbs => VIbsUf + VIbsMun;
}

public static class CalculoIbsCbs
{
    /// <summary>
    /// Valor de um item no regime regular: base = valor do item (preço x quantidade, menos desconto, mais acréscimo);
    /// alíquota reduzida pelo % do cClassTrib. Sem % conhecido (cClassTrib que depende de regra específica), devolve null
    /// e quem preenche é o contador/provedor. Arredonda em 2 casas, como a nota.
    /// </summary>
    public static ValoresIbsCbs? Calcular(decimal valorItem, ClassTrib? classTrib, Aliquotas a)
    {
        if (classTrib?.ReducaoIbs is not { } redIbs || classTrib.ReducaoCbs is not { } redCbs || valorItem < 0)
            return null;
        var baseCalc = decimal.Round(valorItem, 2);
        decimal Efetiva(decimal aliquota, decimal reducao) => decimal.Round(aliquota * (100 - reducao) / 100, 4);
        var pUf = Efetiva(a.IbsUf, redIbs);
        var pMun = Efetiva(a.IbsMun, redIbs);
        var pCbs = Efetiva(a.Cbs, redCbs);
        decimal Valor(decimal p) => decimal.Round(baseCalc * p / 100, 2, MidpointRounding.AwayFromZero);
        return new ValoresIbsCbs(baseCalc, pUf, Valor(pUf), pMun, Valor(pMun), pCbs, Valor(pCbs));
    }
}
