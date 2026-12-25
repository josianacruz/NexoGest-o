using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using Xunit;

namespace NexoGestao.Tests;

// Reforma tributária (IBS/CBS, 2027): CST-IBS/CBS (3 números) e cClassTrib (6 números) no cadastro do produto.
// Opcionais: vazio fica vazio, tamanho errado é recusado, e editar sem mandar os campos não apaga o que já tinha.
public class CodigosReformaTests
{
    [Theory]
    [InlineData("000", 3, "000")]
    [InlineData(" 200 ", 3, "200")]
    [InlineData("000001", 6, "000001")]
    [InlineData("000.001", 6, "000001")]
    [InlineData("", 3, null)]
    [InlineData("12", 3, null)]
    [InlineData("1234567", 6, null)]
    public void Normaliza_so_com_o_tamanho_certo(string texto, int tamanho, string? esperado) =>
        Assert.Equal(esperado, CodigosReforma.Normalizar(texto, tamanho));

    [Fact]
    public void Vazio_ou_nulo_nao_e_erro()
    {
        Assert.False(CodigosReforma.Invalido(null, 3));
        Assert.False(CodigosReforma.Invalido("  ", 3));
        Assert.True(CodigosReforma.Invalido("12", 3));
    }

    [Fact]
    public async Task Cadastro_grava_recusa_tamanho_errado_e_editar_sem_os_campos_mantem()
    {
        var db = await Banco();
        var p = new ProdutosController(db) { ControllerContext = Dona() };

        Assert.IsType<BadRequestObjectResult>(await p.Criar(1, new CriarProdutoRequest("Cerveja", null, 5, 3, 1, 0, CstIbsCbs: "12")));
        Assert.IsType<BadRequestObjectResult>(await p.Criar(1, new CriarProdutoRequest("Cerveja", null, 5, 3, 1, 0, CClassTrib: "123")));

        Assert.IsType<OkObjectResult>(await p.Criar(1, new CriarProdutoRequest("Cerveja", null, 5, 3, 1, 0, CstIbsCbs: "000", CClassTrib: "000001")));
        var produto = await db.Produtos.IgnoreQueryFilters().SingleAsync();
        Assert.Equal("000", produto.CstIbsCbs);
        Assert.Equal("000001", produto.CClassTrib);

        // Tela antiga (sem os campos): não apaga.
        Assert.IsType<OkObjectResult>(await p.Atualizar(1, produto.Id, new AtualizarProdutoRequest("Cerveja", null, 6, 3, 1, 0)));
        produto = await db.Produtos.IgnoreQueryFilters().AsNoTracking().SingleAsync();
        Assert.Equal("000", produto.CstIbsCbs);
        Assert.Equal("000001", produto.CClassTrib);

        // Texto vazio apaga; tamanho errado é recusado.
        Assert.IsType<BadRequestObjectResult>(await p.Atualizar(1, produto.Id, new AtualizarProdutoRequest("Cerveja", null, 6, 3, 1, 0, CClassTrib: "12")));
        Assert.IsType<OkObjectResult>(await p.Atualizar(1, produto.Id, new AtualizarProdutoRequest("Cerveja", null, 6, 3, 1, 0, CstIbsCbs: "", CClassTrib: "")));
        produto = await db.Produtos.IgnoreQueryFilters().AsNoTracking().SingleAsync();
        Assert.Null(produto.CstIbsCbs);
        Assert.Null(produto.CClassTrib);
    }

    private static ControllerContext Dona() => new()
    {
        HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, "dona") }, "teste")) },
    };

    private static async Task<AppDbContext> Banco()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.Add(new Empresa { Id = 1, Nome = "Loja" });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = 1, Modulo = Modulo.Produtos, Habilitado = true });
        await db.SaveChangesAsync();
        return db;
    }
}
