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

// Depósito: gelada ou natural por bebida, kits com o que vem dentro e a previsão da entrega.
public class DeliveryDoDepositoTests
{
    private static async Task<(AppDbContext Db, Produto Cerveja, Produto Gelo, Produto Kit)> Deposito()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var dep = new Empresa { Id = 1, Nome = "Depósito MG", WhatsApp = "5516999990000" };
        db.Empresas.Add(dep);
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, dep, "Deposito");
        var cerveja = new Produto { EmpresaId = 1, Nome = "Heineken 600ml", Categoria = "Cervejas", Preco = 12, Estoque = 30, Ativo = true };
        var gelo = new Produto { EmpresaId = 1, Nome = "Gelo 5kg", Categoria = "Gelo", Preco = 10, Estoque = 10, Ativo = true };
        var whisky = new Produto { EmpresaId = 1, Nome = "Whisky", Categoria = "Destilados", Preco = 90, Estoque = 5, Ativo = true };
        db.Produtos.AddRange(cerveja, gelo, whisky);
        await db.SaveChangesAsync();
        var kit = new Produto { EmpresaId = 1, Nome = "Kit whisky", Preco = 120, Ativo = true, EhCombo = true };
        kit.ItensCombo.Add(new ItemCombo { EmpresaId = 1, ProdutoId = whisky.Id, Quantidade = 1 });
        kit.ItensCombo.Add(new ItemCombo { EmpresaId = 1, ProdutoId = gelo.Id, Quantidade = 1 });
        db.Produtos.Add(kit);
        db.ConfiguracoesPedidoOnline.Add(new ConfiguracaoPedidoOnline { EmpresaId = 1, Ativo = true, AceitaRetirar = true, AceitaEntrega = true, TempoEntregaMin = 30, TempoEntregaMax = 45 });
        await db.SaveChangesAsync();
        return (db, cerveja, gelo, kit);
    }

    private static PedidoOnlinePublicoController Publico(AppDbContext db) => new(db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };
    private static JsonElement Json(IActionResult r) => JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(r).Value);

    [Theory]
    [InlineData("Heineken 600ml", "Cervejas", true)]
    [InlineData("Coca-Cola 2L", "Refrigerantes", true)]
    [InlineData("Água sem gás", null, true)]
    [InlineData("Gelo 5kg", "Gelo", false)]
    [InlineData("Whisky Red Label", "Destilados", false)]
    [InlineData("Suco de caju", null, true)]
    [InlineData("Juice de laranja", null, false)]
    public void Sistema_liga_gelada_nas_bebidas_que_costumam_ir_geladas(string nome, string? categoria, bool esperado)
    {
        Assert.Equal(esperado, BebidaGelada.Sugere(nome, categoria));
    }

    [Fact]
    public void Escolha_da_dona_manda_mais_que_o_nome()
    {
        Assert.False(BebidaGelada.Escolhe(true, "{\"gelada\":false}", "Heineken", "Cervejas"));
        Assert.True(BebidaGelada.Escolhe(false, "{\"gelada\":true}", "Chá", null));
        Assert.False(BebidaGelada.Escolhe(false, null, "Heineken", "Cervejas")); // lanchonete: só se a dona ligar
        Assert.Equal("Heineken (natural)", BebidaGelada.NomeComEscolha("Heineken", false));
    }

    [Fact]
    public async Task Cardapio_mostra_kits_primeiro_com_o_que_vem_dentro_e_o_tempo_da_entrega()
    {
        var (db, _, _, _) = await Deposito();
        var json = Json(await Publico(db).Cardapio(1));
        var itens = json.GetProperty("itens").EnumerateArray().ToList();
        Assert.Equal("Kit whisky", itens[0].GetProperty("Nome").GetString());
        Assert.Equal("Kits", itens[0].GetProperty("Categoria").GetString());
        Assert.True(itens[0].GetProperty("kit").GetBoolean());
        Assert.Equal("1x Whisky + 1x Gelo 5kg", itens[0].GetProperty("descricao").GetString());
        var cerveja = itens.First(i => i.GetProperty("Nome").GetString() == "Heineken 600ml");
        Assert.True(cerveja.GetProperty("escolheGelada").GetBoolean());
        Assert.False(itens.First(i => i.GetProperty("Nome").GetString() == "Gelo 5kg").GetProperty("escolheGelada").GetBoolean());
        Assert.Equal(30, json.GetProperty("tempoEntrega").GetProperty("min").GetInt32());
        Assert.Equal(45, json.GetProperty("tempoEntrega").GetProperty("max").GetInt32());
    }

    [Fact]
    public async Task Gelada_e_natural_da_mesma_cerveja_viram_duas_linhas_e_o_gelo_fica_sem_escolha()
    {
        var (db, cerveja, gelo, _) = await Deposito();
        var pedido = new PedidoOnlineRequest("Ana", "16991234567", ModoPedido.Retirar, null, null, null, false,
            new() { new(cerveja.Id, 4, true), new(cerveja.Id, 2, false), new(gelo.Id, 1, true) }, ConfirmouIdade: true);
        var r = Json(await Publico(db).Pedir(1, pedido));
        Assert.Equal(12 * 6 + 10, r.GetProperty("total").GetDecimal());
        var itens = await db.ItensComanda.IgnoreQueryFilters().OrderBy(i => i.Id).ToListAsync();
        Assert.Equal(3, itens.Count);
        Assert.Contains(itens, i => i.ProdutoId == cerveja.Id && i.Quantidade == 4 && i.Gelada == true);
        Assert.Contains(itens, i => i.ProdutoId == cerveja.Id && i.Quantidade == 2 && i.Gelada == false);
        Assert.Contains(itens, i => i.ProdutoId == gelo.Id && i.Gelada == null);

        var codigo = r.GetProperty("codigo").GetString()!;
        var acompanhar = Json(await Publico(db).Acompanhar(codigo));
        var nomes = acompanhar.GetProperty("itens").EnumerateArray().Select(i => i.GetProperty("Nome").GetString()).ToList();
        Assert.Contains("Heineken 600ml (gelada)", nomes);
        Assert.Contains("Heineken 600ml (natural)", nomes);
        Assert.Contains("Gelo 5kg", nomes);
    }

    [Fact]
    public async Task Cerveja_sem_escolha_vai_gelada_e_estoque_conta_as_duas_juntas()
    {
        var (db, cerveja, _, _) = await Deposito();
        cerveja.Estoque = 5;
        await db.SaveChangesAsync();
        var muito = new PedidoOnlineRequest("Ana", "16991234567", ModoPedido.Retirar, null, null, null, false,
            new() { new(cerveja.Id, 4, true), new(cerveja.Id, 2, false) }, ConfirmouIdade: true);
        Assert.IsType<BadRequestObjectResult>(await Publico(db).Pedir(1, muito));

        var semEscolha = new PedidoOnlineRequest("Bia", "16991234568", ModoPedido.Retirar, null, null, null, false,
            new() { new(cerveja.Id, 2) }, ConfirmouIdade: true);
        Json(await Publico(db).Pedir(1, semEscolha));
        Assert.True((await db.ItensComanda.IgnoreQueryFilters().SingleAsync()).Gelada);
    }

    [Fact]
    public async Task Entrega_mostra_a_hora_do_pedido_e_o_tempo_para_a_previsao()
    {
        var (db, cerveja, _, _) = await Deposito();
        var pedido = new PedidoOnlineRequest("Ana", "16991234567", ModoPedido.Entrega, null, "Rua A, 10 - Centro", null, false,
            new() { new(cerveja.Id, 2) }, Bairro: "Centro", ConfirmouIdade: true);
        var codigo = Json(await Publico(db).Pedir(1, pedido)).GetProperty("codigo").GetString()!;
        var j = Json(await Publico(db).Acompanhar(codigo));
        Assert.Equal(45, j.GetProperty("tempoEntrega").GetProperty("max").GetInt32());
        Assert.NotEqual(JsonValueKind.Null, j.GetProperty("pedidoEm").ValueKind);
    }
}
