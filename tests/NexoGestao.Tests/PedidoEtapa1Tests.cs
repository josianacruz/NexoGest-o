using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Pedidos;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Etapa 1: Pedido independente ligado à comanda, origem/modalidade/status separados,
// transições no servidor, histórico imutável, multi-tenant e compatibilidade com o antigo.
public class PedidoEtapa1Tests
{
    private static AppDbContext NovoDb() =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static Pedido NovoPedido(ModoPedido modalidade = ModoPedido.Entrega) => new()
    {
        EmpresaId = 1, Numero = 1, Origem = OrigemComanda.Site, Modalidade = modalidade,
    };

    [Theory]
    [InlineData(EtapaPedido.Recebido, ModoPedido.Entrega, StatusProducao.Recebido, StatusDestino.AguardandoExpedicao)]
    [InlineData(EtapaPedido.Preparando, ModoPedido.Entrega, StatusProducao.Preparando, StatusDestino.AguardandoExpedicao)]
    [InlineData(EtapaPedido.AguardandoMotoboy, ModoPedido.Entrega, StatusProducao.Pronto, StatusDestino.AguardandoEntregador)]
    [InlineData(EtapaPedido.Pronto, ModoPedido.Entrega, StatusProducao.Pronto, StatusDestino.SaiuParaEntrega)]
    [InlineData(EtapaPedido.Entregue, ModoPedido.Entrega, StatusProducao.Pronto, StatusDestino.Entregue)]
    [InlineData(EtapaPedido.Pronto, ModoPedido.Retirar, StatusProducao.Pronto, StatusDestino.AguardandoRetirada)]
    [InlineData(EtapaPedido.Entregue, ModoPedido.Retirar, StatusProducao.Pronto, StatusDestino.Retirado)]
    [InlineData(EtapaPedido.Pronto, ModoPedido.NoLocal, StatusProducao.Pronto, StatusDestino.AguardandoServicoMesa)]
    [InlineData(EtapaPedido.Entregue, ModoPedido.NoLocal, StatusProducao.Pronto, StatusDestino.Servido)]
    public void Comanda_antiga_vira_pedido_no_estado_certo(
        EtapaPedido etapa, ModoPedido modo, StatusProducao producao, StatusDestino destino)
    {
        var comanda = new Comanda { EmpresaId = 1, Numero = 7, Origem = OrigemComanda.Site, Modo = modo, Etapa = etapa };
        var pedido = PedidoFluxo.CriarAPartirDaComanda(comanda, new[] { ((int?)1, "X-bacon", 2, 20m) });
        Assert.Equal(producao, pedido.Producao);
        Assert.Equal(destino, pedido.Destino);
        Assert.Equal(StatusPagamentoPedido.Pendente, pedido.Pagamento);
        Assert.Equal("X-bacon", pedido.Itens.Single().Nome);
        Assert.Single(pedido.Historico);
    }

    [Fact]
    public void Origem_e_modalidade_sao_independentes()
    {
        var qrMesa = new Pedido { Origem = OrigemComanda.QrCodeMesa, Modalidade = ModoPedido.NoLocal };
        var siteEntrega = NovoPedido();
        var balcaoEntrega = new Pedido { Origem = OrigemComanda.Balcao, Modalidade = ModoPedido.Entrega };
        Assert.NotEqual(qrMesa.Origem, siteEntrega.Origem);
        Assert.Equal(siteEntrega.Modalidade, balcaoEntrega.Modalidade);
        Assert.NotEqual(siteEntrega.Origem, balcaoEntrega.Origem);
        Assert.Equal(2, (int)OrigemComanda.QrCodeMesa); // números antigos preservados
    }

    [Fact]
    public void Transicoes_validas_registram_historico_e_invalidas_sao_recusadas()
    {
        var pedido = NovoPedido();
        Assert.NotNull(PedidoFluxo.TransicionarProducao(pedido, StatusProducao.Pronto)); // pulou Preparando
        Assert.NotNull(PedidoFluxo.TransicionarDestino(pedido, StatusDestino.AguardandoEntregador)); // ainda não pronto
        Assert.Null(PedidoFluxo.TransicionarProducao(pedido, StatusProducao.Preparando, "cozinha"));
        Assert.Null(PedidoFluxo.TransicionarProducao(pedido, StatusProducao.Pronto, "cozinha"));
        Assert.NotNull(PedidoFluxo.TransicionarDestino(pedido, StatusDestino.AguardandoRetirada)); // modalidade é entrega
        Assert.Null(PedidoFluxo.TransicionarDestino(pedido, StatusDestino.AguardandoEntregador));
        Assert.NotNull(PedidoFluxo.TransicionarDestino(pedido, StatusDestino.Entregue)); // pulou coleta/saída
        Assert.Null(PedidoFluxo.TransicionarDestino(pedido, StatusDestino.Coletado));
        Assert.Null(PedidoFluxo.TransicionarDestino(pedido, StatusDestino.SaiuParaEntrega));
        Assert.Null(PedidoFluxo.TransicionarDestino(pedido, StatusDestino.Entregue));
        Assert.NotNull(PedidoFluxo.TransicionarDestino(pedido, StatusDestino.Coletado)); // final não volta
        Assert.Equal(6, pedido.Historico.Count);
        Assert.All(pedido.Historico, h => Assert.Equal(1, h.EmpresaId));
        // Pagamento não andou junto.
        Assert.Equal(StatusPagamentoPedido.Pendente, pedido.Pagamento);
        Assert.Equal(EtapaPedido.Entregue, PedidoFluxo.EtapaAntigaEquivalente(pedido));
    }

    [Theory]
    [InlineData(null, null, false, StatusPagamentoPedido.Pendente)]
    [InlineData(0.0, null, false, StatusPagamentoPedido.Pago)]
    [InlineData(10.0, 0.0, false, StatusPagamentoPedido.Pendente)]
    [InlineData(10.0, 5.0, false, StatusPagamentoPedido.Parcial)]
    [InlineData(0.0, null, true, StatusPagamentoPedido.Estornado)]
    public void Pagamento_vem_da_venda_sem_mexer_em_producao_nem_destino(
        double? saldo, double? recebido, bool cancelada, StatusPagamentoPedido esperado)
    {
        var pedido = NovoPedido();
        pedido.Producao = StatusProducao.Pronto;
        pedido.Destino = StatusDestino.SaiuParaEntrega;
        var venda = saldo is null && !cancelada ? null : new Venda
        {
            Total = 20,
            SaldoDevedor = saldo is null ? null : (decimal)saldo,
            ValorRecebido = recebido is null ? null : (decimal)recebido,
            Cancelada = cancelada,
        };
        PedidoFluxo.SincronizarPagamento(pedido, venda);
        Assert.Equal(esperado, pedido.Pagamento);
        Assert.Equal(StatusProducao.Pronto, pedido.Producao);
        Assert.Equal(StatusDestino.SaiuParaEntrega, pedido.Destino);
    }

    [Fact]
    public async Task Historico_e_imutavel_e_pedido_respeita_a_empresa()
    {
        var db = NovoDb();
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Lanchonete" }, new Empresa { Id = 2, Nome = "Outra" });
        var pedido = NovoPedido();
        pedido.Historico.Add(new HistoricoPedido { EmpresaId = 1, Campo = "Criacao", Para = "Site/Entrega" });
        db.Pedidos.Add(pedido);
        db.Pedidos.Add(new Pedido { EmpresaId = 2, Numero = 1, Origem = OrigemComanda.Site, Modalidade = ModoPedido.Entrega });
        await db.SaveChangesAsync();

        db.EmpresaAtualId = 1;
        Assert.Single(await db.Pedidos.ToListAsync());
        Assert.Single(await db.HistoricosPedido.ToListAsync());

        var registro = await db.HistoricosPedido.SingleAsync();
        registro.Para = "adulterado";
        await Assert.ThrowsAsync<InvalidOperationException>(async () => await db.SaveChangesAsync());
        db.Entry(registro).State = EntityState.Unchanged;
        db.HistoricosPedido.Remove(registro);
        await Assert.ThrowsAsync<InvalidOperationException>(async () => await db.SaveChangesAsync());
    }

    [Fact]
    public async Task Varios_pedidos_na_mesma_comanda_pela_api()
    {
        var db = NovoDb();
        db.Empresas.Add(new Empresa { Id = 1, Nome = "Lanchonete" });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        var comanda = new Comanda { EmpresaId = 1, Numero = 3, Modo = ModoPedido.NoLocal, Mesa = "4" };
        db.Comandas.Add(comanda);
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, await db.Empresas.SingleAsync(), "Alimentacao");

        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        var http = new DefaultHttpContext
        {
            RequestServices = new ServiceCollection().AddSingleton<IConfiguration>(cfg).BuildServiceProvider(),
            User = new ClaimsPrincipal(new ClaimsIdentity(
                new[] { new Claim(ClaimTypes.NameIdentifier, "dona") }, "teste")),
        };
        var controller = new PedidosController(db) { ControllerContext = new ControllerContext { HttpContext = http } };

        db.Produtos.Add(new Produto { Id = 10, EmpresaId = 1, Nome = "X-bacon", Preco = 20m, Estoque = 50 });
        await db.SaveChangesAsync();
        var itens = new List<ItemPedidoRequest> { new(10, "nome errado", 1, 999m) };
        var um = JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(
            await controller.Criar(1, new(comanda.Id, OrigemComanda.QrCodeMesa, ModoPedido.NoLocal, Mesa: "4", Itens: itens))).Value);
        var dois = JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(
            await controller.Criar(1, new(comanda.Id, OrigemComanda.QrCodeMesa, ModoPedido.NoLocal, Mesa: "4", Itens: itens))).Value);
        Assert.NotEqual(um.GetProperty("Id").GetInt32(), dois.GetProperty("Id").GetInt32());
        Assert.NotEqual(um.GetProperty("Numero").GetInt32(), dois.GetProperty("Numero").GetInt32());
        // Segundo pedido entra na conta da comanda (1+1) e snapshot usa preço do produto.
        Assert.Equal(2, (await db.ItensComanda.SingleAsync()).Quantidade);
        Assert.All(await db.ItensPedido.ToListAsync(), i => Assert.Equal(20m, i.PrecoUnitario));

        var lista = JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(
            await controller.Listar(1, comanda.Id)).Value);
        Assert.Equal(2, lista.GetArrayLength());

        // Transição inválida pela API é recusada; a válida anda e espelha na Etapa da comanda.
        var id = um.GetProperty("Id").GetInt32();
        Assert.IsType<BadRequestObjectResult>(await controller.Transicionar(1, id, new(StatusProducao.Pronto)));
        Assert.IsType<OkObjectResult>(await controller.Transicionar(1, id, new(StatusProducao.Preparando)));
        Assert.Equal(EtapaPedido.Preparando,
            (await db.Comandas.IgnoreQueryFilters().SingleAsync(c => c.Id == comanda.Id)).Etapa);
    }

    [Fact]
    public void Cancelamento_registra_historico_e_estorna_pago()
    {
        var pedido = NovoPedido();
        pedido.Pagamento = StatusPagamentoPedido.Pago;
        Assert.Null(PedidoFluxo.Cancelar(pedido, "dona"));
        Assert.Equal(StatusProducao.Cancelado, pedido.Producao);
        Assert.Equal(StatusDestino.Cancelado, pedido.Destino);
        Assert.Equal(StatusPagamentoPedido.Estornado, pedido.Pagamento);
        Assert.Equal(3, pedido.Historico.Count);
        Assert.NotNull(PedidoFluxo.TransicionarProducao(pedido, StatusProducao.Preparando));
        var entregue = NovoPedido();
        entregue.Destino = StatusDestino.Entregue;
        Assert.NotNull(PedidoFluxo.Cancelar(entregue));
    }

    [Fact]
    public void Pix_avisado_nao_confirma_e_confirmado_nao_mexe_na_producao()
    {
        var pedido = NovoPedido();
        PedidoFluxo.SincronizarPix(pedido, clienteAvisou: true, lojaConfirmou: false);
        Assert.Equal(StatusPagamentoPedido.Pendente, pedido.Pagamento);
        PedidoFluxo.SincronizarPix(pedido, clienteAvisou: true, lojaConfirmou: true, "caixa");
        Assert.Equal(StatusPagamentoPedido.Pago, pedido.Pagamento);
        Assert.Equal(StatusProducao.Recebido, pedido.Producao);
        Assert.Equal(StatusDestino.AguardandoExpedicao, pedido.Destino);
        Assert.Equal(2, pedido.Historico.Count);
    }

    [Fact]
    public void Balcao_antigo_sem_modalidade_e_snapshot_acompanha()
    {
        var comanda = new Comanda { EmpresaId = 1, Numero = 5, Origem = OrigemComanda.Balcao, Modo = null };
        var pedido = PedidoFluxo.CriarAPartirDaComanda(comanda, new[] { ((int?)1, "X-bacon", 1, 20m) }, numero: 9);
        Assert.Equal(ModoPedido.NoLocal, pedido.Modalidade);
        Assert.Equal(9, pedido.Numero);
        PedidoFluxo.SincronizarItens(pedido, new[] { ((int?)2, "Batata", 2, 12m) });
        Assert.Equal("Batata", pedido.Itens.Single().Nome);
        Assert.Equal(2, pedido.Itens.Single().Quantidade);
        Assert.Equal(3, (int)OrigemComanda.AtendimentoInterno);
    }
}
