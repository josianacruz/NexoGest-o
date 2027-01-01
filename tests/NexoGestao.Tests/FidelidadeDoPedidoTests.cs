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

// Fidelidade do pedido pelo site: a cada N pedidos fechados do mesmo celular, o próximo ganha o desconto.
public class FidelidadeDoPedidoTests
{
    private static async Task<(AppDbContext Db, Produto Cerveja)> Loja(bool ligada = true)
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var dep = new Empresa { Id = 1, Nome = "Depósito MG" };
        db.Empresas.Add(dep);
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, dep, "Deposito");
        var cerveja = new Produto { EmpresaId = 1, Nome = "Heineken", Categoria = "Cervejas", Preco = 10, Estoque = 100, Ativo = true };
        db.Produtos.Add(cerveja);
        db.ConfiguracoesPedidoOnline.Add(new ConfiguracaoPedidoOnline { EmpresaId = 1, Ativo = true, AceitaRetirar = true, FidelidadeAtiva = ligada, FidelidadePedidos = 2, FidelidadeDesconto = 5 });
        await db.SaveChangesAsync();
        return (db, cerveja);
    }

    private static PedidoOnlinePublicoController Publico(AppDbContext db) => new(db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };
    private static JsonElement Json(IActionResult r) => JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(r).Value);

    private static async Task<JsonElement> Pedir(AppDbContext db, int produtoId, string celular, int qtd = 1) =>
        Json(await Publico(db).Pedir(1, new PedidoOnlineRequest("Ana", celular, ModoPedido.Retirar, null, null, null, false, new() { new(produtoId, qtd) }, ConfirmouIdade: true)));

    private static async Task FecharTodas(AppDbContext db)
    {
        foreach (var c in await db.Comandas.IgnoreQueryFilters().Where(c => c.Status == StatusComanda.Aberta).ToListAsync())
            c.Status = StatusComanda.Fechada;
        await db.SaveChangesAsync();
    }

    [Fact]
    public void Celular_com_ou_sem_55_e_mascara_e_o_mesmo_cliente()
    {
        Assert.Equal(Fidelidade.Chave("(16) 99123-4567"), Fidelidade.Chave("5516991234567"));
        Assert.Null(Fidelidade.Chave("123"));
    }

    [Fact]
    public async Task Depois_de_juntar_os_pedidos_o_proximo_ganha_o_desconto_uma_vez_so()
    {
        var (db, cerveja) = await Loja();
        Assert.Equal(0, (await Pedir(db, cerveja.Id, "(16) 99123-4567", 2)).GetProperty("descontoFidelidade").GetDecimal());
        await FecharTodas(db);
        Assert.Equal(0, (await Pedir(db, cerveja.Id, "5516991234567", 3)).GetProperty("descontoFidelidade").GetDecimal());
        await FecharTodas(db);

        var ganhou = await Pedir(db, cerveja.Id, "16 99123 4567", 4);
        Assert.Equal(5, ganhou.GetProperty("descontoFidelidade").GetDecimal());
        Assert.Equal(35, ganhou.GetProperty("total").GetDecimal());
        var pagina = Json(await Publico(db).Acompanhar(ganhou.GetProperty("codigo").GetString()!));
        Assert.Equal(35, pagina.GetProperty("total").GetDecimal());

        // Enquanto o pedido com desconto está aberto, outro pedido não ganha de novo.
        Assert.Equal(0, (await Pedir(db, cerveja.Id, "(16) 99123-4567", 5)).GetProperty("descontoFidelidade").GetDecimal());
    }

    [Fact]
    public async Task Outro_celular_e_loja_sem_fidelidade_nao_ganham_desconto()
    {
        var (db, cerveja) = await Loja();
        await Pedir(db, cerveja.Id, "(16) 99123-4567");
        await Pedir(db, cerveja.Id, "(16) 99123-4567", 2);
        await FecharTodas(db);
        Assert.Equal(0, (await Pedir(db, cerveja.Id, "(16) 98888-7777")).GetProperty("descontoFidelidade").GetDecimal());

        var (semFid, c2) = await Loja(ligada: false);
        await Pedir(semFid, c2.Id, "(16) 99123-4567");
        await Pedir(semFid, c2.Id, "(16) 99123-4567", 2);
        await FecharTodas(semFid);
        Assert.Equal(0, (await Pedir(semFid, c2.Id, "(16) 99123-4567", 3)).GetProperty("descontoFidelidade").GetDecimal());
    }

    [Fact]
    public async Task Pagina_do_pedido_mostra_quanto_falta_no_cartao()
    {
        var (db, cerveja) = await Loja();
        var p = await Pedir(db, cerveja.Id, "(16) 99123-4567");
        await FecharTodas(db);
        var j = Json(await Publico(db).Acompanhar(p.GetProperty("codigo").GetString()!));
        Assert.Equal(1, j.GetProperty("fidelidade").GetProperty("noCartao").GetInt32());
        Assert.Equal(1, j.GetProperty("fidelidade").GetProperty("faltam").GetInt32());
    }
}
