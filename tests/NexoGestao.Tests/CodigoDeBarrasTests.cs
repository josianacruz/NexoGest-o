using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using Xunit;

namespace NexoGestao.Tests;

// Código de barras do produto: lido pela câmera, por leitor USB ou digitado, na venda, na comanda e no cadastro.
public class CodigoDeBarrasTests
{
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

    private static async Task<AppDbContext> DuasLojas()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Mercadinho" }, new Empresa { Id = 2, Nome = "Adega" });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { UsuarioId = "dona1", EmpresaId = 1, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "dona2", EmpresaId = 2, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();
        return db;
    }

    private static ProdutosController Produtos(AppDbContext db, string usuario = "dona1") => new(db) { ControllerContext = Usuario(usuario) };

    private static JsonElement Json(object? valor) => JsonSerializer.SerializeToElement(valor);

    private static CriarProdutoRequest Novo(string nome, string? codigo) => new(nome, null, 10m, 5m, 3, 0, CodigoBarras: codigo);

    [Fact]
    public void Normaliza_espacos_e_enter_do_leitor_e_mantem_zero_a_esquerda()
    {
        Assert.Equal("07894900011517", CodigoDeBarras.Normalizar(" 0789 4900011517\r\n"));
        Assert.Equal("LOJA-01", CodigoDeBarras.Normalizar("loja-01"));
        Assert.Null(CodigoDeBarras.Normalizar("   "));
        Assert.Null(CodigoDeBarras.Validar("7894900011517"));
        Assert.NotNull(CodigoDeBarras.Validar("789<script>"));
        Assert.NotNull(CodigoDeBarras.Validar(new string('1', 33)));
    }

    [Fact]
    public async Task Cadastra_com_codigo_e_acha_pelo_codigo()
    {
        var db = await DuasLojas();
        var criado = Json(Assert.IsType<OkObjectResult>(await Produtos(db).Criar(1, Novo("Coca-Cola 2 L", " 7894900011517 "))).Value);
        Assert.Equal("7894900011517", criado.GetProperty("CodigoBarras").GetString());

        var achado = Json(Assert.IsType<OkObjectResult>(await Produtos(db).BuscarPorCodigo(1, "7894900011517")).Value);
        Assert.Equal("Coca-Cola 2 L", achado.GetProperty("Nome").GetString());
        Assert.Equal(10m, achado.GetProperty("Preco").GetDecimal());

        var lista = Json(Assert.IsType<OkObjectResult>(await Produtos(db).Listar(1)).Value);
        Assert.Equal("7894900011517", lista[0].GetProperty("CodigoBarras").GetString());
    }

    [Fact]
    public async Task Codigo_que_nao_existe_devolve_404_com_o_codigo_para_cadastrar()
    {
        var db = await DuasLojas();
        var r = Assert.IsType<NotFoundObjectResult>(await Produtos(db).BuscarPorCodigo(1, "7891000100103"));
        Assert.Equal("7891000100103", Json(r.Value).GetProperty("codigoBarras").GetString());
        Assert.IsType<BadRequestObjectResult>(await Produtos(db).BuscarPorCodigo(1, "abc def!"));
    }

    [Fact]
    public async Task Mesmo_codigo_nao_entra_em_dois_produtos_da_mesma_loja()
    {
        var db = await DuasLojas();
        Assert.IsType<OkObjectResult>(await Produtos(db).Criar(1, Novo("Coca-Cola 2 L", "7894900011517")));
        var conflito = Assert.IsType<ConflictObjectResult>(await Produtos(db).Criar(1, Novo("Outro", "7894900011517")));
        Assert.Contains("Coca-Cola 2 L", Json(conflito.Value).GetProperty("mensagem").GetString());

        var agua = Json(Assert.IsType<OkObjectResult>(await Produtos(db).Criar(1, Novo("Água", null))).Value).GetProperty("Id").GetInt32();
        Assert.IsType<ConflictObjectResult>(await Produtos(db).Atualizar(1, agua,
            new AtualizarProdutoRequest("Água", null, 3m, 1m, 5, 0, CodigoBarras: "7894900011517")));
    }

    [Fact]
    public async Task Lojas_diferentes_podem_ter_o_mesmo_codigo_e_uma_nao_ve_a_outra()
    {
        var db = await DuasLojas();
        Assert.IsType<OkObjectResult>(await Produtos(db).Criar(1, Novo("Coca da loja 1", "7894900011517")));
        Assert.IsType<OkObjectResult>(await Produtos(db, "dona2").Criar(2, Novo("Coca da adega", "7894900011517")));

        var daAdega = Json(Assert.IsType<OkObjectResult>(await Produtos(db, "dona2").BuscarPorCodigo(2, "7894900011517")).Value);
        Assert.Equal("Coca da adega", daAdega.GetProperty("Nome").GetString());

        // Dona da adega tentando ler pelo endereço da loja 1: barrada.
        Assert.IsType<ForbidResult>(await Produtos(db, "dona2").BuscarPorCodigo(1, "7894900011517"));
    }

    [Fact]
    public async Task Tela_antiga_que_nao_manda_o_codigo_nao_apaga_e_texto_vazio_apaga()
    {
        var db = await DuasLojas();
        var id = Json(Assert.IsType<OkObjectResult>(await Produtos(db).Criar(1, Novo("Coca", "7894900011517"))).Value).GetProperty("Id").GetInt32();

        // Ex.: foto do Story e cardápio salvam o produto sem o campo.
        Assert.IsType<OkObjectResult>(await Produtos(db).Atualizar(1, id, new AtualizarProdutoRequest("Coca", null, 11m, 5m, 3, 0)));
        Assert.Equal("7894900011517", (await db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == id)).CodigoBarras);

        Assert.IsType<OkObjectResult>(await Produtos(db).Atualizar(1, id, new AtualizarProdutoRequest("Coca", null, 11m, 5m, 3, 0, CodigoBarras: "")));
        Assert.Null((await db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == id)).CodigoBarras);

        // Trocar pelo próprio código de novo não dá conflito consigo mesmo.
        Assert.IsType<OkObjectResult>(await Produtos(db).Atualizar(1, id, new AtualizarProdutoRequest("Coca", null, 11m, 5m, 3, 0, CodigoBarras: "LOJA-01")));
        Assert.IsType<OkObjectResult>(await Produtos(db).Atualizar(1, id, new AtualizarProdutoRequest("Coca", null, 11m, 5m, 3, 0, CodigoBarras: "loja-01")));
    }

    [Fact]
    public async Task Codigo_invalido_e_recusado_no_cadastro()
    {
        var db = await DuasLojas();
        Assert.IsType<BadRequestObjectResult>(await Produtos(db).Criar(1, Novo("X", "789 <b>")));
        Assert.IsType<BadRequestObjectResult>(await Produtos(db).Criar(1, Novo("X", new string('9', 40))));
    }
}
