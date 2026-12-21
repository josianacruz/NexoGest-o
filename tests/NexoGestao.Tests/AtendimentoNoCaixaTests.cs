using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Agenda;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Relatorios;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// "Concluir" na Agenda: o que a cliente pagou tem que aparecer em Relatórios,
// e o que faltou (ou a taxa de cancelamento) tem que aparecer em Cobranças.
public class AtendimentoNoCaixaTests
{
    private static ControllerContext Dona()
    {
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        return new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, "dona") }, "teste")),
                RequestServices = new ServiceCollection().AddSingleton<IConfiguration>(cfg).BuildServiceProvider(),
            },
        };
    }

    private static async Task<(AppDbContext Db, Agendamento Ag)> Salao(DateTime quando, bool cobraCancelamento = false)
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var empresa = new Empresa { Id = 1, Nome = "Salão" };
        db.Empresas.Add(empresa);
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, empresa, "Salao");
        if (cobraCancelamento)
            db.ConfiguracoesAgenda.Add(new ConfiguracaoAgenda { EmpresaId = 1, HorasMinimasCancelamento = 24, CobrarCancelamentoForaPrazo = true });
        var cliente = new Cliente { EmpresaId = 1, Nome = "Maria", Telefone = "11912345678" };
        db.Clientes.Add(cliente);
        db.Caixas.Add(new Caixa { EmpresaId = 1, ValorAbertura = 0 }); // caixa aberto: sem ele o sistema não registra a venda
        await db.SaveChangesAsync();
        var ag = new Agendamento { EmpresaId = 1, ClienteId = cliente.Id, ServicoNome = "Escova", DataHora = quando, DuracaoMinutos = 60, Valor = 80 };
        db.Agendamentos.Add(ag);
        await db.SaveChangesAsync();
        return (db, ag);
    }

    private static AgendamentosController Agenda(AppDbContext db) => new(db) { ControllerContext = Dona() };

    private static async Task<string> Resumo(AppDbContext db)
    {
        var rel = new RelatoriosController(db) { ControllerContext = Dona() };
        return JsonSerializer.Serialize(Assert.IsType<OkObjectResult>(
            await rel.Resumo(1, "personalizado", DateTime.UtcNow.AddDays(-2), DateTime.UtcNow.AddDays(2))).Value);
    }

    [Fact]
    public async Task Concluir_pago_inteiro_entra_nos_relatorios()
    {
        var (db, ag) = await Salao(DateTime.UtcNow.AddHours(-1));
        Assert.IsType<OkObjectResult>(await Agenda(db).AtualizarStatus(1, ag.Id, new AtualizarStatusRequest("Concluido", 80, "Dinheiro")));

        var venda = await db.Vendas.IgnoreQueryFilters().SingleAsync();
        Assert.Equal(80, venda.Total);
        Assert.Equal("Escova", venda.ServicoNome);
        var pg = await db.Pagamentos.IgnoreQueryFilters().SingleAsync();
        Assert.Equal(80, pg.Valor);
        Assert.Equal(FormaPagamentoRecebido.Dinheiro, pg.FormaPagamento);
        Assert.Empty(await db.ContasReceber.IgnoreQueryFilters().ToListAsync());
        var r = await Resumo(db);
        Assert.Contains("\"totalRecebido\":80", r);
        Assert.Contains("\"faltaReceber\":0", r);
    }

    [Fact]
    public async Task Concluir_com_falta_vira_cobranca_visivel()
    {
        var (db, ag) = await Salao(DateTime.UtcNow.AddHours(-1));
        await Agenda(db).AtualizarStatus(1, ag.Id, new AtualizarStatusRequest("Concluido", 50, "PIX"));

        Assert.Equal(50, (await db.Pagamentos.IgnoreQueryFilters().SingleAsync()).Valor);
        var conta = await db.ContasReceber.IgnoreQueryFilters().SingleAsync();
        Assert.Equal(30, conta.ValorPendente);
        Assert.Equal(ag.ClienteId, conta.ClienteId);
        var r = await Resumo(db);
        Assert.Contains("\"totalRecebido\":50", r);
        Assert.Contains("\"faltaReceber\":30", r);
    }

    [Fact]
    public async Task Concluir_duas_vezes_nao_duplica_no_caixa()
    {
        var (db, ag) = await Salao(DateTime.UtcNow.AddHours(-1));
        await Agenda(db).AtualizarStatus(1, ag.Id, new AtualizarStatusRequest("Concluido", 80, "PIX"));
        Assert.IsType<ConflictObjectResult>(await Agenda(db).AtualizarStatus(1, ag.Id, new AtualizarStatusRequest("Concluido", 80, "PIX")));
        Assert.IsType<ConflictObjectResult>(await Agenda(db).AtualizarStatus(1, ag.Id, new AtualizarStatusRequest("Cancelado")));
        Assert.Single(await db.Vendas.IgnoreQueryFilters().ToListAsync());
    }

    [Fact]
    public async Task Fechar_conta_depois_de_concluir_nao_cobra_o_servico_de_novo()
    {
        var (db, ag) = await Salao(DateTime.SpecifyKind(DateTime.UtcNow.AddHours(-3).Date.AddHours(10), DateTimeKind.Utc));
        await Agenda(db).AtualizarStatus(1, ag.Id, new AtualizarStatusRequest("Concluido", 80, "PIX"));
        var contas = new ContasController(db) { ControllerContext = Dona() };
        var lista = JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(await contas.Hoje(1)).Value);
        var id = lista.EnumerateArray().Single().GetProperty("Id").GetInt32();
        await contas.Fechar(1, id, new FecharContaRequest("pix"));
        Assert.Equal(80, await db.Pagamentos.IgnoreQueryFilters().SumAsync(p => p.Valor));
    }

    [Fact]
    public async Task Taxa_de_cancelamento_fora_do_prazo_aparece_em_cobrancas()
    {
        var (db, ag) = await Salao(DateTime.UtcNow.AddHours(2), cobraCancelamento: true);
        await Agenda(db).AtualizarStatus(1, ag.Id, new AtualizarStatusRequest("Cancelado"));
        var conta = await db.ContasReceber.IgnoreQueryFilters().SingleAsync();
        Assert.Equal(80, conta.ValorPendente);
        Assert.Empty(await db.Pagamentos.IgnoreQueryFilters().ToListAsync());
    }
}
