using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Clientes;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;
using NexoGestao.Api.Vendas;
using Xunit;

namespace NexoGestao.Tests;

// Cancelar/excluir venda devolve o estoque (combo devolve os itens de dentro) e tira o dinheiro dos totais;
// excluir cliente só esconde da lista, sem apagar o histórico.
public class CancelarVendaEExcluirClienteTests
{
    private static string Json(object? v) => System.Text.Json.JsonSerializer.Serialize(v, new System.Text.Json.JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });

    private static ControllerContext Usuario(string usuario) => new()
    {
        HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, usuario) }, "teste")) },
    };

    private static VendasController Vendas(AppDbContext db, string usuario = "dona") => new(db) { ControllerContext = Usuario(usuario) };
    private static ClientesController Clientes(AppDbContext db, string usuario = "dona") => new(db) { ControllerContext = Usuario(usuario) };

    private record Cena(AppDbContext Db, Produto Jesus, Produto Saquinho, Produto Combo, Venda Venda, Interesse Interesse);

    private static async Task<Cena> Cenario()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.Add(new Empresa { Id = 1, Nome = "Lojinha" });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "ajudante", EmpresaId = 1, Papel = PapelUsuario.Atendente });
        foreach (var m in new[] { Modulo.Vendas, Modulo.Clientes })
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = 1, Modulo = m, Habilitado = true });
        var jesus = new Produto { EmpresaId = 1, Nome = "Jesus", Preco = 8, Estoque = 10 };
        var saquinho = new Produto { EmpresaId = 1, Nome = "Saquinho", Preco = 3, Estoque = 5 };
        var combo = new Produto { EmpresaId = 1, Nome = "Mini Jesus", Preco = 15, Estoque = 0 };
        db.Produtos.AddRange(jesus, saquinho, combo);
        var cliente = new Cliente { EmpresaId = 1, Nome = "Ana", Telefone = "11999990001" };
        db.Clientes.Add(cliente);
        await db.SaveChangesAsync();
        db.ItensCombo.AddRange(
            new ItemCombo { EmpresaId = 1, ComboId = combo.Id, ProdutoId = jesus.Id, Quantidade = 2 },
            new ItemCombo { EmpresaId = 1, ComboId = combo.Id, ProdutoId = saquinho.Id, Quantidade = 1 });
        // A venda já tinha baixado: 2 combos = 4 Jesus e 2 saquinhos + 1 Jesus avulso.
        var venda = new Venda { EmpresaId = 1, ClienteId = cliente.Id, Total = 38, FormaPagamento = "Pix" };
        venda.Itens.Add(new ItemVenda { ProdutoId = combo.Id, Quantidade = 2, PrecoUnitario = 15 });
        venda.Itens.Add(new ItemVenda { ProdutoId = jesus.Id, Quantidade = 1, PrecoUnitario = 8 });
        db.Vendas.Add(venda);
        db.Pagamentos.Add(new Pagamento { EmpresaId = 1, ClienteId = cliente.Id, Venda = venda, Valor = 38, FormaPagamento = FormaPagamentoRecebido.Pix });
        var interesse = new Interesse { EmpresaId = 1, ProdutoId = combo.Id, ProdutoNome = "Mini Jesus", ProdutoPreco = 15, ClienteId = cliente.Id, Status = StatusInteresse.Convertido, Venda = venda };
        db.Interesses.Add(interesse);
        await db.SaveChangesAsync();
        return new Cena(db, jesus, saquinho, combo, venda, interesse);
    }

    [Fact]
    public async Task Cancelar_devolve_estoque_do_combo_tira_o_pagamento_e_marca_cancelada()
    {
        var c = await Cenario();
        Assert.IsType<OkObjectResult>(await Vendas(c.Db).Cancelar(1, c.Venda.Id));

        var db = c.Db;
        Assert.Equal(15, (await db.Produtos.FindAsync(c.Jesus.Id))!.Estoque);   // 10 + 4 + 1
        Assert.Equal(7, (await db.Produtos.FindAsync(c.Saquinho.Id))!.Estoque); // 5 + 2
        Assert.Equal(0, (await db.Produtos.FindAsync(c.Combo.Id))!.Estoque);    // combo não tem estoque próprio
        Assert.Empty(await db.Pagamentos.ToListAsync());
        var venda = await db.Vendas.FirstAsync(v => v.Id == c.Venda.Id);
        Assert.True(venda.Cancelada);
        Assert.NotNull(venda.CanceladaEm);
        Assert.Contains("\"Cancelada\":true", Json(Assert.IsType<OkObjectResult>(await Vendas(db).Listar(1)).Value));

        // Cancelar de novo não devolve o estoque duas vezes.
        Assert.IsType<BadRequestObjectResult>(await Vendas(db).Cancelar(1, c.Venda.Id));
        Assert.Equal(15, (await db.Produtos.FindAsync(c.Jesus.Id))!.Estoque);
    }

    [Fact]
    public async Task Excluir_apaga_a_venda_e_os_itens_e_solta_o_interesse()
    {
        var c = await Cenario();
        Assert.IsType<OkObjectResult>(await Vendas(c.Db).Excluir(1, c.Venda.Id));

        var db = c.Db;
        Assert.Empty(await db.Vendas.ToListAsync());
        Assert.Empty(await db.ItensVenda.ToListAsync());
        Assert.Empty(await db.Pagamentos.ToListAsync());
        Assert.Null((await db.Interesses.FirstAsync()).VendaId);
        Assert.Equal(15, (await db.Produtos.FindAsync(c.Jesus.Id))!.Estoque);
    }

    [Fact]
    public async Task Venda_ja_cancelada_pode_ser_excluida_sem_devolver_estoque_de_novo()
    {
        var c = await Cenario();
        await Vendas(c.Db).Cancelar(1, c.Venda.Id);
        Assert.IsType<OkObjectResult>(await Vendas(c.Db).Excluir(1, c.Venda.Id));
        Assert.Equal(15, (await c.Db.Produtos.FindAsync(c.Jesus.Id))!.Estoque);
    }

    [Fact]
    public async Task So_a_dona_cancela_e_caixa_fechado_trava()
    {
        var c = await Cenario();
        var negado = Assert.IsType<ObjectResult>(await Vendas(c.Db, "ajudante").Cancelar(1, c.Venda.Id));
        Assert.Equal(403, negado.StatusCode);

        var caixa = new Caixa { EmpresaId = 1, FechadoEm = DateTime.UtcNow };
        c.Db.Caixas.Add(caixa);
        await c.Db.SaveChangesAsync();
        c.Venda.CaixaId = caixa.Id;
        await c.Db.SaveChangesAsync();
        Assert.IsType<BadRequestObjectResult>(await Vendas(c.Db).Excluir(1, c.Venda.Id));
        Assert.Equal(10, (await c.Db.Produtos.FindAsync(c.Jesus.Id))!.Estoque);
    }

    [Fact]
    public async Task Excluir_cliente_esconde_da_lista_e_ela_volta_se_pedir_de_novo_pelo_link()
    {
        var c = await Cenario();
        var ana = c.Interesse.Cliente; // o filtro por empresa só liga depois da primeira chamada
        Assert.IsType<OkObjectResult>(await Clientes(c.Db).Excluir(1, ana.Id));

        Assert.DoesNotContain("Ana", Json(Assert.IsType<OkObjectResult>(await Clientes(c.Db).Listar(1)).Value));
        Assert.Single(await c.Db.Vendas.Where(v => v.ClienteId == ana.Id).ToListAsync()); // histórico continua
        Assert.IsType<NotFoundObjectResult>(await Clientes(c.Db).Excluir(1, ana.Id));

        var deVolta = await BuscaCliente.PorCelularAsync(c.Db, TelefoneUtil.Normalizar("11999990001")!);
        await c.Db.SaveChangesAsync();
        Assert.Equal(ana.Id, deVolta!.Id);
        Assert.Contains("Ana", Json(Assert.IsType<OkObjectResult>(await Clientes(c.Db).Listar(1)).Value));
    }
}
