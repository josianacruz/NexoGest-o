using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Pix;
using Xunit;

namespace NexoGestao.Tests;

// O Pix da loja: uma chave só, cadastrada pela dona, que vale no caixa, nas comandas, nas contas do salão,
// na agenda, nas cobranças e no pedido pelo site.
public class PixDaLojaTests
{
    private static ControllerContext Contexto(string usuario)
    {
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        var http = new DefaultHttpContext { RequestServices = new ServiceCollection().AddSingleton<IConfiguration>(cfg).BuildServiceProvider() };
        http.User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, usuario) }, "teste"));
        return new ControllerContext { HttpContext = http };
    }

    private static async Task<AppDbContext> Salao()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Salão da Bia", TipoNegocio = TipoNegocio.Beleza }, new Empresa { Id = 2, Nome = "Outra" });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "atendente", EmpresaId = 1, Papel = PapelUsuario.Atendente },
            new MembroEmpresa { UsuarioId = "dona2", EmpresaId = 2, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();
        return db;
    }

    private static PixDaLojaController Como(AppDbContext db, string usuario) => new(db) { ControllerContext = Contexto(usuario) };
    private static JsonElement Json(IActionResult r) => JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(r).Value);
    private static readonly PixDaLojaRequest Celular = new(TipoChavePix.Celular, "(16) 99123-4567", "Bia Souza", "Ribeirão Preto");

    [Fact]
    public async Task Dona_cadastra_a_chave_e_ela_sai_no_formato_do_banco()
    {
        var db = await Salao();
        var json = Json(await Como(db, "dona").Salvar(1, Celular)); // salão também tem Pix (não só lanchonete)
        Assert.True(json.GetProperty("temPix").GetBoolean());
        Assert.Equal("+5516991234567", json.GetProperty("chavePix").GetString());
        Assert.Equal("BIA SOUZA", json.GetProperty("nomeRecebedor").GetString());
        Assert.Equal("RIBEIRAO PRETO", json.GetProperty("cidadeRecebedor").GetString());

        // Trocar a chave atualiza a mesma linha.
        Json(await Como(db, "dona").Salvar(1, Celular with { TipoChavePix = TipoChavePix.Email, ChavePix = "Bia@Salao.com" }));
        var pix = await db.ConfiguracoesPix.SingleAsync();
        Assert.Equal("bia@salao.com", pix.ChavePix);
        Assert.Equal(TipoChavePix.Email, pix.TipoChavePix);
    }

    [Fact]
    public async Task Chave_errada_ou_sem_nome_e_recusada()
    {
        var db = await Salao();
        Assert.IsType<BadRequestObjectResult>(await Como(db, "dona").Salvar(1, Celular with { TipoChavePix = TipoChavePix.Cpf }));
        Assert.IsType<BadRequestObjectResult>(await Como(db, "dona").Salvar(1, Celular with { TipoChavePix = null }));
        Assert.IsType<BadRequestObjectResult>(await Como(db, "dona").Salvar(1, Celular with { NomeRecebedor = " " }));
        Assert.IsType<BadRequestObjectResult>(await Como(db, "dona").Salvar(1, Celular with { CidadeRecebedor = "" }));
        Assert.Equal(0, await db.ConfiguracoesPix.CountAsync());
    }

    [Fact]
    public async Task So_a_dona_muda_mas_a_equipe_le_para_mostrar_o_QR()
    {
        var db = await Salao();
        Assert.IsType<ForbidResult>(await Como(db, "atendente").Salvar(1, Celular));
        Assert.IsType<ForbidResult>(await Como(db, "dona2").Salvar(1, Celular)); // dona de outra loja
        Assert.IsType<ForbidResult>(await Como(db, "dona2").Obter(1));
        Assert.Equal(0, await db.ConfiguracoesPix.CountAsync());

        await Como(db, "dona").Salvar(1, Celular);
        var lido = Json(await Como(db, "atendente").Obter(1));
        Assert.True(lido.GetProperty("temPix").GetBoolean());
        Assert.Equal("BIA SOUZA", lido.GetProperty("nomeRecebedor").GetString());
        Assert.False(Json(await Como(db, "dona2").Obter(2)).GetProperty("temPix").GetBoolean()); // a outra loja não herda
    }

    [Fact]
    public async Task Apagar_a_chave_tira_o_pix_de_todas_as_telas()
    {
        var db = await Salao();
        await Como(db, "dona").Salvar(1, Celular);
        var json = Json(await Como(db, "dona").Salvar(1, Celular with { ChavePix = "  " }));
        Assert.False(json.GetProperty("temPix").GetBoolean());
        Assert.Equal(0, await db.ConfiguracoesPix.CountAsync());
    }

    // O site monta o mesmo Pix na tela da loja (sem ir ao servidor). Este texto é o mesmo do teste do site
    // (testes/pix.test.mjs): se um dos dois mudar, o outro avisa.
    [Fact]
    public void Pix_de_referencia_igual_ao_do_site()
    {
        var pix = new ConfiguracaoPix { TipoChavePix = TipoChavePix.Celular, ChavePix = "+5516991234567", NomeRecebedor = "BIA SOUZA", CidadeRecebedor = "RIBEIRAO PRETO" };
        Assert.Equal(PixDeReferencia, PixDaLoja.Gerar(pix, 85.5m, "VENDA-42"));
    }

    public const string PixDeReferencia = "00020126360014br.gov.bcb.pix0114+5516991234567520400005303986540585.505802BR5909BIA SOUZA6014RIBEIRAO PRETO62110507VENDA42630417E5";
}
