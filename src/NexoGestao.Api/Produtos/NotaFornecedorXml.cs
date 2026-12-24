using System.Globalization;
using System.Xml;
using System.Xml.Linq;

namespace NexoGestao.Api.Produtos;

public record ItemNotaFornecedor(string Nome, string? CodigoBarras, string? Ncm, decimal Quantidade, decimal CustoUnitario);
public record NotaFornecedor(string Chave, string? Fornecedor, string? Numero, decimal ValorTotal, List<ItemNotaFornecedor> Itens);

// Lê o XML da NF-e do fornecedor (com ou sem o envelope nfeProc). Só leitura, sem rede:
// DTD proibido para o arquivo não puxar nada de fora.
public static class NotaFornecedorXml
{
    public static (string? Erro, NotaFornecedor? Nota) Ler(string? xml)
    {
        if (string.IsNullOrWhiteSpace(xml))
            return ("Escolha o arquivo XML da nota do fornecedor.", null);
        if (xml.Length > 2_000_000)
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

        string? Texto(XElement? pai, string nome) =>
            pai?.Elements().FirstOrDefault(e => e.Name.LocalName == nome)?.Value.Trim() is { Length: > 0 } v ? v : null;
        decimal Numero(string? v) =>
            decimal.TryParse(v, NumberStyles.Any, CultureInfo.InvariantCulture, out var n) ? n : 0;

        var infNFe = doc.Descendants().FirstOrDefault(e => e.Name.LocalName == "infNFe");
        if (infNFe is null)
            return ("Esse XML não parece ser uma nota fiscal de fornecedor (NF-e).", null);

        var chave = new string((infNFe.Attribute("Id")?.Value ?? "").Where(char.IsDigit).ToArray());
        if (chave.Length != 44)
            chave = new string((Texto(doc.Descendants().FirstOrDefault(e => e.Name.LocalName == "protNFe"), "chNFe") ?? "")
                .Where(char.IsDigit).ToArray());
        if (chave.Length != 44)
            return ("Não achei a chave de 44 números dessa nota.", null);

        var emit = infNFe.Elements().FirstOrDefault(e => e.Name.LocalName == "emit");
        var ide = infNFe.Elements().FirstOrDefault(e => e.Name.LocalName == "ide");
        var total = infNFe.Descendants().FirstOrDefault(e => e.Name.LocalName == "ICMSTot");

        var itens = new List<ItemNotaFornecedor>();
        foreach (var det in infNFe.Elements().Where(e => e.Name.LocalName == "det"))
        {
            var prod = det.Elements().FirstOrDefault(e => e.Name.LocalName == "prod");
            var nome = Texto(prod, "xProd");
            if (nome is null) continue;
            var codigo = Texto(prod, "cEAN") ?? Texto(prod, "cEANTrib");
            if (codigo is "SEM GTIN" or "0") codigo = null;
            var ncm = Texto(prod, "NCM");
            if (ncm is not null && (ncm.Length != 8 || !ncm.All(char.IsDigit))) ncm = null;
            itens.Add(new ItemNotaFornecedor(
                nome.Length > ProdutosController.TamanhoNome ? nome[..ProdutosController.TamanhoNome] : nome,
                codigo, ncm, Numero(Texto(prod, "qCom")), Numero(Texto(prod, "vUnCom"))));
        }
        if (itens.Count == 0)
            return ("Essa nota não tem produtos para dar entrada.", null);

        return (null, new NotaFornecedor(chave, Texto(emit, "xNome"), Texto(ide, "nNF"),
            Numero(Texto(total, "vNF")), itens));
    }
}
