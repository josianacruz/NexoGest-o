using NexoGestao.Api.Produtos;
using Xunit;

namespace NexoGestao.Tests;

public class EntradaXmlTests
{
    private const string Xml = """
        <nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe35261212345678000199550010000001231000001234">
        <ide><nNF>123</nNF></ide><emit><xNome>Distribuidora Boa</xNome></emit>
        <det nItem="1"><prod><cProd>1</cProd><cEAN>7891000100103</cEAN><xProd>Cerveja Lata 350ml</xProd>
        <NCM>22030000</NCM><qCom>24.0000</qCom><vUnCom>3.50</vUnCom></prod></det>
        <det nItem="2"><prod><cProd>2</cProd><cEAN>SEM GTIN</cEAN><xProd>Gelo 5kg</xProd>
        <NCM>22019000</NCM><qCom>10.0000</qCom><vUnCom>8.00</vUnCom></prod></det>
        <total><ICMSTot><vNF>164.00</vNF></ICMSTot></total>
        </infNFe></NFe></nfeProc>
        """;

    [Fact]
    public void LeNotaDoFornecedorComItensCodigoENcm()
    {
        var (erro, nota) = NotaFornecedorXml.Ler(Xml);
        Assert.Null(erro);
        Assert.Equal(44, nota!.Chave.Length);
        Assert.Equal("Distribuidora Boa", nota.Fornecedor);
        Assert.Equal(164m, nota.ValorTotal);
        Assert.Equal(2, nota.Itens.Count);
        Assert.Equal("7891000100103", nota.Itens[0].CodigoBarras);
        Assert.Equal("22030000", nota.Itens[0].Ncm);
        Assert.Equal(24m, nota.Itens[0].Quantidade);
        Assert.Equal(3.50m, nota.Itens[0].CustoUnitario);
        Assert.Null(nota.Itens[1].CodigoBarras);
    }

    [Fact]
    public void RecusaArquivoQueNaoENota()
    {
        Assert.NotNull(NotaFornecedorXml.Ler("<outraCoisa/>").Erro);
        Assert.NotNull(NotaFornecedorXml.Ler("não é xml").Erro);
        Assert.NotNull(NotaFornecedorXml.Ler("").Erro);
    }
}
