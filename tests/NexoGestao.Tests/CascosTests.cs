using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Cascos;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using Xunit;

namespace NexoGestao.Tests;

// Cascos e vasilhames: quem levou, quantos, a garantia e o que falta devolver. Dentro do Depósito, só da própria loja.
public class CascosTests
{
    private static ControllerContext Usuario(string id)
    {
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        return new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, id), new Claim(ClaimTypes.Email, id + "@x.com") }, "teste")),
                RequestServices = new ServiceCollection().AddSingleton<IConfiguration>(cfg).BuildServiceProvider(),
            },
        };
    }

    private static async Task<AppDbContext> Cenario(bool ligado = true, bool caixaAberto = false)
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Depósito" }, new Empresa { Id = 2, Nome = "Outra" });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "ajudante", EmpresaId = 1, Papel = PapelUsuario.Atendente },
            new MembroEmpresa { UsuarioId = "caixa", EmpresaId = 1, Papel = PapelUsuario.Caixa },
            new MembroEmpresa { UsuarioId = "outra", EmpresaId = 2, Papel = PapelUsuario.Dono });
        foreach (var e in new[] { 1, 2 })
        {
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = e, Modulo = Modulo.Vendas, Habilitado = true });
            if (ligado)
                db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = e, Modulo = Modulo.Deposito, Habilitado = true });
        }
        db.Clientes.AddRange(new Cliente { Id = 10, EmpresaId = 1, Nome = "João" }, new Cliente { Id = 20, EmpresaId = 2, Nome = "Da outra" });
        db.TiposCasco.AddRange(
            new TipoCasco { Id = 1, EmpresaId = 1, Nome = "Casco 600 ml", ValorGarantia = 2.5m },
            new TipoCasco { Id = 2, EmpresaId = 2, Nome = "Casco da outra", ValorGarantia = 1 });
        if (caixaAberto)
            db.Caixas.Add(new Caixa { Id = 5, EmpresaId = 1, ValorAbertura = 50 });
        await db.SaveChangesAsync();
        return db;
    }

    private static CascosController Cascos(AppDbContext db, string usuario) => new(db) { ControllerContext = Usuario(usuario) };
    private static JsonElement Json(IActionResult r) => JsonSerializer.SerializeToElement(Assert.IsAssignableFrom<ObjectResult>(r).Value);

    [Fact]
    public async Task Sem_o_deposito_ligado_nao_abre_e_caixa_nao_entra()
    {
        var desligado = await Cenario(ligado: false);
        Assert.IsType<ForbidResult>(await Cascos(desligado, "dona").Pendentes(1));
        var db = await Cenario();
        Assert.IsType<ForbidResult>(await Cascos(db, "caixa").Pendentes(1));
        Assert.IsType<ForbidResult>(await Cascos(db, "outra").Pendentes(1));
    }

    [Fact]
    public async Task So_dona_ou_gerente_cadastra_tipo_de_casco()
    {
        var db = await Cenario();
        Assert.IsType<ForbidResult>(await Cascos(db, "ajudante").CriarTipo(1, new TipoCascoRequest("Garrafão 20 L", 15)));
        Assert.IsType<OkObjectResult>(await Cascos(db, "dona").CriarTipo(1, new TipoCascoRequest("Garrafão 20 L", 15)));
        Assert.IsType<BadRequestObjectResult>(await Cascos(db, "dona").CriarTipo(1, new TipoCascoRequest("garrafão 20 l", 15)));
        var tipos = Json(await Cascos(db, "ajudante").Tipos(1)).GetProperty("tipos").EnumerateArray().Select(t => t.GetProperty("Nome").GetString()).ToList();
        Assert.Equal(new[] { "Casco 600 ml", "Garrafão 20 L" }, tipos);
    }

    [Fact]
    public async Task Levou_e_devolveu_mostra_o_que_falta_e_nao_deixa_devolver_a_mais()
    {
        var db = await Cenario();
        var c = Cascos(db, "ajudante");
        Assert.IsType<OkObjectResult>(await c.Levou(1, new LevouCascoRequest(10, 1, 6, PrazoDias: 3)));
        Assert.IsType<OkObjectResult>(await c.Devolveu(1, new DevolveuCascoRequest(10, 1, 4)));
        Assert.IsType<ConflictObjectResult>(await c.Devolveu(1, new DevolveuCascoRequest(10, 1, 3)));

        var p = Json(await c.Pendentes(1));
        var linha = Assert.Single(p.GetProperty("linhas").EnumerateArray());
        Assert.Equal("João", linha.GetProperty("ClienteNome").GetString());
        Assert.Equal(2, linha.GetProperty("Quantidade").GetInt32());
        Assert.False(linha.GetProperty("Atrasado").GetBoolean());

        Assert.IsType<OkObjectResult>(await c.Devolveu(1, new DevolveuCascoRequest(10, 1, 2)));
        Assert.Empty(Json(await c.Pendentes(1)).GetProperty("linhas").EnumerateArray());
    }

    [Fact]
    public async Task Garantia_em_dinheiro_entra_e_sai_da_gaveta_do_caixa()
    {
        var db = await Cenario(caixaAberto: true);
        var c = Cascos(db, "ajudante");
        var r = Json(await c.Levou(1, new LevouCascoRequest(10, 1, 4, CobrouGarantia: true, FormaGarantia: "dinheiro")));
        Assert.Equal(10m, r.GetProperty("Garantia").GetDecimal());
        Assert.True(r.GetProperty("EntrouNoCaixa").GetBoolean());

        var d = Json(await c.Devolveu(1, new DevolveuCascoRequest(10, 1, 2, DevolverGarantia: true, FormaGarantia: "dinheiro")));
        Assert.Equal(5m, d.GetProperty("GarantiaDevolvida").GetDecimal());

        var movs = await db.MovimentosCaixa.IgnoreQueryFilters().OrderBy(m => m.Id).ToListAsync();
        Assert.Equal(new[] { TipoMovimentoCaixa.Suprimento, TipoMovimentoCaixa.Sangria }, movs.Select(m => m.Tipo));
        Assert.Equal(new[] { 10m, 5m }, movs.Select(m => m.Valor));
        Assert.Equal(5m, Json(await c.Pendentes(1)).GetProperty("totalGarantia").GetDecimal());
    }

    [Fact]
    public async Task Garantia_sem_dizer_como_pagou_e_recusada_e_pix_nao_mexe_no_caixa()
    {
        var db = await Cenario(caixaAberto: true);
        var c = Cascos(db, "ajudante");
        Assert.IsType<BadRequestObjectResult>(await c.Levou(1, new LevouCascoRequest(10, 1, 1, CobrouGarantia: true)));
        Assert.IsType<OkObjectResult>(await c.Levou(1, new LevouCascoRequest(10, 1, 1, CobrouGarantia: true, FormaGarantia: "pix")));
        Assert.Empty(await db.MovimentosCaixa.IgnoreQueryFilters().ToListAsync());
    }

    [Fact]
    public async Task Cliente_novo_no_balcao_e_mesmo_envio_nao_lanca_duas_vezes()
    {
        var db = await Cenario();
        var c = Cascos(db, "ajudante");
        var pedido = new LevouCascoRequest(0, 1, 2, Chave: "chave-12345678", NomeClienteNovo: "Maria Souza");
        Assert.IsType<OkObjectResult>(await c.Levou(1, pedido));
        var repetido = Json(await c.Levou(1, pedido));
        Assert.True(repetido.GetProperty("repetido").GetBoolean());
        Assert.Equal(1, await db.MovimentosCasco.IgnoreQueryFilters().CountAsync());
        Assert.Equal(1, await db.Clientes.IgnoreQueryFilters().CountAsync(x => x.Nome == "Maria Souza" && x.EmpresaId == 1));
    }

    [Fact]
    public async Task Nao_lanca_com_cliente_ou_casco_de_outra_loja()
    {
        var db = await Cenario();
        var c = Cascos(db, "ajudante");
        Assert.IsType<NotFoundObjectResult>(await c.Levou(1, new LevouCascoRequest(20, 1, 1)));
        Assert.IsType<NotFoundObjectResult>(await c.Levou(1, new LevouCascoRequest(10, 2, 1)));
        Assert.Empty(await db.MovimentosCasco.IgnoreQueryFilters().ToListAsync());
    }
}
