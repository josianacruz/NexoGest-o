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
using Xunit;

namespace NexoGestao.Tests;

// Inventário mensal do Depósito: folha sem saldo, diferenças com justificativa, aprovação e só então o ajuste.
public class InventarioMensalTests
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

    private static JsonElement Json(object? v) => JsonSerializer.SerializeToElement(v);

    private record Cena(AppDbContext Db, Produto Whisky, Produto Copo, Produto Gelo);

    private static async Task<Cena> Cenario()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Depósito" }, new Empresa { Id = 2, Nome = "Outra" });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "conta", EmpresaId = 1, Papel = PapelUsuario.Atendente },
            new MembroEmpresa { UsuarioId = "dona2", EmpresaId = 2, Papel = PapelUsuario.Dono });
        foreach (var e in new[] { 1, 2 })
            foreach (var m in new[] { Modulo.Produtos, Modulo.Deposito })
                db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = e, Modulo = m, Habilitado = true });
        var whisky = new Produto { EmpresaId = 1, Nome = "Whisky", Preco = 80, Custo = 50, Estoque = 2, EstoqueMl = 500, ConteudoMl = 1000, UnidadeMedida = "ml" };
        var copo = new Produto { EmpresaId = 1, Nome = "Copo", Preco = 1, Custo = 0.5m, Estoque = 100 };
        var gelo = new Produto { EmpresaId = 1, Nome = "Gelo de coco", Preco = 4, Custo = 2, Estoque = 20 };
        db.Produtos.AddRange(whisky, copo, gelo,
            new Produto { EmpresaId = 1, Nome = "Copão", Preco = 18, EhCombo = true },
            new Produto { EmpresaId = 2, Nome = "Da outra", Preco = 1, Estoque = 9 });
        await db.SaveChangesAsync();
        return new Cena(db, whisky, copo, gelo);
    }

    private static InventariosController Inv(AppDbContext db, string u) => new(db) { ControllerContext = Usuario(u) };

    [Fact]
    public async Task Fluxo_completo_conta_sem_ver_saldo_justifica_aprova_e_ajusta_so_a_diferenca()
    {
        var c = await Cenario();
        Assert.Equal(403, Assert.IsType<ObjectResult>(await Inv(c.Db, "conta").Abrir(1, new AbrirInventarioRequest("2026-12"))).StatusCode);
        var aberto = Json(Assert.IsType<OkObjectResult>(await Inv(c.Db, "dona").Abrir(1, new AbrirInventarioRequest("2026-12"))).Value);
        var id = aberto.GetProperty("Id").GetInt32();
        Assert.Equal(3, aberto.GetProperty("Itens").GetInt32()); // sem o copão e sem a outra loja
        Assert.IsType<ConflictObjectResult>(await Inv(c.Db, "dona").Abrir(1, new AbrirInventarioRequest("2026-12")));

        // Folha de contagem: produto, unidade e o campo; nada de saldo nem valor.
        var folha = Json(Assert.IsType<OkObjectResult>(await Inv(c.Db, "conta").Folha(1, id)).Value);
        var texto = folha.GetRawText();
        Assert.DoesNotContain("Saldo", texto);
        Assert.DoesNotContain("Custo", texto);
        var itens = folha.GetProperty("itens").EnumerateArray().ToDictionary(i => i.GetProperty("Produto").GetString()!, i => i.GetProperty("Id").GetInt32());
        // Quem conta também não vê o saldo no Depósito enquanto a contagem está aberta.
        var estoque = Json(Assert.IsType<OkObjectResult>(await new DepositoController(c.Db) { ControllerContext = Usuario("conta") }.EstoqueAtual(1)).Value).GetRawText();
        Assert.DoesNotContain("\"Saldo\"", estoque);
        Assert.Equal(403, Assert.IsType<ObjectResult>(await Inv(c.Db, "conta").Relatorio(1, id)).StatusCode);

        Assert.IsType<OkObjectResult>(await Inv(c.Db, "conta").Contar(1, id, new ContagemRequest(new() { new(itens["Whisky"], 2300), new(itens["Copo"], 100) })));
        Assert.IsType<BadRequestObjectResult>(await Inv(c.Db, "conta").EnviarContagem(1, id)); // falta o gelo
        Assert.IsType<OkObjectResult>(await Inv(c.Db, "conta").Contar(1, id, new ContagemRequest(new() { new(itens["Gelo de coco"], 23) })));
        Assert.IsType<OkObjectResult>(await Inv(c.Db, "conta").EnviarContagem(1, id));
        Assert.IsType<ConflictObjectResult>(await Inv(c.Db, "conta").Contar(1, id, new ContagemRequest(new() { new(itens["Copo"], 1) })));

        var rel = Json(Assert.IsType<OkObjectResult>(await Inv(c.Db, "dona").Relatorio(1, id)).Value);
        Assert.Equal(2, rel.GetProperty("divergencias").GetInt32());
        var whiskyRel = rel.GetProperty("itens").EnumerateArray().Single(i => i.GetProperty("Produto").GetString() == "Whisky");
        Assert.Equal(-200, whiskyRel.GetProperty("Diferenca").GetDecimal());
        Assert.Equal(-10, whiskyRel.GetProperty("Valor").GetDecimal()); // 200 ml a R$ 0,05

        Assert.IsType<BadRequestObjectResult>(await Inv(c.Db, "dona").EnviarParaAprovacao(1, id)); // falta justificar
        Assert.IsType<OkObjectResult>(await Inv(c.Db, "dona").Justificar(1, id, new JustificativasRequest(new() { new(itens["Whisky"], "dose servida a mais"), new(itens["Gelo de coco"], "entrega sem nota") })));
        Assert.IsType<OkObjectResult>(await Inv(c.Db, "dona").EnviarParaAprovacao(1, id));

        // Durante a conferência saiu 1 copo e 1 gelo na venda: o ajuste soma só a diferença, então a venda fica.
        c.Copo.Estoque = 99;
        c.Gelo.Estoque = 19;
        await c.Db.SaveChangesAsync();
        Assert.Equal(403, Assert.IsType<ObjectResult>(await Inv(c.Db, "conta").Aprovar(1, id)).StatusCode);
        Assert.IsType<OkObjectResult>(await Inv(c.Db, "dona").Aprovar(1, id));
        Assert.Equal(2300, c.Whisky.Estoque * (decimal)c.Whisky.ConteudoMl + c.Whisky.EstoqueMl);
        Assert.Equal(99, c.Copo.Estoque);
        Assert.Equal(22, c.Gelo.Estoque);
        var ajustes = await c.Db.MovimentacoesEstoque.Where(m => m.Tipo == TiposMovimentacao.Conferencia).ToListAsync();
        Assert.Equal(2, ajustes.Count);
        Assert.All(ajustes, a => Assert.Equal("dona", a.UsuarioId));
        Assert.Contains(ajustes, a => a.Motivo == "Inventário 2026-12: entrega sem nota" && a.Quantidade == 3);

        // Fechado: não muda mais.
        Assert.IsType<ConflictObjectResult>(await Inv(c.Db, "dona").Aprovar(1, id));
        Assert.IsType<ConflictObjectResult>(await Inv(c.Db, "dona").Cancelar(1, id));
        Assert.IsType<ConflictObjectResult>(await Inv(c.Db, "dona").Justificar(1, id, new JustificativasRequest(new() { new(itens["Whisky"], "outra") })));
    }

    [Fact]
    public async Task Outra_loja_nao_ve_nem_conta_o_inventario_daqui()
    {
        var c = await Cenario();
        var id = Json(Assert.IsType<OkObjectResult>(await Inv(c.Db, "dona").Abrir(1, new AbrirInventarioRequest())).Value).GetProperty("Id").GetInt32();
        Assert.IsType<NotFoundObjectResult>(await Inv(c.Db, "dona2").Folha(2, id));
        Assert.IsType<NotFoundObjectResult>(await Inv(c.Db, "dona2").Contar(2, id, new ContagemRequest(new() { new(1, 1) })));
        Assert.IsType<ForbidResult>(await Inv(c.Db, "dona2").Folha(1, id));
    }

    [Fact]
    public async Task Recontar_volta_para_a_contagem_e_cancelar_nao_ajusta_nada()
    {
        var c = await Cenario();
        var id = Json(Assert.IsType<OkObjectResult>(await Inv(c.Db, "dona").Abrir(1, new AbrirInventarioRequest())).Value).GetProperty("Id").GetInt32();
        var itens = await c.Db.ItensInventario.Where(i => i.InventarioId == id).ToListAsync();
        Assert.IsType<OkObjectResult>(await Inv(c.Db, "conta").Contar(1, id, new ContagemRequest(itens.Select(i => new ContagemItemRequest(i.Id, 0)).ToList())));
        Assert.IsType<OkObjectResult>(await Inv(c.Db, "conta").EnviarContagem(1, id));
        Assert.IsType<OkObjectResult>(await Inv(c.Db, "dona").Recontar(1, id));
        Assert.IsType<OkObjectResult>(await Inv(c.Db, "dona").Cancelar(1, id));
        Assert.Equal(100, c.Copo.Estoque);
        Assert.Empty(c.Db.MovimentacoesEstoque);
        Assert.IsType<OkObjectResult>(await Inv(c.Db, "dona").Abrir(1, new AbrirInventarioRequest())); // depois de cancelar, abre outro
    }
}
