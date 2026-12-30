using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.PedidoOnline;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Link do cardápio com o nome da loja (site/deposito-mg), como o "app" próprio de cada loja.
public class LinkDaLojaTests
{
    private static ControllerContext Contexto(string? usuario = null)
    {
        var http = new DefaultHttpContext();
        if (usuario is not null)
            http.User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, usuario) }, "teste"));
        return new ControllerContext { HttpContext = http };
    }

    private static async Task<AppDbContext> Banco()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var a = new Empresa { Id = 1, Nome = "Depósito MG", WhatsApp = "5516999990000" };
        var b = new Empresa { Id = 2, Nome = "Deposito  MG!" };
        db.Empresas.AddRange(a, b);
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona1", EmpresaId = 1, Papel = PapelUsuario.Dono });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona2", EmpresaId = 2, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, a, "Alimentacao");
        await AplicadorDePerfil.AplicarAsync(db, b, "Alimentacao");
        return db;
    }

    private static JsonElement Json(IActionResult r) => JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(r).Value);

    private static ConfigPedidoOnlineRequest Ligar(string? link = null) => new(true, true, true, true, null, null, null, link);

    [Theory]
    [InlineData("Depósito MG & Cia", "deposito-mg-cia")]
    [InlineData("  Açaí  da Jô ", "acai-da-jo")]
    [InlineData("!!!", "")]
    public void Normaliza_o_nome_da_loja(string nome, string esperado) => Assert.Equal(esperado, LinkDaLoja.Normalizar(nome));

    [Fact]
    public void Nome_de_tela_do_sistema_nao_vira_link()
    {
        Assert.NotNull(LinkDaLoja.Problema("login"));
        Assert.NotNull(LinkDaLoja.Problema("comandas"));
        Assert.NotNull(LinkDaLoja.Problema("ab"));
        Assert.Null(LinkDaLoja.Problema("deposito-mg"));
    }

    [Fact]
    public async Task Ligar_gera_link_pelo_nome_e_a_segunda_loja_igual_ganha_numero()
    {
        var db = await Banco();
        var r1 = await new PedidoOnlineController(db) { ControllerContext = Contexto("dona1") }.Salvar(1, Ligar());
        Assert.Equal("deposito-mg", Json(r1).GetProperty("LinkDaLoja").GetString());
        var r2 = await new PedidoOnlineController(db) { ControllerContext = Contexto("dona2") }.Salvar(2, Ligar());
        Assert.Equal("deposito-mg-2", Json(r2).GetProperty("LinkDaLoja").GetString());
    }

    [Fact]
    public async Task Dona_troca_o_link_mas_nao_pega_o_de_outra_loja()
    {
        var db = await Banco();
        await new PedidoOnlineController(db) { ControllerContext = Contexto("dona1") }.Salvar(1, Ligar());
        var dona2 = new PedidoOnlineController(db) { ControllerContext = Contexto("dona2") };
        Assert.IsType<BadRequestObjectResult>(await dona2.Salvar(2, Ligar("Deposito MG")));
        Assert.IsType<BadRequestObjectResult>(await dona2.Salvar(2, Ligar("login")));
        var ok = await dona2.Salvar(2, Ligar("Depósito MG Centro"));
        Assert.Equal("deposito-mg-centro", Json(ok).GetProperty("LinkDaLoja").GetString());
    }

    [Fact]
    public async Task Link_abre_a_loja_certa_e_some_quando_ela_desliga()
    {
        var db = await Banco();
        var dona = new PedidoOnlineController(db) { ControllerContext = Contexto("dona1") };
        await dona.Salvar(1, Ligar());
        var publico = new PedidoOnlinePublicoController(db) { ControllerContext = Contexto() };
        Assert.Equal(1, Json(await publico.LojaPeloLink("deposito-mg")).GetProperty("empresaId").GetInt32());
        Assert.IsType<NotFoundObjectResult>(await publico.LojaPeloLink("nao-existe"));
        await dona.Salvar(1, new ConfigPedidoOnlineRequest(false, true, true, true, null));
        Assert.IsType<NotFoundObjectResult>(await publico.LojaPeloLink("deposito-mg"));
    }

    [Fact]
    public async Task Cardapio_mostra_descricao_e_o_link()
    {
        var db = await Banco();
        db.Produtos.Add(new Produto { EmpresaId = 1, Nome = "Cerveja lata", Categoria = "Cervejas", Preco = 5, Estoque = 10, Ativo = true, Frase = "350 ml, bem gelada" });
        db.Produtos.Add(new Produto { EmpresaId = 1, Nome = "Porção", Categoria = "Petiscos", Preco = 20, Estoque = 10, Ativo = true, AtributosJson = "{\"ingredientes\":\"Calabresa e cebola\"}" });
        await db.SaveChangesAsync();
        await new PedidoOnlineController(db) { ControllerContext = Contexto("dona1") }.Salvar(1, Ligar());
        var json = Json(await new PedidoOnlinePublicoController(db) { ControllerContext = Contexto() }.Cardapio(1));
        Assert.Equal("deposito-mg", json.GetProperty("linkDaLoja").GetString());
        var itens = json.GetProperty("itens").EnumerateArray().ToDictionary(i => i.GetProperty("Nome").GetString()!, i => i.GetProperty("descricao").GetString());
        Assert.Equal("350 ml, bem gelada", itens["Cerveja lata"]);
        Assert.Equal("Calabresa e cebola", itens["Porção"]);
    }
}

public class PedidoDoDepositoTests
{
    [Fact]
    public async Task Deposito_nao_oferece_comer_aqui_nem_aceita_pedido_na_mesa()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var dep = new Empresa { Id = 1, Nome = "Depósito MG", WhatsApp = "5516999990000" };
        db.Empresas.Add(dep);
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, dep, "Deposito");
        var cerveja = new Produto { EmpresaId = 1, Nome = "Cerveja", Categoria = "Cervejas", Preco = 5, Estoque = 10, Ativo = true };
        db.Produtos.Add(cerveja);
        db.ConfiguracoesPedidoOnline.Add(new ConfiguracaoPedidoOnline { EmpresaId = 1, Ativo = true, AceitaNoLocal = true, AceitaRetirar = true, AceitaEntrega = true });
        await db.SaveChangesAsync();

        var http = new ControllerContext { HttpContext = new DefaultHttpContext() };
        var publico = new PedidoOnlinePublicoController(db) { ControllerContext = http };
        var json = JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(await publico.Cardapio(1)).Value);
        Assert.False(json.GetProperty("modos").GetProperty("noLocal").GetBoolean());
        Assert.True(json.GetProperty("deposito").GetBoolean());

        var naMesa = new PedidoOnlineRequest("Ana", "16991234567", ModoPedido.NoLocal, "3", null, null, false, new() { new(cerveja.Id, 1) });
        Assert.IsType<BadRequestObjectResult>(await publico.Pedir(1, naMesa));
    }
}
