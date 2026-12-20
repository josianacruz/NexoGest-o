using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// A cliente pede comida e bebida pelo celular: chega para a dona em Avisos e, se ela tem atendimento hoje,
// o valor entra na conta. Só no salão com Agenda e Produtos ligados.
public class PedidoPeloCelularTests
{
    private static AppDbContext Banco() => new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static async Task<(AppDbContext Db, int Cafe, int XBacon, int Pulseira)> Salao(string perfil = "Salao", bool produtos = true)
    {
        var db = Banco();
        var empresa = new Empresa { Id = 1, Nome = "Salão" };
        db.Empresas.Add(empresa);
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, empresa, perfil);
        var mod = await db.ModulosEmpresa.SingleAsync(m => m.EmpresaId == 1 && m.Modulo == Modulo.Produtos);
        mod.Habilitado = produtos;
        var cafe = new Produto { EmpresaId = 1, Nome = "Café", Categoria = "Bebida", Preco = 5, Ativo = true };
        var xbacon = new Produto { EmpresaId = 1, Nome = "X-bacon", Categoria = "Comida", Preco = 21.9m, Ativo = true };
        var pulseira = new Produto { EmpresaId = 1, Nome = "Pulseira", Categoria = "Acessorio", Preco = 30, Estoque = 3, Ativo = true };
        db.Produtos.AddRange(cafe, xbacon, pulseira);
        await db.SaveChangesAsync();
        return (db, cafe.Id, xbacon.Id, pulseira.Id);
    }

    private static CardapioPublicoController Api(AppDbContext db) => new(db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };

    private static PedidoCardapioRequest Pedido(string? celular, params (int Id, int Qtd)[] itens) =>
        new("Maria", celular, itens.Select(i => new ItemPedidoCardapio(i.Id, i.Qtd)).ToList());

    [Fact]
    public async Task Pedido_chega_em_Avisos_com_itens_e_total_calculado_pelo_servidor()
    {
        var (db, cafe, xbacon, _) = await Salao();
        Assert.IsType<OkObjectResult>(await Api(db).Pedir(1, Pedido(null, (cafe, 2), (xbacon, 1))));

        var aviso = await db.Notificacoes.IgnoreQueryFilters().SingleAsync();
        Assert.Equal(PedidoDoCardapio.TituloNotificacao, aviso.Titulo);
        Assert.Equal("Maria", aviso.ClienteNome);
        Assert.Contains("2x Café, 1x X-bacon", aviso.ServicoNome);
        Assert.Contains("31,90", aviso.ServicoNome);
        Assert.False(aviso.Lida);
        Assert.Null(aviso.AgendamentoId);
    }

    [Fact]
    public async Task Cliente_com_atendimento_hoje_tem_o_pedido_na_conta_do_horario()
    {
        var (db, cafe, _, _) = await Salao();
        var cliente = new Cliente { EmpresaId = 1, Nome = "Maria", Telefone = "(11) 91234-5678" };
        db.Clientes.Add(cliente);
        await db.SaveChangesAsync();
        var hoje = DateTime.SpecifyKind(DateTime.UtcNow.AddHours(-3).Date.AddHours(23), DateTimeKind.Utc);
        var ag = new Agendamento { EmpresaId = 1, ClienteId = cliente.Id, ServicoNome = "Escova", DataHora = hoje, DuracaoMinutos = 60, Valor = 80 };
        db.Agendamentos.Add(ag);
        await db.SaveChangesAsync();

        Assert.IsType<OkObjectResult>(await Api(db).Pedir(1, Pedido("11912345678", (cafe, 2))));
        Assert.IsType<OkObjectResult>(await Api(db).Pedir(1, Pedido("11912345678", (cafe, 1))));

        var conta = await db.ContasAtendimento.IgnoreQueryFilters().Include(c => c.Itens).SingleAsync();
        Assert.Equal(ag.Id, conta.AgendamentoId);
        Assert.Equal(3, Assert.Single(conta.Itens).Quantidade);                     // o mesmo item soma, não repete
        Assert.Equal(80, (await db.Agendamentos.IgnoreQueryFilters().SingleAsync()).Valor); // o serviço continua com o valor dele
        Assert.All(await db.Notificacoes.IgnoreQueryFilters().ToListAsync(), n => Assert.Equal(ag.Id, n.AgendamentoId));
    }

    [Fact]
    public async Task Quem_pede_sem_horario_ganha_uma_conta_com_o_nome()
    {
        var (db, cafe, xbacon, _) = await Salao();
        Assert.IsType<OkObjectResult>(await Api(db).Pedir(1, Pedido(null, (cafe, 1))));
        Assert.IsType<OkObjectResult>(await Api(db).Pedir(1, Pedido(null, (xbacon, 1)))); // mesma cliente, mesma conta

        var conta = await db.ContasAtendimento.IgnoreQueryFilters().Include(c => c.Itens).SingleAsync();
        Assert.Null(conta.AgendamentoId);
        Assert.Equal("Maria", conta.Nome);
        Assert.Equal(2, conta.Itens.Count);
    }

    [Fact]
    public async Task Nao_aceita_item_que_nao_e_comida_nem_bebida()
    {
        var (db, cafe, _, pulseira) = await Salao();
        Assert.IsType<BadRequestObjectResult>(await Api(db).Pedir(1, Pedido(null, (cafe, 1), (pulseira, 1))));
        Assert.False(await db.Notificacoes.IgnoreQueryFilters().AnyAsync());
    }

    [Fact]
    public async Task Pede_nome_e_pelo_menos_um_item_e_limita_a_quantidade()
    {
        var (db, cafe, _, _) = await Salao();
        Assert.IsType<BadRequestObjectResult>(await Api(db).Pedir(1, new PedidoCardapioRequest(" ", null, new() { new(cafe, 1) })));
        Assert.IsType<BadRequestObjectResult>(await Api(db).Pedir(1, Pedido(null)));
        Assert.IsType<BadRequestObjectResult>(await Api(db).Pedir(1, Pedido(null, (cafe, PedidoDoCardapio.MaximoPorItem + 1))));
    }

    [Theory]
    [InlineData("Salao", false)]       // salão sem Produtos ligado
    [InlineData("Alimentacao", true)]  // lanchonete não pede pela página de agendar
    [InlineData("Loja", true)]
    public async Task So_salao_com_produtos_ligados_recebe_pedido(string perfil, bool produtos)
    {
        var (db, cafe, _, _) = await Salao(perfil, produtos);
        Assert.IsType<NotFoundObjectResult>(await Api(db).Pedir(1, Pedido(null, (cafe, 1))));
    }
}
