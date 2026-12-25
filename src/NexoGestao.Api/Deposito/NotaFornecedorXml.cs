using System.Globalization;
using System.Xml;
using System.Xml.Linq;
using NexoGestao.Api.Produtos;

namespace NexoGestao.Api.Deposito;

// Unidade: como veio na nota (CX, FD, UN, PCT...). Quantidade e custo são por essa unidade.
public record ItemNotaFornecedor(string Nome, string? CodigoBarras, string? Ncm, string? Unidade, decimal Quantidade, decimal CustoUnitario, decimal ValorTotal);
// Boleto da nota (duplicata): número, vencimento e valor.
public record DuplicataNota(string? Numero, DateOnly Vencimento, decimal Valor);
public record NotaFornecedor(string Chave, string? Fornecedor, string? Numero, decimal ValorTotal, List<ItemNotaFornecedor> Itens, List<DuplicataNota> Duplicatas);

// Lê o XML da NF-e do fornecedor (com ou sem o envelope nfeProc). Só leitura e sem rede:
// DTD proibido, para o arquivo não puxar nada de fora.
public static class NotaFornecedorXml
{
    public const int TamanhoMaximo = 2_000_000;

    public static (string? Erro, NotaFornecedor? Nota) Ler(string? xml)
    {
        if (string.IsNullOrWhiteSpace(xml))
            return ("Escolha o arquivo XML da nota do fornecedor.", null);
        if (xml.Length > TamanhoMaximo)
            return ("Esse arquivo é grande demais para ser o XML de uma nota.", null);

        XDocument doc;
        try
        {
            var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null };
            using var reader = XmlReader.Create(new StringReader(xml), settings);
            doc = XDocument.Load(reader);
        }
        catch
        {
            return ("Não consegui ler esse arquivo. Confira se é o XML da nota do fornecedor.", null);
        }

        static XElement? Filho(XElement? pai, string nome) => pai?.Elements().FirstOrDefault(e => e.Name.LocalName == nome);
        static string? Texto(XElement? pai, string nome) => Filho(pai, nome)?.Value.Trim() is { Length: > 0 } v ? v : null;
        static decimal Numero(string? v) => decimal.TryParse(v, NumberStyles.Number, CultureInfo.InvariantCulture, out var n) ? n : 0;

        var infNFe = doc.Descendants().FirstOrDefault(e => e.Name.LocalName == "infNFe");
        if (infNFe is null)
            return ("Esse XML não parece ser uma nota fiscal de fornecedor (NF-e).", null);

        var chave = new string((infNFe.Attribute("Id")?.Value ?? "").Where(char.IsAsciiDigit).ToArray());
        if (chave.Length != 44)
            chave = new string((Texto(doc.Descendants().FirstOrDefault(e => e.Name.LocalName == "infProt"), "chNFe") ?? "").Where(char.IsAsciiDigit).ToArray());
        if (chave.Length != 44)
            return ("Não achei a chave de 44 números dessa nota.", null);

        var emit = Filho(infNFe, "emit");
        var ide = Filho(infNFe, "ide");
        var total = infNFe.Descendants().FirstOrDefault(e => e.Name.LocalName == "ICMSTot");

        var itens = new List<ItemNotaFornecedor>();
        foreach (var det in infNFe.Elements().Where(e => e.Name.LocalName == "det"))
        {
            var prod = Filho(det, "prod");
            var nome = Texto(prod, "xProd");
            if (nome is null) continue;
            var codigo = Texto(prod, "cEAN") ?? Texto(prod, "cEANTrib");
            if (codigo is null || !codigo.All(char.IsAsciiDigit) || codigo.Length is < 8 or > 14) codigo = null;
            var ncm = Texto(prod, "NCM");
            if (ncm is not null && (ncm.Length != 8 || !ncm.All(char.IsAsciiDigit))) ncm = null;
            var unidade = Texto(prod, "uCom");
            itens.Add(new ItemNotaFornecedor(
                nome.Length > ProdutosController.TamanhoNome ? nome[..ProdutosController.TamanhoNome] : nome,
                codigo, ncm, unidade is { Length: > 6 } ? unidade[..6] : unidade,
                Numero(Texto(prod, "qCom")), Numero(Texto(prod, "vUnCom")), Numero(Texto(prod, "vProd"))));
        }
        if (itens.Count == 0)
            return ("Essa nota não tem produtos para dar entrada.", null);

        var duplicatas = new List<DuplicataNota>();
        foreach (var dup in infNFe.Descendants().Where(e => e.Name.LocalName == "dup"))
        {
            var valor = Numero(Texto(dup, "vDup"));
            if (valor <= 0 || !DateOnly.TryParseExact(Texto(dup, "dVenc"), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var venc))
                continue;
            duplicatas.Add(new DuplicataNota(Texto(dup, "nDup"), venc, valor));
        }

        var fornecedor = Texto(emit, "xFant") ?? Texto(emit, "xNome");
        return (null, new NotaFornecedor(chave, fornecedor is { Length: > 120 } ? fornecedor[..120] : fornecedor, Texto(ide, "nNF"),
            Numero(Texto(total, "vNF")), itens, duplicatas));
    }
}
