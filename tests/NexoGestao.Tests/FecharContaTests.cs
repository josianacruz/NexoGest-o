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
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Relatorios;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// "Fechar conta" do salão: cada horário do dia já tem a conta aberta, as comidas pedidas entram nela e, ao fechar,
// tudo vira venda nos Relatórios (serviço, itens e forma de pagamento) com baixa no estoque.
public class FecharContaTests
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

    private static DateTime HojeAs(int hora) => DateTime.SpecifyKind(DateTime.UtcNow.AddHours(-3).Date.AddHours(hora), DateTimeKind.Utc);

    private static async Task<(AppDbContext Db, Agendamento Ag, Produto Cafe)> Salao()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var empresa = new Empresa { Id = 1, Nome = "Salão" };
        db.Empresas.Add(empresa);
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, empresa, "Salao");
        (await db.ModulosEmpresa.SingleAsync(m => m.EmpresaId == 1 && m.Modulo == Modulo.Produtos)).Habilitado = true;
        var cliente = new Cliente { EmpresaId = 1, Nome = "Maria", Telefone = "11912345678" };
        var cafe = new Produto { EmpresaId = 1, Nome = "Café", Categoria = "Bebida", Preco = 5, Estoque = 1, Ativo = true };
        db.Clientes.Add(cliente);
        db.Produtos.Add(cafe);
        db.Caixas.Add(new Caixa { EmpresaId = 1, ValorAbertura = 0 }); // caixa aberto: sem ele o sistema não registra a venda
        await db.SaveChangesAsync();
        var ag = new Agendamento { EmpresaId = 1, ClienteId = cliente.Id, ServicoNome = "Escova", DataHora = HojeAs(10), DuracaoMinutos = 60, Valor = 80 };
        db.Agendamentos.Add(ag);
        db.Agendamentos.Add(new Agendamento { EmpresaId = 1, ClienteId = cliente.Id, ServicoNome = "Corte", DataHora = HojeAs(11), DuracaoMinutos = 30, Valor = 50, Status = StatusAgendamento.Cancelado });
        await db.SaveChangesAsync();
        return (db, ag, cafe);
    }

    private static ContasController Contas(AppDbContext db) => new(db) { ControllerContext = Dona() };

    private static async Task<JsonElement> Hoje(AppDbContext db) =>
        JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(await Contas(db).Hoje(1)).Value);

    [Fact]
    public async Task Horario_de_hoje_ja_tem_a_conta_aberta_e_cancelado_nao()
    {
        var (db, ag, _) = await Salao();
        var lista = await Hoje(db);
        var conta = Assert.Single(lista.EnumerateArray());
        Assert.Equal(ag.Id, conta.GetProperty("AgendamentoId").GetInt32());
        Assert.Equal(80, conta.GetProperty("Total").GetDecimal());
        Assert.False(conta.GetProperty("Fechada").GetBoolean());

        await Hoje(db); // abrir de novo não duplica
        Assert.Equal(1, await db.ContasAtendimento.IgnoreQueryFilters().CountAsync());
    }

    [Fact]
    public async Task Fechar_conta_vira_venda_com_servico_itens_pagamento_e_baixa_no_estoque()
    {
        var (db, ag, cafe) = await Salao();
        var api = new CardapioPublicoController(db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };
        Assert.IsType<OkObjectResult>(await api.Pedir(1, new PedidoCardapioRequest("Maria", "(11) 91234-5678", new() { new(cafe.Id, 2) })));

        var conta = (await Hoje(db)).EnumerateArray().Single();
        Assert.Equal(90, conta.GetProperty("Total").GetDecimal());
        var contaId = conta.GetProperty("Id").GetInt32();

        Assert.IsType<OkObjectResult>(await Contas(db).Fechar(1, contaId, new FecharContaRequest("pix")));

        var venda = await db.Vendas.IgnoreQueryFilters().Include(v => v.Itens).SingleAsync();
        Assert.Equal(90, venda.Total);
        Assert.Equal("PIX", venda.FormaPagamento);
        Assert.Equal("Escova", venda.ServicoNome);
        Assert.Equal(80, venda.ValorServico);
        Assert.Equal(2, Assert.Single(venda.Itens).Quantidade);
        var pagamento = await db.Pagamentos.IgnoreQueryFilters().SingleAsync();
        Assert.Equal(90, pagamento.Valor);
        Assert.Equal(FormaPagamentoRecebido.Pix, pagamento.FormaPagamento);
        Assert.Equal(0, (await db.Produtos.IgnoreQueryFilters().SingleAsync()).Estoque); // tinha 1, vendeu 2: não fica negativo
        var atendimento = await db.Agendamentos.IgnoreQueryFilters().SingleAsync(a => a.Id == ag.Id);
        Assert.Equal(StatusAgendamento.Concluido, atendimento.Status);
        Assert.Equal(80, atendimento.ValorRecebido);

        Assert.IsType<ConflictObjectResult>(await Contas(db).Fechar(1, contaId, new FecharContaRequest("pix"))); // não fecha duas vezes
        Assert.True((await Hoje(db)).EnumerateArray().Single().GetProperty("Fechada").GetBoolean());
    }

    [Fact]
    public async Task Fechar_conta_com_desconto_cobra_o_valor_final()
    {
        var (db, ag, _) = await Salao();
        var contaId = (await Hoje(db)).EnumerateArray().Single().GetProperty("Id").GetInt32();

        Assert.IsType<BadRequestObjectResult>(await Contas(db).Fechar(1, contaId, new FecharContaRequest("pix", 81))); // maior que a conta
        Assert.IsType<BadRequestObjectResult>(await Contas(db).Fechar(1, contaId, new FecharContaRequest("pix", -1)));
        Assert.Empty(await db.Vendas.IgnoreQueryFilters().ToListAsync());

        // Conta de R$ 80, a dona cobra R$ 70: desconto de R$ 10.
        Assert.IsType<OkObjectResult>(await Contas(db).Fechar(1, contaId, new FecharContaRequest("pix", 10)));
        var venda = await db.Vendas.IgnoreQueryFilters().SingleAsync();
        Assert.Equal(70, venda.Total);
        Assert.Equal(10, venda.Desconto);
        Assert.Equal(70, (await db.Pagamentos.IgnoreQueryFilters().SingleAsync()).Valor);
        // O serviço não vira cobrança: o desconto foi dado pela dona.
        Assert.Equal(80, (await db.Agendamentos.IgnoreQueryFilters().SingleAsync(a => a.Id == ag.Id)).ValorRecebido);
    }

    [Fact]
    public async Task Nova_conta_para_quem_chega_sem_horario()
    {
        var (db, _, cafe) = await Salao();
        Assert.IsType<BadRequestObjectResult>(await Contas(db).Nova(1, new NovaContaRequest(" ")));
        var nova = JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(await Contas(db).Nova(1, new NovaContaRequest("Ana"))).Value);
        var id = nova.GetProperty("Id").GetInt32();
        Assert.IsType<OkResult>(await Contas(db).AdicionarItem(1, id, new ItemContaRequest(cafe.Id, 1)));
        Assert.IsType<BadRequestObjectResult>(await Contas(db).Fechar(1, id, new FecharContaRequest("cheque")));
        Assert.IsType<OkObjectResult>(await Contas(db).Fechar(1, id, new FecharContaRequest("dinheiro")));

        var venda = await db.Vendas.IgnoreQueryFilters().SingleAsync();
        Assert.Equal(5, venda.Total);
        Assert.Null(venda.ServicoNome);
    }

    [Fact]
    public async Task Relatorio_mostra_os_servicos_que_entraram_pelo_fechar_conta()
    {
        var (db, _, _) = await Salao();
        var contaId = (await Hoje(db)).EnumerateArray().Single().GetProperty("Id").GetInt32();
        await Contas(db).Fechar(1, contaId, new FecharContaRequest("credito"));

        var rel = new RelatoriosController(db) { ControllerContext = Dona() };
        var r = JsonSerializer.Serialize(Assert.IsType<OkObjectResult>(await rel.RelatorioVendas(1, "personalizado", DateTime.UtcNow.AddDays(-2), DateTime.UtcNow.AddDays(2))).Value);
        Assert.Contains("\"servicoNome\":\"Escova\"", r);
        Assert.Contains("\"totalVendido\":80", r);
    }
}
