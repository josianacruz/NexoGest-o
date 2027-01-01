namespace NexoGestao.Api.Fiscal.Reforma;

// Quando cada loja passa a ter que mandar o IBS/CBS na NF-e/NFC-e, pelo regime dela.
// - Lucro Presumido/Real (regime normal): obrigatório em produção desde 03/08/2026 (NT 2025.002 v1.40).
// - Simples Nacional (ME/EPP), venda de mercadorias: a partir de 01/03/2027 (Ato Conjunto RFB/CGIBS nº 7/2026,
//   DOU de 13/11/2026). O jeito de preencher é o da NT 2026.005 (cAtivSN e grupo do Simples, gTribSN).
// - MEI: não informa o grupo do IBS/CBS na nota (NT 2026.005).
public record PrazoDaLoja(string Regime, bool PrecisaCodigos, DateOnly? Desde, bool JaValendo, string Texto);

public static class PrazosReforma
{
    public static readonly DateOnly RegimeNormal = new(2026, 8, 3);
    public static readonly DateOnly Simples = new(2027, 3, 1);

    public static bool EhRegimeNormal(string? regime) => regime is "LucroPresumido" or "LucroReal";

    public static PrazoDaLoja DaLoja(string? regime, DateOnly hoje) => regime switch
    {
        "LucroPresumido" or "LucroReal" => new(regime, true, RegimeNormal, hoje >= RegimeNormal,
            "No Lucro Presumido ou Real, a nota já precisa do CST e do cClassTrib em cada produto, com o IBS e a CBS calculados (desde 03/08/2026)."),
        "SimplesNacional" => new(regime, true, Simples, hoje >= Simples,
            hoje >= Simples
                ? "No Simples Nacional, a nota de venda já precisa do CST e do cClassTrib em cada produto (desde 01/03/2027)."
                : "No Simples Nacional, a nota de venda passa a precisar do CST e do cClassTrib em cada produto a partir de 01/03/2027. Dá para deixar pronto agora."),
        "Mei" => new(regime, false, null, false,
            "MEI não informa o IBS e a CBS na nota. Não precisa preencher os códigos novos."),
        _ => new(regime ?? "", true, null, false,
            "Escolha o regime da loja na configuração da nota fiscal para o sistema saber as datas que valem."),
    };

    // Código de atividade do Simples por item (NT 2026.005, campo cAtivSN).
    public static readonly IReadOnlyDictionary<string, string> AtividadesSimples = new Dictionary<string, string>
    {
        ["01"] = "Revenda de mercadorias ou venda do que a própria loja fabrica (Anexo I)",
        ["02"] = "Outros bens materiais, sem ICMS (Anexo I)",
        ["03"] = "Venda do que a loja fabrica com incentivo na Zona Franca de Manaus (Anexo II)",
        ["04"] = "Outros bens materiais com incentivo na Zona Franca de Manaus, sem ICMS (Anexo II)",
        ["90"] = "Operação não tributável",
    };
}
