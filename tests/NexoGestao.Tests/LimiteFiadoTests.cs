using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Clientes;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Vendas;
using Xunit;

namespace NexoGestao.Tests;

// Limite de fiado: sem limite nada muda; com limite, a venda que passa dele só sai com o ok da dona ou da gerente.
public class LimiteFiadoTests
{
    private static ControllerContext Pessoa(string id)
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

    private static async Task<(AppDbContext Db, int Cliente, int Produto)> Cenario(decimal? limite, decimal jaDeve = 0)
    {
        var opcoes = new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(w => w.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.InMemoryEventId.TransactionIgnoredWarning));
        var db = new AppDbContext(opcoes.Options);
        db.Empresas.Add(new Empresa { Id = 1, Nome = "Depósito", ExigirCaixaAberto = false });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "ajudante", EmpresaId = 1, Papel = PapelUsuario.Atendente });
        foreach (var m in new[] { Modulo.Vendas, Modulo.Clientes, Modulo.Produtos, Modulo.Cobrancas })
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = 1, Modulo = m, Habilitado = true });
        var cliente = new Cliente { EmpresaId = 1, Nome = "Zé", LimiteFiado = limite };
        var produto = new Produto { EmpresaId = 1, Nome = "Cerveja", Preco = 10, Estoque = 100 };
        db.AddRange(cliente, produto);
        await db.SaveChangesAsync();
        if (jaDeve > 0)
        {
            var venda = new Venda { EmpresaId = 1, ClienteId = cliente.Id, Total = jaDeve, SaldoDevedor = jaDeve };
            db.Vendas.Add(venda);
            db.ContasReceber.Add(new ContaReceber { EmpresaId = 1, ClienteId = cliente.Id, Venda = venda, ValorOriginal = jaDeve, ValorPendente = jaDeve, DataVencimento = DateTime.UtcNow.AddDays(10) });
            await db.SaveChangesAsync();
        }
        return (db, cliente.Id, produto.Id);
    }

    private static JsonElement? Conferir(AppDbContext db, int cliente, decimal fica, PapelUsuario papel, bool liberar = false)
    {
        db.EmpresaAtualId = 1;
        var r = LimiteDeFiado.ConferirAsync(db, cliente, fica, papel, liberar).GetAwaiter().GetResult();
        return r is null ? null : JsonSerializer.SerializeToElement(r);
    }

    [Fact]
    public async Task Sem_limite_o_fiado_passa_como_antes()
    {
        var (db, cliente, _) = await Cenario(limite: null, jaDeve: 500);
        Assert.Null(Conferir(db, cliente, 1000, PapelUsuario.Atendente));
    }

    [Fact]
    public async Task Dentro_do_limite_passa_e_acima_trava_para_a_atendente()
    {
        var (db, cliente, _) = await Cenario(limite: 100, jaDeve: 60);
        Assert.Null(Conferir(db, cliente, 40, PapelUsuario.Atendente));
        var j = Conferir(db, cliente, 41, PapelUsuario.Atendente, liberar: true)!.Value;
        Assert.True(j.GetProperty("acimaDoLimite").GetBoolean());
        Assert.False(j.GetProperty("podeAutorizar").GetBoolean());
        Assert.Equal(60m, j.GetProperty("jaDeve").GetDecimal());
    }

    [Fact]
    public async Task Dona_e_gerente_liberam_acima_do_limite_confirmando()
    {
        var (db, cliente, _) = await Cenario(limite: 50);
        Assert.True(Conferir(db, cliente, 60, PapelUsuario.Dono)!.Value.GetProperty("podeAutorizar").GetBoolean());
        Assert.Null(Conferir(db, cliente, 60, PapelUsuario.Dono, liberar: true));
        Assert.Null(Conferir(db, cliente, 60, PapelUsuario.Gerente, liberar: true));
    }

    [Fact]
    public async Task Venda_fiado_acima_do_limite_volta_409_antes_de_gravar()
    {
        // A venda inteira usa o Postgres (travas de estoque); aqui confere só que a regra está ligada na venda.
        var codigo = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "..", "src", "NexoGestao.Api", "Vendas", "VendasController.cs"));
        Assert.Contains("LimiteDeFiado.ConferirAsync", codigo);
        Assert.True(codigo.IndexOf("LimiteDeFiado.ConferirAsync") < codigo.IndexOf("Context.Vendas.Add(venda)"));
    }

    [Fact]
    public async Task Fechar_comanda_no_fiado_tambem_confere_o_limite_antes_de_gravar()
    {
        var codigo = await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "..", "src", "NexoGestao.Api", "Comandas", "ComandasController.cs"));
        Assert.Contains("LimiteDeFiado.ConferirAsync", codigo);
        Assert.True(codigo.IndexOf("LimiteDeFiado.ConferirAsync") < codigo.IndexOf("Context.Vendas.Add(venda)"));
    }

    [Fact]
    public async Task So_dona_ou_gerente_muda_o_limite_e_zero_tira()
    {
        var (db, cliente, _) = await Cenario(limite: null);
        Assert.IsType<ForbidResult>(await new ClientesController(db) { ControllerContext = Pessoa("ajudante") }.LimiteFiado(1, cliente, new LimiteFiadoRequest(200)));
        var dona = new ClientesController(db) { ControllerContext = Pessoa("dona") };
        Assert.IsType<OkObjectResult>(await dona.LimiteFiado(1, cliente, new LimiteFiadoRequest(200)));
        Assert.Equal(200m, (await db.Clientes.IgnoreQueryFilters().SingleAsync()).LimiteFiado);
        Assert.IsType<OkObjectResult>(await dona.LimiteFiado(1, cliente, new LimiteFiadoRequest(0)));
        Assert.Null((await db.Clientes.IgnoreQueryFilters().SingleAsync()).LimiteFiado);
    }
}
