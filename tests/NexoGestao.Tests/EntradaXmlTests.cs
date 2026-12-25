using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Data;
using NexoGestao.Api.Deposito;
using NexoGestao.Api.Domain;
using Xunit;

namespace NexoGestao.Tests;

// Entrada pela nota do fornecedor (XML): lê a nota, converte caixa em unidade, grava no histórico com fornecedor e nota,
// não entra duas vezes e leva os boletos para Contas a pagar. Só na própria loja.
public class EntradaXmlTests
{
    private const string Xml = """
        <nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe35261212345678000199550010000001231000001234">
        <ide><nNF>123</nNF></ide><emit><xNome>Distribuidora Boa Ltda</xNome><xFant>Distribuidora Boa</xFant></emit>
        <det nItem="1"><prod><cProd>1</cProd><cEAN>7891000100103</cEAN><xProd>Cerveja Lata 350ml</xProd>
        <NCM>22030000</NCM><uCom>CX</uCom><qCom>2.0000</qCom><vUnCom>42.00</vUnCom><vProd>84.00</vProd></prod></det>
        <det nItem="2"><prod><cProd>2</cProd><cEAN>SEM GTIN</cEAN><xProd>Gelo 5kg</xProd>
        <NCM>22019000</NCM><uCom>UN</uCom><qCom>10.0000</qCom><vUnCom>8.00</vUnCom><vProd>80.00</vProd></prod></det>
        <total><ICMSTot><vNF>164.00</vNF></ICMSTot></total>
        <cobr><dup><nDup>001</nDup><dVenc>2027-01-10</dVenc><vDup>82.00</vDup></dup><dup><nDup>002</nDup><dVenc>2027-02-10</dVenc><vDup>82.00</vDup></dup></cobr>
        </infNFe></NFe></nfeProc>
        """;

    [Fact]
    public void Le_nota_com_itens_unidade_e_boletos()
    {
        var (erro, nota) = NotaFornecedorXml.Ler(Xml);
        Assert.Null(erro);
        Assert.Equal(44, nota!.Chave.Length);
        Assert.Equal("Distribuidora Boa", nota.Fornecedor);
        Assert.Equal(164m, nota.ValorTotal);
        Assert.Equal("CX", nota.Itens[0].Unidade);
        Assert.Equal("7891000100103", nota.Itens[0].CodigoBarras);
        Assert.Null(nota.Itens[1].CodigoBarras);
        Assert.Equal(new[] { 82m, 82m }, nota.Duplicatas.Select(d => d.Valor));
        Assert.Equal(new DateOnly(2027, 2, 10), nota.Duplicatas[1].Vencimento);
    }

    [Fact]
    public void Recusa_arquivo_que_nao_e_nota_e_xml_com_dtd()
    {
        Assert.NotNull(NotaFornecedorXml.Ler("<outraCoisa/>").Erro);
        Assert.NotNull(NotaFornecedorXml.Ler("não é xml").Erro);
        Assert.NotNull(NotaFornecedorXml.Ler("").Erro);
        Assert.NotNull(NotaFornecedorXml.Ler("<!DOCTYPE x [<!ENTITY e SYSTEM \"file:///etc/passwd\">]><infNFe>&e;</infNFe>").Erro);
    }

    private static ControllerContext Usuario(string id)
    {
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        return new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, id) }, "teste")),
                RequestServices = new ServiceCollection().AddSingleton<IConfiguration>(cfg).BuildServiceProvider(),
            },
        };
    }

    private static async Task<AppDbContext> Cenario()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Depósito" }, new Empresa { Id = 2, Nome = "Outra" });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "ajudante", EmpresaId = 1, Papel = PapelUsuario.Atendente },
            new MembroEmpresa { UsuarioId = "outra", EmpresaId = 2, Papel = PapelUsuario.Dono });
        foreach (var e in new[] { 1, 2 })
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = e, Modulo = Modulo.Deposito, Habilitado = true });
        db.Produtos.AddRange(
            new Produto { Id = 1, EmpresaId = 1, Nome = "Cerveja lata", Preco = 5, Estoque = 3, CodigoBarras = "7891000100103" },
            new Produto { Id = 2, EmpresaId = 2, Nome = "Gelo 5kg", Preco = 12, Estoque = 1 });
        await db.SaveChangesAsync();
        return db;
    }

    private static EntradaXmlController Entrada(AppDbContext db, string u) => new(db) { ControllerContext = Usuario(u) };

    [Fact]
    public async Task Conferir_acha_o_produto_pelo_codigo_e_nao_grava_nada()
    {
        var db = await Cenario();
        var r = JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(await Entrada(db, "ajudante").Conferir(1, new EntradaXmlRequest(Xml))).Value);
        var itens = r.GetProperty("itens").EnumerateArray().ToList();
        Assert.Equal(1, itens[0].GetProperty("produtoId").GetInt32());
        Assert.True(itens[0].GetProperty("emEmbalagem").GetBoolean());
        // O gelo da outra loja não aparece: aqui ele é produto novo.
        Assert.Equal(JsonValueKind.Null, itens[1].GetProperty("produtoId").ValueKind);
        Assert.False(r.GetProperty("podeLancarBoletos").GetBoolean());
        Assert.Equal(3, (await db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == 1)).Estoque);
    }

    [Fact]
    public async Task Confirmar_converte_caixa_em_unidade_grava_historico_e_boletos()
    {
        var db = await Cenario();
        var itens = new List<ItemEntradaXml> { new(0, 1, UnidadesPorEmbalagem: 12), new(1, null, PrecoVenda: 12) };
        Assert.IsType<OkObjectResult>(await Entrada(db, "dona").Confirmar(1, new EntradaXmlRequest(Xml, itens, LancarBoletos: true)));

        var cerveja = await db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == 1);
        Assert.Equal(27, cerveja.Estoque); // 3 + 2 caixas de 12
        Assert.Equal(3.5m, cerveja.Custo); // R$ 84 / 24 latas
        var gelo = await db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.EmpresaId == 1 && p.Nome == "Gelo 5kg");
        Assert.Equal(10, gelo.Estoque);
        Assert.Equal(12m, gelo.Preco);
        var movs = await db.MovimentacoesEstoque.IgnoreQueryFilters().Where(m => m.EmpresaId == 1).ToListAsync();
        Assert.Equal(2, movs.Count);
        Assert.All(movs, m => { Assert.Equal(TiposMovimentacao.Compra, m.Tipo); Assert.Equal("Distribuidora Boa", m.Fornecedor); Assert.Equal("123", m.NotaFiscal); });
        Assert.Equal(new[] { 82m, 82m }, (await db.ContasPagar.IgnoreQueryFilters().OrderBy(c => c.Vencimento).ToListAsync()).Select(c => c.Valor));

        Assert.IsType<ConflictObjectResult>(await Entrada(db, "dona").Confirmar(1, new EntradaXmlRequest(Xml, itens)));
        Assert.Equal(27, (await db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == 1)).Estoque);
    }

    [Fact]
    public async Task Atendente_nao_lanca_boletos_e_nao_liga_a_produto_de_outra_loja()
    {
        var db = await Cenario();
        Assert.IsType<BadRequestObjectResult>(await Entrada(db, "ajudante").Confirmar(1, new EntradaXmlRequest(Xml, new() { new(1, 2) })));
        Assert.Equal(1, (await db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == 2)).Estoque);
        Assert.IsType<OkObjectResult>(await Entrada(db, "ajudante").Confirmar(1, new EntradaXmlRequest(Xml, new() { new(1, Ignorar: true) }, LancarBoletos: true)));
        Assert.Empty(await db.ContasPagar.IgnoreQueryFilters().ToListAsync());
        Assert.Equal(5, (await db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == 1)).Estoque); // 3 + 2 (sem dizer o tamanho da caixa)
    }
}
