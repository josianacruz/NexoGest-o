using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Agenda;
using NexoGestao.Api.Caixas;
using NexoGestao.Api.Comandas;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;
using NexoGestao.Api.Vendas;
using Xunit;

namespace NexoGestao.Tests;

// Controle de caixa: abrir com o troco, sangria e suprimento, vendas entrando no caixa aberto, fechar com o
// dinheiro contado e histórico. Sem caixa aberto, nenhuma venda passa (a não ser que a dona desligue a regra).
public class CaixaTests
{
    private static ControllerContext Pessoa(string id, string email = "dona@loja.com")
    {
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        return new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, id), new Claim(ClaimTypes.Email, email), new Claim(NexoGestao.Api.Shared.AdminMaster.ClaimAutenticador, "1") }, "teste")),
                RequestServices = new ServiceCollection().AddSingleton<IConfiguration>(cfg).BuildServiceProvider(),
            },
        };
    }

    private static DateTime HojeAs(int hora) => DateTime.SpecifyKind(DateTime.UtcNow.AddHours(-3).Date.AddHours(hora), DateTimeKind.Utc);

    private static async Task<AppDbContext> Salao()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var empresa = new Empresa { Id = 1, Nome = "Salão" };
        db.Empresas.Add(empresa);
        db.Empresas.Add(new Empresa { Id = 2, Nome = "Outra loja" });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "atendente", EmpresaId = 1, Papel = PapelUsuario.Atendente });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "outra", EmpresaId = 2, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, empresa, "Salao");
        db.Clientes.Add(new Cliente { EmpresaId = 1, Nome = "Maria", Telefone = "11912345678" });
        await db.SaveChangesAsync();
        return db;
    }

    private static CaixaController Caixa(AppDbContext db, string quem = "dona") => new(db) { ControllerContext = Pessoa(quem) };
    private static ContasController Contas(AppDbContext db) => new(db) { ControllerContext = Pessoa("dona") };
    private static AgendamentosController Agenda(AppDbContext db) => new(db) { ControllerContext = Pessoa("dona") };

    private static JsonElement Json(IActionResult r) => JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(r).Value);

    private static async Task<int> ContaAvulsa(AppDbContext db, decimal valorServico)
    {
        var cliente = await db.Clientes.IgnoreQueryFilters().FirstAsync();
        var ag = new Agendamento { EmpresaId = 1, ClienteId = cliente.Id, ServicoNome = "Escova", DataHora = HojeAs(10), DuracaoMinutos = 60, Valor = valorServico };
        db.Agendamentos.Add(ag);
        await db.SaveChangesAsync();
        var hoje = Json(await Contas(db).Hoje(1));
        return hoje.EnumerateArray().First(c => c.GetProperty("AgendamentoId").GetInt32() == ag.Id).GetProperty("Id").GetInt32();
    }

    private static void EhCaixaFechado(IActionResult r)
    {
        var c = Assert.IsType<ConflictObjectResult>(r);
        Assert.Equal(CaixaUtil.CodigoCaixaFechado, JsonSerializer.SerializeToElement(c.Value).GetProperty("codigo").GetString());
    }

    [Fact]
    public async Task Sem_caixa_aberto_nenhuma_venda_passa()
    {
        var db = await Salao();
        var contaId = await ContaAvulsa(db, 80);

        EhCaixaFechado(await Contas(db).Fechar(1, contaId, new FecharContaRequest("pix")));
        var ag = await db.Agendamentos.IgnoreQueryFilters().FirstAsync();
        EhCaixaFechado(await Agenda(db).AtualizarStatus(1, ag.Id, new AtualizarStatusRequest("Concluido", 80, "pix")));

        // Balcão e comanda: param antes de mexer no estoque.
        (await db.ModulosEmpresa.SingleAsync(m => m.EmpresaId == 1 && m.Modulo == Modulo.Vendas)).Habilitado = true;
        (await db.ModulosEmpresa.SingleAsync(m => m.EmpresaId == 1 && m.Modulo == Modulo.Comandas)).Habilitado = true;
        await db.SaveChangesAsync();
        var vendas = new VendasController(db) { ControllerContext = Pessoa("dona") };
        EhCaixaFechado(await vendas.Criar(1, new CriarVendaRequest(null, "PIX", new() { new(1, 1) })));
        var comandas = new ComandasController(db) { ControllerContext = Pessoa("dona") };
        var comanda = new Comanda { EmpresaId = 1, Numero = 1 };
        comanda.Itens.Add(new ItemComanda { ProdutoId = 1, Quantidade = 1 });
        db.Comandas.Add(comanda);
        await db.SaveChangesAsync();
        EhCaixaFechado(await comandas.Fechar(1, comanda.Id, new FecharComandaRequest("PIX")));

        Assert.Equal(0, await db.Vendas.IgnoreQueryFilters().CountAsync());
        Assert.Equal(0, await db.Pagamentos.IgnoreQueryFilters().CountAsync());
        Assert.Equal(StatusAgendamento.Agendado, (await db.Agendamentos.IgnoreQueryFilters().FirstAsync()).Status);
    }

    [Fact]
    public async Task Dona_pode_desligar_a_regra_e_atendente_nao()
    {
        var db = await Salao();
        Assert.IsType<ForbidResult>(await Caixa(db, "atendente").Configurar(1, new ConfiguracaoCaixaRequest(false)));
        Assert.False(Json(await Caixa(db, "atendente").Atual(1)).GetProperty("PodeConfigurar").GetBoolean());

        Assert.IsType<OkObjectResult>(await Caixa(db).Configurar(1, new ConfiguracaoCaixaRequest(false)));
        var contaId = await ContaAvulsa(db, 50);
        Assert.IsType<OkObjectResult>(await Contas(db).Fechar(1, contaId, new FecharContaRequest("dinheiro")));
        var venda = await db.Vendas.IgnoreQueryFilters().SingleAsync();
        Assert.Null(venda.CaixaId); // vendeu sem caixa: não pertence a nenhum
    }

    [Fact]
    public async Task Abre_vende_movimenta_e_fecha_com_o_resumo_certo()
    {
        var db = await Salao();
        Assert.IsType<BadRequestObjectResult>(await Caixa(db).Abrir(1, new AbrirCaixaRequest(-1)));
        var aberto = Json(await Caixa(db).Abrir(1, new AbrirCaixaRequest(100, "  troco do dia  ")));
        Assert.True(aberto.GetProperty("Aberto").GetBoolean());
        Assert.Equal("troco do dia", aberto.GetProperty("ObservacaoAbertura").GetString());
        Assert.Equal("dona@loja.com", aberto.GetProperty("AbertoPor").GetString());
        Assert.IsType<ConflictObjectResult>(await Caixa(db).Abrir(1, new AbrirCaixaRequest(50))); // um aberto por vez

        // Vendas: 80 em dinheiro, 50 no Pix, 30 de atendimento com 10 pagos (20 ficam em Cobranças).
        Assert.IsType<OkObjectResult>(await Contas(db).Fechar(1, await ContaAvulsa(db, 80), new FecharContaRequest("dinheiro")));
        Assert.IsType<OkObjectResult>(await Contas(db).Fechar(1, await ContaAvulsa(db, 50), new FecharContaRequest("pix")));
        var cliente = await db.Clientes.IgnoreQueryFilters().FirstAsync();
        var ag = new Agendamento { EmpresaId = 1, ClienteId = cliente.Id, ServicoNome = "Corte", DataHora = HojeAs(15), DuracaoMinutos = 30, Valor = 30 };
        db.Agendamentos.Add(ag);
        await db.SaveChangesAsync();
        Assert.IsType<OkObjectResult>(await Agenda(db).AtualizarStatus(1, ag.Id, new AtualizarStatusRequest("Concluido", 10, "dinheiro")));

        // Sangria e suprimento.
        Assert.IsType<BadRequestObjectResult>(await Caixa(db).Movimentar(1, new MovimentoCaixaRequest("sangria", 10, " ")));
        Assert.IsType<BadRequestObjectResult>(await Caixa(db).Movimentar(1, new MovimentoCaixaRequest("outro", 10, "x")));
        Assert.IsType<BadRequestObjectResult>(await Caixa(db).Movimentar(1, new MovimentoCaixaRequest("sangria", 0, "x")));
        Assert.IsType<BadRequestObjectResult>(await Caixa(db).Movimentar(1, new MovimentoCaixaRequest("sangria", 500, "banco"))); // não tem tudo isso
        Assert.IsType<OkObjectResult>(await Caixa(db).Movimentar(1, new MovimentoCaixaRequest("sangria", 40, "Fornecedor")));
        var atual = Json(await Caixa(db, "atendente").Movimentar(1, new MovimentoCaixaRequest("suprimento", 20, "Mais troco")));

        var r = atual.GetProperty("Resumo");
        Assert.Equal(3, r.GetProperty("QuantidadeVendas").GetInt32());
        Assert.Equal(160, r.GetProperty("TotalVendas").GetDecimal());
        Assert.Equal(140, r.GetProperty("TotalRecebido").GetDecimal());
        Assert.Equal(20, r.GetProperty("FiadoLancado").GetDecimal());
        Assert.Equal(20, r.GetProperty("Suprimentos").GetDecimal());
        Assert.Equal(40, r.GetProperty("Sangrias").GetDecimal());
        // 100 de troco + 90 em dinheiro + 20 de suprimento − 40 de sangria.
        Assert.Equal(170, r.GetProperty("DinheiroEsperado").GetDecimal());
        var formas = r.GetProperty("RecebidoPorForma").EnumerateArray().ToDictionary(l => l.GetProperty("Forma").GetString()!, l => l.GetProperty("Valor").GetDecimal());
        Assert.Equal(90, formas["Dinheiro"]);
        Assert.Equal(50, formas["Pix"]);
        Assert.Equal(2, atual.GetProperty("Movimentos").GetArrayLength());
        Assert.Equal(3, atual.GetProperty("Vendas").GetArrayLength());

        // Fecha contando 165: faltam 5.
        var fechado = Json(await Caixa(db).Fechar(1, new FecharCaixaRequest(165, "faltou troco")));
        Assert.False(fechado.GetProperty("Aberto").GetBoolean());
        Assert.Equal(170, fechado.GetProperty("DinheiroEsperado").GetDecimal());
        Assert.Equal(-5, fechado.GetProperty("Diferenca").GetDecimal());
        Assert.IsType<ConflictObjectResult>(await Caixa(db).Fechar(1, new FecharCaixaRequest(165)));
        EhCaixaFechado(await Caixa(db).Movimentar(1, new MovimentoCaixaRequest("suprimento", 10, "x")));

        // Depois de fechado, venda não passa e o fiado recebido em Cobranças não muda o caixa velho.
        EhCaixaFechado(await Contas(db).Fechar(1, await ContaAvulsa(db, 10), new FecharContaRequest("pix")));
        var conta = await db.ContasReceber.IgnoreQueryFilters().SingleAsync();
        db.EmpresaAtualId = 1;
        await PagamentoUtil.RegistrarPagamentoContaAsync(db, 1, conta.Id, 20, FormaPagamentoRecebido.Dinheiro);

        var historico = Json(await Caixa(db).Historico(1)).EnumerateArray().ToList();
        var linha = Assert.Single(historico);
        Assert.False(linha.GetProperty("Aberto").GetBoolean());
        Assert.Equal(160, linha.GetProperty("TotalVendas").GetDecimal());
        Assert.Equal(-5, linha.GetProperty("Diferenca").GetDecimal());
        var detalhe = Json(await Caixa(db).Detalhe(1, linha.GetProperty("Id").GetInt32()));
        Assert.Equal(140, detalhe.GetProperty("Resumo").GetProperty("TotalRecebido").GetDecimal());
    }

    [Fact]
    public async Task Fiado_recebido_com_caixa_aberto_entra_nele()
    {
        var db = await Salao();
        Assert.IsType<OkObjectResult>(await Caixa(db).Configurar(1, new ConfiguracaoCaixaRequest(false)));
        var cliente = await db.Clientes.IgnoreQueryFilters().FirstAsync();
        var ag = new Agendamento { EmpresaId = 1, ClienteId = cliente.Id, ServicoNome = "Corte", DataHora = HojeAs(9), DuracaoMinutos = 30, Valor = 30 };
        db.Agendamentos.Add(ag);
        await db.SaveChangesAsync();
        Assert.IsType<OkObjectResult>(await Agenda(db).AtualizarStatus(1, ag.Id, new AtualizarStatusRequest("Concluido", 0, null))); // tudo fiado, sem caixa

        Json(await Caixa(db).Abrir(1, new AbrirCaixaRequest(0)));
        var conta = await db.ContasReceber.IgnoreQueryFilters().SingleAsync();
        db.EmpresaAtualId = 1;
        await PagamentoUtil.RegistrarPagamentoContaAsync(db, 1, conta.Id, 30, FormaPagamentoRecebido.Pix);

        var r = Json(await Caixa(db).Atual(1)).GetProperty("Aberto").GetProperty("Resumo");
        Assert.Equal(0, r.GetProperty("QuantidadeVendas").GetInt32());
        Assert.Equal(30, r.GetProperty("TotalRecebido").GetDecimal());
        Assert.Equal(0, r.GetProperty("FiadoLancado").GetDecimal());
        Assert.Equal(0, r.GetProperty("DinheiroEsperado").GetDecimal());
    }

    [Fact]
    public async Task Outra_empresa_nao_ve_nem_mexe_no_caixa()
    {
        var db = await Salao();
        var aberto = Json(await Caixa(db).Abrir(1, new AbrirCaixaRequest(100)));
        Assert.IsType<ForbidResult>(await Caixa(db, "outra").Atual(1));
        Assert.IsType<ForbidResult>(await Caixa(db, "outra").Fechar(1, new FecharCaixaRequest(0)));
        Assert.IsType<NotFoundObjectResult>(await Caixa(db, "outra").Detalhe(2, aberto.GetProperty("Id").GetInt32()));
        Assert.Empty(Json(await Caixa(db, "outra").Historico(2)).EnumerateArray());
        Assert.True(Json(await Caixa(db, "outra").Atual(2)).GetProperty("Aberto").ValueKind == JsonValueKind.Null);
    }
}
