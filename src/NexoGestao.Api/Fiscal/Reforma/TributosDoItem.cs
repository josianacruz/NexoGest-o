using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Fiscal.Reforma;

// O que vai do IBS/CBS em cada item da nota (NT 2025.002 e NT 2026.005), montado a partir do cadastro e da loja.
// - Regime regular (Lucro Presumido/Real, ou Simples que escolheu pagar por fora do DAS): CST, cClassTrib e os
//   valores de IBS (estado e município) e CBS pela alíquota do ano.
// - Simples (ME/EPP) dentro do DAS: CST, cClassTrib, cAtivSN e o grupo do Simples (gTribSN) com as alíquotas efetivas
//   que o contador informou.
// - MEI: nada (a nota do MEI não leva o grupo).
public record GrupoSimples(decimal PIbsSn, decimal VIbsSn, decimal PCbsSn, decimal VCbsSn);

public record TributosDoItem(string? Cst, string? CClassTrib, string? CAtivSN, ValoresIbsCbs? Regular, GrupoSimples? Simples);

public static class MontarTributos
{
    public static TributosDoItem? Do(Produto p, decimal valorItem, ConfiguracaoFiscal? cfg, DateOnly dia)
    {
        var regime = cfg?.RegimeTributario;
        if (regime == "Mei")
            return null;
        var (cst, cClassTrib, _) = ConferenciaFiscal.CodigosEfetivos(p, cfg);
        if (cClassTrib is null)
            return null;
        var classTrib = TabelaClassTrib.Achar(cClassTrib);
        var simplesNoDas = regime == "SimplesNacional" && !(cfg?.RegimeRegularIbsCbs ?? false);
        if (simplesNoDas)
        {
            GrupoSimples? grupo = null;
            if (cfg?.AliquotaIbsSimples is { } pIbs && cfg.AliquotaCbsSimples is { } pCbs)
            {
                var baseCalc = decimal.Round(valorItem, 2);
                grupo = new GrupoSimples(pIbs, decimal.Round(baseCalc * pIbs / 100, 2, MidpointRounding.AwayFromZero),
                    pCbs, decimal.Round(baseCalc * pCbs / 100, 2, MidpointRounding.AwayFromZero));
            }
            return new TributosDoItem(cst, cClassTrib, cfg?.CAtivSN, null, grupo);
        }
        return new TributosDoItem(cst, cClassTrib, regime == "SimplesNacional" ? cfg?.CAtivSN : null,
            CalculoIbsCbs.Calcular(valorItem, classTrib, AliquotasReforma.DoAno(dia.Year)), null);
    }
}
