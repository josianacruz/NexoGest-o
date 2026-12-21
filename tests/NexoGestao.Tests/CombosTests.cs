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

// Combo: produto com preço fechado (ex.: Saquinho + 2 Jesus + Folha por R$ 25) que, na venda, baixa o estoque
// de cada item de dentro. A baixa pela venda e pela comanda (travas do Postgres) é conferida no roteiro E2E.
public class CombosTests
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

    private record Loja(AppDbContext Db, int Saquinho, int Jesus, int Folha, int OutraLoja);

    private static async Task<Loja> Lojinha()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Lojinha" }, new Empresa { Id = 2, Nome = "Outra" });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { UsuarioId = "dona1", EmpresaId = 1, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "dona2", EmpresaId = 2, Papel = PapelUsuario.Dono });
        var saquinho = new Produto { EmpresaId = 1, Nome = "Saquinho", Preco = 1.5m, Estoque = 90 };
        var jesus = new Produto { EmpresaId = 1, Nome = "Jesus", Preco = 15m, Custo = 4.99m, Estoque = 20 };
        var folha = new Produto { EmpresaId = 1, Nome = "Folha", Preco = 1.8m, Estoque = 10 };
        var deOutra = new Produto { EmpresaId = 2, Nome = "Da outra loja", Preco = 1m, Estoque = 5 };
        db.Produtos.AddRange(saquinho, jesus, folha, deOutra);
        await db.SaveChangesAsync();
        return new Loja(db, saquinho.Id, jesus.Id, folha.Id, deOutra.Id);
    }

    private static ProdutosController Produtos(AppDbContext db, string usuario = "dona1") => new(db) { ControllerContext = Usuario(usuario) };

    private static JsonElement Json(object? valor) => JsonSerializer.SerializeToElement(valor);

    private static CriarProdutoRequest Combo(string nome, decimal preco, params ItemComboRequest[] itens) =>
        new(nome, "Combos", preco, 0m, 50, 0, ItensCombo: itens.ToList());

    private static async Task<int> CriarCombo(Loja l, string nome, decimal preco, params ItemComboRequest[] itens)
    {
        var r = Assert.IsType<OkObjectResult>(await Produtos(l.Db).Criar(1, Combo(nome, preco, itens)));
        return Json(r.Value).GetProperty("Id").GetInt32();
    }

    private static async Task<JsonElement> NaLista(AppDbContext db, int id)
    {
        var lista = Json(Assert.IsType<OkObjectResult>(await Produtos(db).Listar(1)).Value);
        return lista.EnumerateArray().Single(p => p.GetProperty("Id").GetInt32() == id);
    }

    [Fact]
    public void Combo_vira_os_itens_de_dentro_vezes_a_quantidade_e_soma_repetidos()
    {
        var combos = new Dictionary<int, List<(int ProdutoId, int Quantidade)>>
        {
            [100] = new() { (1, 1), (2, 2), (3, 1) }, // saquinho + 2 Jesus + folha
        };
        var baixas = Combos.BaixasDeEstoque(new[] { (100, 2), (2, 1) }, combos);

        Assert.Equal(new[] { (1, 2), (2, 5), (3, 2) }, baixas);
    }

    [Fact]
    public void Disponivel_e_o_item_que_acaba_primeiro()
    {
        Assert.Equal(10, Combos.Disponivel(new[] { (90, 1), (20, 2), (10, 1) }));
        Assert.Equal(0, Combos.Disponivel(new[] { (90, 1), (1, 2) }));
        Assert.Equal(0, Combos.Disponivel(new[] { (-3, 1) }));
        Assert.Equal(0, Combos.Disponivel(Array.Empty<(int, int)>()));
    }

    [Fact]
    public async Task Cadastra_combo_com_preco_fechado_e_estoque_calculado_dos_itens()
    {
        var l = await Lojinha();
        var id = await CriarCombo(l, "Combo 2 Jesus", 25m, new(l.Saquinho, 1), new(l.Jesus, 2), new(l.Folha, 1));

        var combo = await NaLista(l.Db, id);
        Assert.True(combo.GetProperty("EhCombo").GetBoolean());
        Assert.Equal(25m, combo.GetProperty("Preco").GetDecimal());
        // 90 saquinhos, 20 Jesus (2 por combo = 10), 10 folhas: dá pra montar 10.
        Assert.Equal(10, combo.GetProperty("Estoque").GetInt32());
        var itens = combo.GetProperty("ItensCombo").EnumerateArray().ToList();
        Assert.Equal(3, itens.Count);
        Assert.Contains(itens, i => i.GetProperty("Nome").GetString() == "Jesus" && i.GetProperty("Quantidade").GetInt32() == 2);

        // O estoque digitado no formulário não vale para combo: quem tem estoque são os itens.
        Assert.Equal(0, (await l.Db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == id)).Estoque);

        var comum = await NaLista(l.Db, l.Jesus);
        Assert.False(comum.GetProperty("EhCombo").GetBoolean());
        Assert.Equal(JsonValueKind.Null, comum.GetProperty("ItensCombo").ValueKind);
    }

    [Fact]
    public async Task Recusa_combo_vazio_repetido_de_outra_loja_ou_combo_dentro_de_combo()
    {
        var l = await Lojinha();
        Assert.IsType<BadRequestObjectResult>(await Produtos(l.Db).Criar(1, Combo("Sem nada", 10m, new ItemComboRequest(l.Jesus, 0))));
        Assert.IsType<BadRequestObjectResult>(await Produtos(l.Db).Criar(1, Combo("Repetido", 10m, new(l.Jesus, 1), new(l.Jesus, 1))));
        Assert.IsType<BadRequestObjectResult>(await Produtos(l.Db).Criar(1, Combo("Outra loja", 10m, new ItemComboRequest(l.OutraLoja, 1))));

        var combo = await CriarCombo(l, "Combo 1 Jesus", 15m, new(l.Saquinho, 1), new(l.Jesus, 1), new(l.Folha, 1));
        Assert.IsType<BadRequestObjectResult>(await Produtos(l.Db).Criar(1, Combo("Combo de combo", 30m, new ItemComboRequest(combo, 1))));

        // Produto que está dentro de um combo não pode virar combo.
        var virar = new AtualizarProdutoRequest("Jesus", null, 15m, 4.99m, 20, 0, ItensCombo: new() { new(l.Folha, 1) });
        Assert.IsType<BadRequestObjectResult>(await Produtos(l.Db).Atualizar(1, l.Jesus, virar));

        Assert.Equal(1, await l.Db.Produtos.IgnoreQueryFilters().CountAsync(p => p.EhCombo));
    }

    [Fact]
    public async Task Editar_troca_os_itens_manter_nao_mexe_e_lista_vazia_desfaz_o_combo()
    {
        var l = await Lojinha();
        var id = await CriarCombo(l, "Combo", 15m, new(l.Saquinho, 1), new(l.Jesus, 1));

        // Tela antiga (ou a foto do Story) não manda itens: o combo continua igual.
        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Atualizar(1, id, new AtualizarProdutoRequest("Combo", null, 16m, 0m, 7, 0)));
        Assert.Equal(2, await l.Db.ItensCombo.IgnoreQueryFilters().CountAsync(i => i.ComboId == id));
        Assert.Equal(0, (await l.Db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == id)).Estoque);

        var trocar = new AtualizarProdutoRequest("Combo", null, 25m, 0m, 0, 0, ItensCombo: new() { new(l.Saquinho, 1), new(l.Jesus, 2), new(l.Folha, 1) });
        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Atualizar(1, id, trocar));
        var itens = await l.Db.ItensCombo.IgnoreQueryFilters().Where(i => i.ComboId == id).ToListAsync();
        Assert.Equal(3, itens.Count);
        Assert.Equal(2, itens.Single(i => i.ProdutoId == l.Jesus).Quantidade);

        var desfazer = new AtualizarProdutoRequest("Combo", null, 25m, 0m, 4, 0, ItensCombo: new());
        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Atualizar(1, id, desfazer));
        var produto = await l.Db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == id);
        Assert.False(produto.EhCombo);
        Assert.Equal(4, produto.Estoque);
        Assert.Equal(0, await l.Db.ItensCombo.IgnoreQueryFilters().CountAsync(i => i.ComboId == id));
    }

    [Fact]
    public async Task Outra_loja_nao_ve_nem_usa_o_combo()
    {
        var l = await Lojinha();
        var id = await CriarCombo(l, "Combo", 15m, new(l.Saquinho, 1), new(l.Jesus, 1));

        var daOutra = Json(Assert.IsType<OkObjectResult>(await Produtos(l.Db, "dona2").Listar(2)).Value);
        Assert.DoesNotContain(daOutra.EnumerateArray(), p => p.GetProperty("Id").GetInt32() == id);
        Assert.IsType<BadRequestObjectResult>(await Produtos(l.Db, "dona2").Criar(2, Combo("Pega o de lá", 1m, new ItemComboRequest(l.Jesus, 1))));
    }

    [Fact]
    public async Task Estoque_para_vender_do_combo_vem_dos_itens()
    {
        var l = await Lojinha();
        var id = await CriarCombo(l, "Combo", 25m, new(l.Saquinho, 1), new(l.Jesus, 2));
        var combo = await l.Db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == id);

        Assert.Equal(10, await Combos.EstoqueParaVenderAsync(l.Db, combo));
        (await l.Db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == l.Jesus)).Estoque = 1;
        await l.Db.SaveChangesAsync();
        Assert.Equal(0, await Combos.EstoqueParaVenderAsync(l.Db, combo));
    }
}
