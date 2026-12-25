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
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Módulo Depósito, etapa 1: só abre ligado de propósito, mostra o estoque atual (sem combos) e só da própria loja.
// A trava do PDV (vender sem estoque só com o ok da dona) usa as travas do Postgres e é conferida em tools/qa/deposito-modulo.mjs.
public class DepositoModuloTests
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

    private static async Task<AppDbContext> Cenario(bool ligado)
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Depósito" }, new Empresa { Id = 2, Nome = "Outra" });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "ajudante", EmpresaId = 1, Papel = PapelUsuario.Atendente },
            new MembroEmpresa { UsuarioId = "caixa", EmpresaId = 1, Papel = PapelUsuario.Caixa });
        foreach (var m in new[] { Modulo.Produtos, Modulo.Vendas })
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = 1, Modulo = m, Habilitado = true });
        if (ligado)
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = 1, Modulo = Modulo.Deposito, Habilitado = true });
        db.Produtos.AddRange(
            new Produto { EmpresaId = 1, Nome = "Whisky", Preco = 80, Estoque = 2, EstoqueMl = 350, ConteudoMl = 1000, UnidadeMedida = "ml", EstoqueMinimo = 3 },
            new Produto { EmpresaId = 1, Nome = "Copo", Preco = 1, Estoque = 100 },
            new Produto { EmpresaId = 1, Nome = "Copão", Preco = 18, EhCombo = true },
            new Produto { EmpresaId = 1, Nome = "Apagado", Preco = 1, Estoque = 5, Excluido = true },
            new Produto { EmpresaId = 2, Nome = "Da outra", Preco = 1, Estoque = 5 });
        await db.SaveChangesAsync();
        return db;
    }

    private static DepositoController Deposito(AppDbContext db, string usuario) => new(db) { ControllerContext = Usuario(usuario) };

    [Fact]
    public async Task Sem_ligar_o_deposito_nao_abre_nem_para_a_dona()
    {
        var db = await Cenario(ligado: false);
        Assert.IsType<ForbidResult>(await Deposito(db, "dona").EstoqueAtual(1));
        Assert.False(await DepositoController.LigadoAsync(db, 1));
        Assert.Contains(Modulo.Deposito, ModulosPadrao.SoComLigacaoExplicita);
        Assert.DoesNotContain(Modulo.Deposito, ModulosPadrao.LiberadosSemConfiguracao);
    }

    [Fact]
    public async Task Ligado_mostra_o_estoque_da_loja_sem_combo_nem_excluido()
    {
        var db = await Cenario(ligado: true);
        var r = Assert.IsType<OkObjectResult>(await Deposito(db, "ajudante").EstoqueAtual(1));
        var lista = JsonSerializer.SerializeToElement(r.Value).EnumerateArray().ToList();

        Assert.Equal(new[] { "Copo", "Whisky" }, lista.Select(p => p.GetProperty("Nome").GetString()));
        var whisky = lista.Single(p => p.GetProperty("Nome").GetString() == "Whisky");
        Assert.Equal("ml", whisky.GetProperty("Unidade").GetString());
        Assert.Equal(2350, whisky.GetProperty("Saldo").GetDecimal());
        Assert.True(whisky.GetProperty("EstoqueBaixo").GetBoolean());
    }

    [Fact]
    public async Task Caixa_nao_entra_e_so_dona_e_gerente_autorizam_vender_sem_estoque()
    {
        var db = await Cenario(ligado: true);
        Assert.IsType<ForbidResult>(await Deposito(db, "caixa").EstoqueAtual(1));
        Assert.IsType<ForbidResult>(await Deposito(db, "dona").EstoqueAtual(2));
        Assert.True(DepositoController.PodeAutorizar(PapelUsuario.Dono));
        Assert.True(DepositoController.PodeAutorizar(PapelUsuario.Gerente));
        Assert.False(DepositoController.PodeAutorizar(PapelUsuario.Atendente));
        Assert.False(DepositoController.PodeAutorizar(PapelUsuario.Caixa));
    }
}
