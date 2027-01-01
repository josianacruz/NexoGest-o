using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Fiscal.Reforma;

public enum NivelAviso { Atencao, Erro }

// Um problema no cadastro fiscal, em português simples, com o jeito de resolver.
public record AvisoFiscal(NivelAviso Nivel, string Campo, string Texto, string ComoResolver);

public record ConferenciaDoProduto(
    int ProdutoId,
    string Nome,
    string? Ncm,
    string? NcmDescricao,
    string? Cest,
    string? Cst,
    string? CClassTrib,
    string? CClassTribNome,
    bool UsaPadraoDaLoja,
    List<AvisoFiscal> Avisos)
{
    public bool Pronto => Avisos.All(a => a.Nivel != NivelAviso.Erro);
}

// Confere o cadastro fiscal de um produto antes de a nota sair (e na tela do contador), para a Sefaz não recusar.
// Só LÊ o produto e a configuração da própria loja; as tabelas oficiais (NCM e cClassTrib) são iguais para todas.
public class ConferenciaFiscal
{
    private readonly CatalogoNcm _ncm;

    public ConferenciaFiscal(CatalogoNcm ncm) => _ncm = ncm;

    public static (string? Cst, string? CClassTrib, bool DoPadrao) CodigosEfetivos(Produto p, ConfiguracaoFiscal? cfg)
    {
        if (p.CClassTrib is not null || p.CstIbsCbs is not null)
            return (p.CstIbsCbs ?? p.CClassTrib?[..3], p.CClassTrib, false);
        if (cfg?.CClassTribPadrao is { } padrao)
            return (cfg.CstIbsCbsPadrao ?? padrao[..3], padrao, true);
        return (null, null, false);
    }

    public async Task<ConferenciaDoProduto> ConferirAsync(Produto p, ConfiguracaoFiscal? cfg, DateOnly hoje, CancellationToken ct = default)
    {
        var avisos = new List<AvisoFiscal>();
        var ncm = new string((p.Ncm ?? "").Where(char.IsAsciiDigit).ToArray());
        string? ncmDescricao = null;

        if (ncm.Length == 0)
            avisos.Add(new(NivelAviso.Erro, "ncm", "Está sem NCM.", "Busque o NCM pelo nome do produto no cadastro, ou copie da nota de compra do fornecedor."));
        else if (ncm.Length != 8)
            avisos.Add(new(NivelAviso.Erro, "ncm", $"O NCM {ncm} não tem 8 números.", "Confira na nota de compra: o NCM sempre tem 8 números."));
        else if (await _ncm.CarregadoAsync(ct))
        {
            var oficial = await _ncm.AcharAsync(ncm, ct);
            if (oficial is null)
                avisos.Add(new(NivelAviso.Erro, "ncm", $"O NCM {CatalogoNcm.Formatar(ncm)} não existe na tabela oficial.", "Pode ter sido digitado errado ou trocado pelo governo. Busque de novo pelo nome do produto."));
            else
            {
                ncmDescricao = oficial.Descricao;
                if (!CatalogoNcm.Vigente(oficial, hoje))
                    avisos.Add(new(NivelAviso.Erro, "ncm", $"O NCM {CatalogoNcm.Formatar(ncm)} não vale mais (venceu em {oficial.Fim:dd/MM/yyyy}).", "Troque pelo código novo. A busca do cadastro mostra só os que valem hoje."));
                else if (await _ncm.CombinaComNomeAsync(p.Nome, oficial, ct) == false)
                    avisos.Add(new(NivelAviso.Atencao, "ncm", $"O NCM {CatalogoNcm.Formatar(ncm)} é de \"{oficial.DescricaoItem}\" e não parece com \"{p.Nome}\".", "Confira com o contador ou na nota de compra. NCM errado é um dos motivos mais comuns de nota recusada."));
            }
        }

        var cest = new string((p.Cest ?? "").Where(char.IsAsciiDigit).ToArray());
        if (cest.Length > 0 && cest.Length != 7)
            avisos.Add(new(NivelAviso.Erro, "cest", "O CEST tem que ter 7 números.", "Confira na nota de compra ou com o contador."));
        else if (cest.Length == 0 && ncm.StartsWith("22"))
            avisos.Add(new(NivelAviso.Atencao, "cest", "Bebida sem CEST.", "Em SP, bebidas costumam ter substituição tributária, e aí a nota pede o CEST (7 números). Confira com o contador."));

        var prazo = PrazosReforma.DaLoja(cfg?.RegimeTributario, hoje);
        var (cst, cClassTrib, doPadrao) = CodigosEfetivos(p, cfg);
        var classTrib = TabelaClassTrib.Achar(cClassTrib);
        if (prazo.PrecisaCodigos)
        {
            var nivel = prazo.JaValendo ? NivelAviso.Erro : NivelAviso.Atencao;
            var quando = prazo.JaValendo ? "" : $" A nota vai pedir a partir de {prazo.Desde:dd/MM/yyyy}.";
            if (cClassTrib is null)
                avisos.Add(new(nivel, "cclasstrib", "Está sem o CST e o cClassTrib do IBS/CBS." + quando, "Escolha a classificação no cadastro, ou use o padrão da loja. O contador da loja confirma qual é."));
            else if (classTrib is null)
                avisos.Add(new(NivelAviso.Erro, "cclasstrib", $"O cClassTrib {cClassTrib} não existe na tabela oficial.", "Escolha de novo na lista do cadastro."));
            else if (cst != classTrib.Cst)
                avisos.Add(new(NivelAviso.Erro, "cclasstrib", $"O CST {cst} não combina com o cClassTrib {cClassTrib} (esse é do CST {classTrib.Cst}).", "Os 3 primeiros números do cClassTrib são o CST. Escolha de novo na lista."));
        }
        else if (classTrib is not null && cst != classTrib.Cst)
            avisos.Add(new(NivelAviso.Erro, "cclasstrib", $"O CST {cst} não combina com o cClassTrib {cClassTrib}.", "Os 3 primeiros números do cClassTrib são o CST."));

        return new ConferenciaDoProduto(p.Id, p.Nome, ncm.Length > 0 ? ncm : null, ncmDescricao, cest.Length > 0 ? cest : null,
            cst, cClassTrib, classTrib?.Nome, doPadrao, avisos);
    }

    /// <summary>O que falta na configuração da loja para a reforma (não é por produto).</summary>
    public static List<AvisoFiscal> ConferirLoja(ConfiguracaoFiscal? cfg, DateOnly hoje)
    {
        var avisos = new List<AvisoFiscal>();
        var regime = cfg?.RegimeTributario;
        if (regime is null)
        {
            avisos.Add(new(NivelAviso.Atencao, "regime", "A loja está sem regime tributário.", "Escolha o regime (Simples, MEI, Lucro Presumido ou Real) na configuração da nota."));
            return avisos;
        }
        if (regime == "SimplesNacional" && !(cfg?.RegimeRegularIbsCbs ?? false))
        {
            var nivel = hoje >= PrazosReforma.Simples ? NivelAviso.Erro : NivelAviso.Atencao;
            if (cfg?.CAtivSN is null)
                avisos.Add(new(nivel, "cativsn", "Falta o código de atividade do Simples (cAtivSN).", "Quase toda loja que revende usa 01. O contador confirma."));
            if (cfg?.AliquotaIbsSimples is null || cfg.AliquotaCbsSimples is null)
                avisos.Add(new(nivel, "aliquotasn", "Faltam as alíquotas do IBS e da CBS do Simples da loja.", "São a parte do IBS e da CBS dentro do DAS da loja. Peça ao contador, ele calcula pela faixa de faturamento."));
        }
        return avisos;
    }
}
