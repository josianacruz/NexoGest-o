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

    private static async Task<(AppDbContext Db, Produto Whisky, Produto Copo, Produto Copao)> ComProdutos()
    {
        var db = await Cenario(ligado: true);
        db.EmpresaAtualId = 1;
        var whisky = await db.Produtos.SingleAsync(p => p.Nome == "Whisky");
        var copo = await db.Produtos.SingleAsync(p => p.Nome == "Copo");
        var copao = await db.Produtos.SingleAsync(p => p.Nome == "Copão");
        return (db, whisky, copo, copao);
    }

    [Fact]
    public async Task Entrada_soma_no_estoque_e_grava_fornecedor_nota_e_quem_recebeu()
    {
        var (db, whisky, _, _) = await ComProdutos();
        var r = await Deposito(db, "ajudante").Entrada(1, new EntradaDepositoRequest(whisky.Id, 3, "Distribuidora Sol", "NF 123", null, "chave-entrada-1"));
        Assert.IsType<OkObjectResult>(r);
        Assert.Equal(5, whisky.Estoque);
        var mov = await db.MovimentacoesEstoque.SingleAsync();
        Assert.Equal(TiposMovimentacao.Compra, mov.Tipo);
        Assert.Equal(3000, mov.Quantidade);
        Assert.Equal(5350, mov.SaldoDepois);
        Assert.Equal("Distribuidora Sol", mov.Fornecedor);
        Assert.Equal("NF 123", mov.NotaFiscal);
        Assert.Equal("ajudante", mov.UsuarioId);

        // O mesmo envio de novo (toque duplo) não soma outra vez.
        Assert.IsType<OkObjectResult>(await Deposito(db, "ajudante").Entrada(1, new EntradaDepositoRequest(whisky.Id, 3, "Distribuidora Sol", null, null, "chave-entrada-1")));
        Assert.Equal(5, whisky.Estoque);
        Assert.Equal(1, await db.MovimentacoesEstoque.CountAsync());
    }

    [Fact]
    public async Task Saida_tira_com_motivo_e_em_ml_tira_da_garrafa_aberta()
    {
        var (db, whisky, copo, _) = await ComProdutos();
        Assert.IsType<OkObjectResult>(await Deposito(db, "ajudante").Saida(1, new SaidaDepositoRequest(whisky.Id, 0, "avaria", "lixo", "garrafa quebrou", Fracao: 300)));
        Assert.Equal(2050, whisky.Estoque * (decimal)whisky.ConteudoMl + whisky.EstoqueMl);
        Assert.IsType<OkObjectResult>(await Deposito(db, "ajudante").Saida(1, new SaidaDepositoRequest(copo.Id, 10, "consumo")));
        Assert.Equal(90, copo.Estoque);
        var saidas = await db.MovimentacoesEstoque.Where(m => m.Tipo == TiposMovimentacao.Saida).ToListAsync();
        Assert.Equal(2, saidas.Count);
        Assert.Contains(saidas, m => m.MotivoTipo == "avaria" && m.Quantidade == -300 && m.Destino == "lixo");
    }

    [Fact]
    public async Task Saida_sem_motivo_ou_que_deixa_negativo_e_recusada_e_so_a_dona_confirma()
    {
        var (db, _, copo, copao) = await ComProdutos();
        Assert.IsType<BadRequestObjectResult>(await Deposito(db, "ajudante").Saida(1, new SaidaDepositoRequest(copo.Id, 1, null)));
        Assert.IsType<BadRequestObjectResult>(await Deposito(db, "ajudante").Saida(1, new SaidaDepositoRequest(copo.Id, 1, "outro")));
        Assert.IsType<BadRequestObjectResult>(await Deposito(db, "ajudante").Saida(1, new SaidaDepositoRequest(copao.Id, 1, "perda")));

        Assert.IsType<ConflictObjectResult>(await Deposito(db, "ajudante").Saida(1, new SaidaDepositoRequest(copo.Id, 101, "perda", AutorizarSemEstoque: true)));
        Assert.Equal(100, copo.Estoque);
        Assert.IsType<ConflictObjectResult>(await Deposito(db, "dona").Saida(1, new SaidaDepositoRequest(copo.Id, 101, "perda")));
        Assert.IsType<OkObjectResult>(await Deposito(db, "dona").Saida(1, new SaidaDepositoRequest(copo.Id, 101, "perda", AutorizarSemEstoque: true)));
        Assert.Equal(-1, copo.Estoque);
        Assert.IsType<ForbidResult>(await Deposito(db, "caixa").Entrada(1, new EntradaDepositoRequest(copo.Id, 1)));
    }
}
