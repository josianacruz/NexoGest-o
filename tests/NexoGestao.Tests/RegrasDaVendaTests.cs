using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Agenda;
using NexoGestao.Api.Comandas;
using NexoGestao.Api.Servicos;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Vendas;
using Xunit;

namespace NexoGestao.Tests;

// Erros achados no teste geral antes da divulgação: venda presa a cliente de outra loja, 500 com cliente que não
// existe, dinheiro recebido negativo, forma de pagamento inventada, foto enorme e nome com espaço sobrando.
// (O duplo clique em Fechar comanda / Cancelar venda e o resto em Cobranças precisam do Postgres:
// roteiro em tools/qa/vendas.mjs.)
public class RegrasDaVendaTests
{
    private static ControllerContext Dona() => new()
    {
        HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, "dona") }, "teste")) },
    };

    // semAvisoDeTransacao: o banco de teste não tem transação; ligado só para testar o fechar comanda até o fim.
    private static async Task<(AppDbContext Db, int ClienteDaOutra, int ClienteExcluido, int Produto)> Cenario(bool semAvisoDeTransacao = false)
    {
        var opcoes = new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString());
        if (semAvisoDeTransacao)
            opcoes.ConfigureWarnings(w => w.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.InMemoryEventId.TransactionIgnoredWarning));
        var db = new AppDbContext(opcoes.Options);
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Loja A", ExigirCaixaAberto = false }, new Empresa { Id = 2, Nome = "Loja B" });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        foreach (var m in new[] { Modulo.Vendas, Modulo.Clientes, Modulo.Produtos, Modulo.Comandas })
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = 1, Modulo = m, Habilitado = true });
        var outra = new Cliente { EmpresaId = 2, Nome = "Cliente da B" };
        var excluido = new Cliente { EmpresaId = 1, Nome = "Saiu", Ativo = false };
        var produto = new Produto { EmpresaId = 1, Nome = "Brinco", Preco = 20, Estoque = 5 };
        db.AddRange(outra, excluido, produto);
        await db.SaveChangesAsync();
        return (db, outra.Id, excluido.Id, produto.Id);
    }

    private static string Mensagem(IActionResult r) => System.Text.Json.JsonSerializer.Serialize(Assert.IsType<BadRequestObjectResult>(r).Value, new System.Text.Json.JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });

    [Fact]
    public async Task Venda_nao_aceita_cliente_de_outra_loja_nem_inexistente_nem_excluido()
    {
        var (db, daOutra, excluido, produto) = await Cenario();
        var vendas = new VendasController(db) { ControllerContext = Dona() };
        Assert.Contains("não encontrado", Mensagem(await vendas.Criar(1, new CriarVendaRequest(daOutra, "PIX", new() { new(produto, 1) }))));
        Assert.Contains("não encontrado", Mensagem(await vendas.Criar(1, new CriarVendaRequest(99999, "PIX", new() { new(produto, 1) }))));
        Assert.Contains("excluído", Mensagem(await vendas.Criar(1, new CriarVendaRequest(excluido, "PIX", new() { new(produto, 1) }))));
        Assert.Empty(await db.Vendas.IgnoreQueryFilters().ToListAsync());
    }

    [Fact]
    public async Task Venda_recusa_dinheiro_negativo_e_forma_inventada()
    {
        var (db, _, _, produto) = await Cenario();
        var vendas = new VendasController(db) { ControllerContext = Dona() };
        Assert.Contains("negativo", Mensagem(await vendas.Criar(1, new CriarVendaRequest(null, "Dinheiro", new() { new(produto, 1) }, ValorRecebido: -10))));
        Assert.Contains("forma de pagamento", Mensagem(await vendas.Criar(1, new CriarVendaRequest(null, "Bitcoin", new() { new(produto, 1) }))));
    }

    [Fact]
    public async Task Fechar_comanda_tambem_confere_cliente_e_valor()
    {
        var (db, daOutra, _, produto) = await Cenario();
        var comanda = new Comanda { EmpresaId = 1, NomeCliente = "Mesa 1" };
        comanda.Itens.Add(new ItemComanda { ProdutoId = produto, Quantidade = 1 });
        db.Comandas.Add(comanda);
        await db.SaveChangesAsync();
        var comandas = new ComandasController(db) { ControllerContext = Dona() };
        Assert.Contains("não encontrado", Mensagem(await comandas.Fechar(1, comanda.Id, new FecharComandaRequest("Dinheiro", daOutra, 5))));
        Assert.Contains("negativo", Mensagem(await comandas.Fechar(1, comanda.Id, new FecharComandaRequest("Dinheiro", null, -1))));
        Assert.Contains("forma de pagamento", Mensagem(await comandas.Fechar(1, comanda.Id, new FecharComandaRequest("Cheque"))));
    }

    [Fact]
    public async Task Fechar_comanda_recusa_desconto_negativo_ou_maior_que_a_comanda()
    {
        var (db, _, _, produto) = await Cenario(semAvisoDeTransacao: true);
        var comanda = new Comanda { EmpresaId = 1, NomeCliente = "Mesa 2" };
        comanda.Itens.Add(new ItemComanda { ProdutoId = produto, Quantidade = 2 }); // 2 x R$ 20
        db.Comandas.Add(comanda);
        await db.SaveChangesAsync();
        var comandas = new ComandasController(db) { ControllerContext = Dona() };

        Assert.Contains("negativo", Mensagem(await comandas.Fechar(1, comanda.Id, new FecharComandaRequest("PIX", Desconto: -1))));
        Assert.Contains("maior que o valor", Mensagem(await comandas.Fechar(1, comanda.Id, new FecharComandaRequest("PIX", Desconto: 41))));

        Assert.Empty(await db.Vendas.IgnoreQueryFilters().ToListAsync());
        // O fechamento com desconto até o fim (R$ 40 cobrando R$ 35) precisa do Postgres: tools/qa/comandas-e-cancelar.mjs.
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData("", true)]
    [InlineData("data:image/jpeg;base64,AAAA", true)]
    [InlineData("https://exemplo.com/foto.jpg", true)]
    [InlineData("javascript:alert(1)", false)]
    [InlineData("qualquer texto", false)]
    public void Foto_do_produto_so_aceita_imagem_ou_link(string? foto, bool aceita)
    {
        Assert.Equal(aceita, FotoDoProduto.Validar(foto) is null);
    }

    [Fact]
    public void Foto_enorme_e_recusada()
    {
        Assert.NotNull(FotoDoProduto.Validar("data:image/jpeg;base64," + new string('A', FotoDoProduto.MaximoCaracteres)));
    }

    [Fact]
    public async Task Produto_com_espaco_no_nome_fica_limpo_e_foto_antiga_grande_nao_trava_a_edicao()
    {
        var (db, _, _, _) = await Cenario();
        var grande = "data:image/jpeg;base64," + new string('A', FotoDoProduto.MaximoCaracteres + 10);
        var antigo = new Produto { EmpresaId = 1, Nome = "Pulseira", Preco = 10, FotoUrl = grande };
        db.Produtos.Add(antigo);
        await db.SaveChangesAsync();
        var produtos = new ProdutosController(db) { ControllerContext = Dona() };

        var criado = Assert.IsType<OkObjectResult>(await produtos.Criar(1, new CriarProdutoRequest(" Brinco dourado ", null, 10, 1, 1, 0)));
        Assert.Contains("\"Nome\":\"Brinco dourado\"", System.Text.Json.JsonSerializer.Serialize(criado.Value));

        // Mantendo a foto antiga: salva. Trocando por outra enorme: recusa.
        Assert.IsType<OkObjectResult>(await produtos.Atualizar(1, antigo.Id, new AtualizarProdutoRequest("Pulseira prata", null, 12, 1, 1, 0, grande)));
        Assert.IsType<BadRequestObjectResult>(await produtos.Atualizar(1, antigo.Id, new AtualizarProdutoRequest("Pulseira prata", null, 12, 1, 1, 0, grande + "B")));
        Assert.IsType<BadRequestObjectResult>(await produtos.Criar(1, new CriarProdutoRequest("Outro", null, 10, 1, 1, 0, "javascript:alert(1)")));
    }

    [Fact]
    public void Resto_em_dinheiro_vence_em_7_dias_sem_data_informada()
    {
        var vence = RegrasDaVenda.VencimentoDoResto(null);
        Assert.Equal(DateTime.UtcNow.AddHours(-3).Date.AddDays(7), vence.Date);
        Assert.Equal(new DateTime(2027, 1, 10), RegrasDaVenda.VencimentoDoResto(new DateTime(2027, 1, 10)).Date);
    }

    [Fact]
    public async Task Servico_e_agendamento_nao_aceitam_duracao_absurda_nem_valor_negativo()
    {
        var (db, _, _, _) = await Cenario();
        foreach (var m in new[] { Modulo.Agenda, Modulo.Servicos })
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = 1, Modulo = m, Habilitado = true });
        var cliente = new Cliente { EmpresaId = 1, Nome = "Bia" };
        db.Clientes.Add(cliente);
        await db.SaveChangesAsync();

        var servicos = new ServicosController(db) { ControllerContext = Dona() };
        Assert.IsType<BadRequestObjectResult>(await servicos.Criar(1, new CriarServicoRequest("Corte", 100000, 50)));
        Assert.IsType<OkObjectResult>(await servicos.Criar(1, new CriarServicoRequest("Progressiva", 480, 300)));

        var agenda = new AgendamentosController(db) { ControllerContext = Dona() };
        var amanha = DateTime.UtcNow.Date.AddDays(1);
        Assert.Contains("negativo", Mensagem(await agenda.Criar(1, new CriarAgendamentoRequest(cliente.Id, null, "Corte", amanha, "10:00", 60, -50))));
        Assert.Contains("12 horas", Mensagem(await agenda.Criar(1, new CriarAgendamentoRequest(cliente.Id, null, "Corte", amanha, "10:00", 5000, 50))));
    }
}
