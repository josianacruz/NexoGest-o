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

// Contas a pagar do depósito: só a dona e a gerente, só da própria loja; repetir/parcelar, pagar pelo caixa e o que sobra no mês.
public class ContasPagarTests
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
            new MembroEmpresa { UsuarioId = "gerente", EmpresaId = 1, Papel = PapelUsuario.Gerente },
            new MembroEmpresa { UsuarioId = "ajudante", EmpresaId = 1, Papel = PapelUsuario.Atendente },
            new MembroEmpresa { UsuarioId = "outra", EmpresaId = 2, Papel = PapelUsuario.Dono });
        foreach (var e in new[] { 1, 2 })
        {
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = e, Modulo = Modulo.Vendas, Habilitado = true });
            if (ligado)
                db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = e, Modulo = Modulo.Deposito, Habilitado = true });
        }
        db.ContasPagar.Add(new ContaPagar { Id = 99, EmpresaId = 2, Descricao = "Da outra", Valor = 50, Vencimento = DateOnly.FromDateTime(DateTime.UtcNow) });
        if (caixaAberto)
            db.Caixas.Add(new Caixa { Id = 5, EmpresaId = 1, ValorAbertura = 100 });
        await db.SaveChangesAsync();
        return db;
    }

    private static ContasPagarController Contas(AppDbContext db, string u) => new(db) { ControllerContext = Usuario(u) };
    private static JsonElement Json(IActionResult r) => JsonSerializer.SerializeToElement(Assert.IsAssignableFrom<ObjectResult>(r).Value);
    private static DateOnly Hoje => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo")));

    [Fact]
    public async Task So_dona_e_gerente_e_so_com_deposito_ligado()
    {
        Assert.IsType<ForbidResult>(await Contas(await Cenario(ligado: false), "dona").Listar(1));
        var db = await Cenario();
        Assert.IsType<ForbidResult>(await Contas(db, "ajudante").Listar(1));
        Assert.IsType<OkObjectResult>(await Contas(db, "gerente").Listar(1));
        Assert.IsType<ForbidResult>(await Contas(db, "outra").Listar(1));
    }

    [Fact]
    public async Task Nao_ve_nem_paga_conta_de_outra_loja()
    {
        var db = await Cenario();
        var lista = Json(await Contas(db, "dona").Listar(1)).GetProperty("contas").EnumerateArray().ToList();
        Assert.Empty(lista);
        Assert.IsType<NotFoundObjectResult>(await Contas(db, "dona").Pagar(1, 99, new PagarContaRequest("pix")));
        Assert.False((await db.ContasPagar.IgnoreQueryFilters().SingleAsync(c => c.Id == 99)).Paga);
    }

    [Fact]
    public async Task Parcelado_divide_o_total_e_repetir_lanca_um_por_mes()
    {
        var db = await Cenario();
        var venc = new DateOnly(2027, 1, 31);
        var parcelas = Json(await Contas(db, "dona").Criar(1, new ContaPagarRequest("Boleto Ambev", 100, venc, Repetir: 3, Parcelado: true))).EnumerateArray().ToList();
        Assert.Equal(new[] { 33.33m, 33.33m, 33.34m }, parcelas.Select(p => p.GetProperty("Valor").GetDecimal()));
        Assert.Equal(new[] { "2027-01-31", "2027-02-28", "2027-03-31" }, parcelas.Select(p => p.GetProperty("Vencimento").GetString()));

        var aluguel = Json(await Contas(db, "dona").Criar(1, new ContaPagarRequest("Aluguel", 1500, venc, "aluguel", Repetir: 2))).EnumerateArray().ToList();
        Assert.All(aluguel, a => Assert.Equal(1500m, a.GetProperty("Valor").GetDecimal()));
        Assert.IsType<BadRequestObjectResult>(await Contas(db, "dona").Criar(1, new ContaPagarRequest("X", 10, venc)));
        Assert.IsType<BadRequestObjectResult>(await Contas(db, "dona").Criar(1, new ContaPagarRequest("Luz", 0, venc)));
    }

    [Fact]
    public async Task Atrasada_aparece_no_mes_seguinte_e_resumo_conta_o_que_sobra()
    {
        var db = await Cenario();
        db.Vendas.Add(new Venda { Id = 7, EmpresaId = 1, Total = 300 });
        db.Pagamentos.Add(new Pagamento { EmpresaId = 1, VendaId = 7, Valor = 300, FormaPagamento = FormaPagamentoRecebido.Pix, Data = DateTime.UtcNow });
        await db.SaveChangesAsync();
        await Contas(db, "dona").Criar(1, new ContaPagarRequest("Luz atrasada", 80, Hoje.AddMonths(-1), "contas"));
        await Contas(db, "dona").Criar(1, new ContaPagarRequest("Fornecedor", 120, new DateOnly(Hoje.Year, Hoje.Month, 1).AddMonths(1).AddDays(-1)));

        var r = Json(await Contas(db, "dona").Listar(1));
        var contas = r.GetProperty("contas").EnumerateArray().ToList();
        Assert.Equal(2, contas.Count);
        Assert.True(contas.Single(c => c.GetProperty("Descricao").GetString() == "Luz atrasada").GetProperty("Atrasada").GetBoolean());
        var resumo = r.GetProperty("resumo");
        Assert.Equal(80m, resumo.GetProperty("atrasado").GetDecimal());
        Assert.Equal(300m, resumo.GetProperty("entrouNoMes").GetDecimal());
        Assert.Equal(180m, resumo.GetProperty("sobraNoMes").GetDecimal());
    }

    [Fact]
    public async Task Pagar_em_dinheiro_da_gaveta_tira_do_caixa_e_nao_passa_do_que_tem()
    {
        var db = await Cenario(caixaAberto: true);
        var c = Contas(db, "dona");
        var cara = Json(await c.Criar(1, new ContaPagarRequest("Gás grande", 500, Hoje))).EnumerateArray().Single().GetProperty("Id").GetInt32();
        Assert.IsType<BadRequestObjectResult>(await c.Pagar(1, cara, new PagarContaRequest("dinheiro", TirarDoCaixa: true)));
        var gas = Json(await c.Criar(1, new ContaPagarRequest("Gás", 60, Hoje))).EnumerateArray().Single().GetProperty("Id").GetInt32();
        Assert.True(Json(await c.Pagar(1, gas, new PagarContaRequest("dinheiro", TirarDoCaixa: true))).GetProperty("Paga").GetBoolean());
        var sangria = Assert.Single(await db.MovimentosCaixa.IgnoreQueryFilters().ToListAsync());
        Assert.Equal(TipoMovimentoCaixa.Sangria, sangria.Tipo);
        Assert.Equal(60m, sangria.Valor);
        Assert.IsType<ConflictObjectResult>(await c.Cancelar(1, gas));
        Assert.IsType<OkObjectResult>(await c.DesfazerPagamento(1, gas));
        Assert.IsType<NoContentResult>(await c.Cancelar(1, gas));
    }
}
