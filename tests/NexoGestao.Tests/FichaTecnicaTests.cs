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
using NexoGestao.Api.Vendas;
using Xunit;

namespace NexoGestao.Tests;

// Ficha técnica do depósito: o copão de whisky baixa copo, whisky (ml), energético e gelo (un ou g),
// grava cada saída no kardex e o cancelamento devolve exatamente o que saiu (mesmo se a ficha mudou depois).
// A baixa com as travas do Postgres na venda/comanda é conferida no roteiro E2E (tools/qa/deposito-ficha-tecnica.mjs).
public class FichaTecnicaTests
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

    private static JsonElement Json(object? valor) => JsonSerializer.SerializeToElement(valor);

    private record Deposito(AppDbContext Db, Produto Copo, Produto Whisky, Produto Energetico, Produto Gelo, Produto Copao, Produto DaOutra);

    private static async Task<Deposito> Cenario()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Depósito" }, new Empresa { Id = 2, Nome = "Outra" });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "dona2", EmpresaId = 2, Papel = PapelUsuario.Dono });
        var copo = new Produto { EmpresaId = 1, Nome = "Copo 700 ml", Preco = 1, Custo = 0.5m, Estoque = 50, EstoqueMinimo = 10 };
        var whisky = new Produto { EmpresaId = 1, Nome = "Whisky", Preco = 120, Custo = 80, Estoque = 2, EstoqueMinimo = 1, ConteudoMl = 1000, UnidadeMedida = UnidadesMedida.Ml };
        var energetico = new Produto { EmpresaId = 1, Nome = "Energético", Preco = 10, Custo = 6, Estoque = 24 };
        var gelo = new Produto { EmpresaId = 1, Nome = "Gelo a granel", Preco = 15, Custo = 10, Estoque = 1, ConteudoMl = 5000, UnidadeMedida = UnidadesMedida.Grama };
        var copao = new Produto { EmpresaId = 1, Nome = "Copão de whisky", Preco = 35, EhCombo = true };
        var daOutra = new Produto { EmpresaId = 2, Nome = "Da outra loja", Preco = 1, Estoque = 5 };
        db.Produtos.AddRange(copo, whisky, energetico, gelo, copao, daOutra);
        await db.SaveChangesAsync();
        db.ItensCombo.AddRange(
            new ItemCombo { EmpresaId = 1, ComboId = copao.Id, ProdutoId = copo.Id, Quantidade = 1 },
            new ItemCombo { EmpresaId = 1, ComboId = copao.Id, ProdutoId = whisky.Id, Quantidade = 1, Ml = 100 },
            new ItemCombo { EmpresaId = 1, ComboId = copao.Id, ProdutoId = energetico.Id, Quantidade = 1 },
            new ItemCombo { EmpresaId = 1, ComboId = copao.Id, ProdutoId = gelo.Id, Quantidade = 1, Ml = 300 });
        await db.SaveChangesAsync();
        db.EmpresaAtualId = 1;
        return new Deposito(db, copo, whisky, energetico, gelo, copao, daOutra);
    }

    [Fact]
    public async Task Copao_vira_uma_linha_por_insumo_com_whisky_em_ml_e_gelo_em_gramas()
    {
        var d = await Cenario();
        var ids = new[] { d.Copao.Id };
        var combos = await Combos.CarregarAsync(d.Db, ids);
        var combosMl = await Combos.CarregarMlAsync(d.Db, ids);

        var linhas = Kardex.LinhasDaVenda(new[] { (d.Copao.Id, 2) }, combos, combosMl);

        Assert.Contains((d.Copo.Id, 2, 0, (int?)d.Copao.Id), linhas);
        Assert.Contains((d.Energetico.Id, 2, 0, (int?)d.Copao.Id), linhas);
        Assert.Contains((d.Whisky.Id, 0, 200, (int?)d.Copao.Id), linhas);
        Assert.Contains((d.Gelo.Id, 0, 600, (int?)d.Copao.Id), linhas);
    }

    [Fact]
    public void Produto_comum_vendido_sozinho_nao_tem_produto_vendido_e_soma_com_o_do_copao_sem_origem_unica()
    {
        var combos = new Dictionary<int, List<(int, int)>> { [100] = new() { (1, 1) } };
        var combosMl = new Dictionary<int, List<(int, int)>>();

        var linhas = Kardex.LinhasDaVenda(new[] { (100, 1), (1, 2) }, combos, combosMl);

        Assert.Equal(new[] { (1, 3, 0, (int?)null) }, linhas);
    }

    [Fact]
    public void Gramas_baixam_abrindo_saco_como_a_garrafa_em_ml()
    {
        var gelo = new Produto { Estoque = 1, ConteudoMl = 5000, UnidadeMedida = UnidadesMedida.Grama };

        Combos.BaixarMl(gelo, 300);

        Assert.Equal(0, gelo.Estoque);
        Assert.Equal(4700, gelo.EstoqueMl);
        Assert.Equal("g", Kardex.Unidade(gelo));
        Assert.Equal(4700, Kardex.Saldo(gelo));
    }

    [Fact]
    public async Task Cancelar_venda_devolve_pelo_kardex_mesmo_com_a_ficha_mudada_depois()
    {
        var d = await Cenario();
        // A venda de 1 copão já tinha baixado e gravado o kardex.
        var venda = new Venda { EmpresaId = 1, Total = 35, FormaPagamento = "PIX" };
        venda.Itens.Add(new ItemVenda { ProdutoId = d.Copao.Id, Quantidade = 1, PrecoUnitario = 35 });
        d.Db.Vendas.Add(venda);
        d.Copo.Estoque = 49;
        d.Energetico.Estoque = 23;
        Combos.BaixarMl(d.Whisky, 100);
        Combos.BaixarMl(d.Gelo, 300);
        await d.Db.SaveChangesAsync();
        var combos = await Combos.CarregarAsync(d.Db, new[] { d.Copao.Id });
        var combosMl = await Combos.CarregarMlAsync(d.Db, new[] { d.Copao.Id });
        await Kardex.RegistrarAsync(d.Db, 1, TiposMovimentacao.Venda, -1, Kardex.LinhasDaVenda(new[] { (d.Copao.Id, 1) }, combos, combosMl), venda, "dona");
        await d.Db.SaveChangesAsync();
        Assert.Equal(-100, d.Db.MovimentacoesEstoque.Single(m => m.ProdutoId == d.Whisky.Id).Quantidade);
        Assert.Equal(1900, d.Db.MovimentacoesEstoque.Single(m => m.ProdutoId == d.Whisky.Id).SaldoDepois);

        // Depois a dona virou o copão em dose dupla (200 ml). O cancelamento devolve os 100 ml que saíram, não 200.
        d.Db.ItensCombo.Single(i => i.ProdutoId == d.Whisky.Id).Ml = 200;
        await d.Db.SaveChangesAsync();

        var vendas = new VendasController(d.Db) { ControllerContext = Usuario("dona") };
        Assert.IsType<OkObjectResult>(await vendas.Cancelar(1, venda.Id));

        Assert.Equal(50, d.Copo.Estoque);
        Assert.Equal(24, d.Energetico.Estoque);
        Assert.Equal(2000, Combos.MlDisponivel(d.Whisky));
        Assert.Equal(5000, Combos.MlDisponivel(d.Gelo));
        var estornos = d.Db.MovimentacoesEstoque.Where(m => m.Tipo == TiposMovimentacao.Estorno).ToList();
        Assert.Equal(4, estornos.Count);
        Assert.Equal(100, estornos.Single(m => m.ProdutoId == d.Whisky.Id).Quantidade);
        Assert.All(estornos, m => Assert.Equal(venda.Id, m.VendaId));
    }

    [Fact]
    public async Task Cadastro_aceita_gelo_em_gramas_e_recusa_unidade_sem_conteudo()
    {
        var d = await Cenario();
        var produtos = new ProdutosController(d.Db) { ControllerContext = Usuario("dona") };

        var semConteudo = await produtos.Criar(1, new CriarProdutoRequest("Gelo coco", "Gelo", 5, 2, 10, 0, UnidadeMedida: "g"));
        Assert.IsType<BadRequestObjectResult>(semConteudo);
        var unidadeErrada = await produtos.Criar(1, new CriarProdutoRequest("Gelo kg", "Gelo", 5, 2, 10, 0, ConteudoMl: 5000, UnidadeMedida: "kg"));
        Assert.IsType<BadRequestObjectResult>(unidadeErrada);

        var ok = Assert.IsType<OkObjectResult>(await produtos.Criar(1, new CriarProdutoRequest("Saco de gelo 5 kg", "Gelo", 15, 10, 3, 1, ConteudoMl: 5000, UnidadeMedida: "g")));
        var id = Json(ok.Value).GetProperty("Id").GetInt32();
        var lista = Json(Assert.IsType<OkObjectResult>(await produtos.Listar(1)).Value);
        var gelo = lista.EnumerateArray().Single(p => p.GetProperty("Id").GetInt32() == id);
        Assert.Equal("g", gelo.GetProperty("UnidadeMedida").GetString());
        // O estoque do cadastro (3 sacos = 15000 g) já abre o kardex.
        var inicial = d.Db.MovimentacoesEstoque.Single(m => m.ProdutoId == id);
        Assert.Equal(15000, inicial.Quantidade);
        Assert.Equal("g", inicial.Unidade);
    }

    [Fact]
    public async Task Tela_antiga_sem_unidade_continua_em_ml_quando_tem_conteudo()
    {
        Assert.Equal((null, "ml"), ProdutosController.ResolverUnidade(null, 1000, "un"));
        Assert.Equal((null, "g"), ProdutosController.ResolverUnidade(null, 5000, "g"));
        Assert.Equal((null, "un"), ProdutosController.ResolverUnidade(null, 0, "ml"));
        Assert.NotNull(ProdutosController.ResolverUnidade("un", 1000, null).Erro);
        await Task.CompletedTask;
    }

    [Fact]
    public async Task Ajuste_no_cadastro_grava_no_kardex_e_kardex_nao_mostra_produto_de_outra_loja()
    {
        var d = await Cenario();
        var produtos = new ProdutosController(d.Db) { ControllerContext = Usuario("dona") };
        var r = await produtos.Atualizar(1, d.Copo.Id, new AtualizarProdutoRequest("Copo 700 ml", null, 1, 0.5m, 60, 10, EstoqueAnterior: 50));
        Assert.IsType<OkObjectResult>(r);

        var kardex = Json(Assert.IsType<OkObjectResult>(await produtos.FichaKardex(1, d.Copo.Id)).Value);
        var linha = kardex.GetProperty("linhas").EnumerateArray().Single();
        Assert.Equal("ajuste", linha.GetProperty("Tipo").GetString());
        Assert.Equal(10, linha.GetProperty("Quantidade").GetDecimal());
        Assert.Equal(60, linha.GetProperty("SaldoDepois").GetDecimal());

        Assert.IsType<NotFoundObjectResult>(await produtos.FichaKardex(1, d.DaOutra.Id));
        var deOutraDona = new ProdutosController(d.Db) { ControllerContext = Usuario("dona2") };
        Assert.IsType<NotFoundObjectResult>(await deOutraDona.FichaKardex(2, d.Copo.Id));
    }

    [Fact]
    public async Task Estoque_baixo_avisa_o_insumo_no_minimo_com_o_que_resta()
    {
        var d = await Cenario();
        Combos.BaixarMl(d.Whisky, 1100); // sobra 900 ml, mínimo é 1 garrafa
        await d.Db.SaveChangesAsync();

        var aviso = await Kardex.EstoqueBaixoAsync(d.Db, new[] { d.Whisky.Id, d.Copo.Id, d.Energetico.Id });

        Assert.Equal(new[] { "Whisky (restam 900 ml)" }, aviso);
    }
}
