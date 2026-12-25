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
using Xunit;

namespace NexoGestao.Tests;

// Combo: produto com preço fechado (ex.: Saquinho + 2 Jesus + Folha por R$ 25) que, na venda, baixa o estoque
// de cada item de dentro. A baixa pela venda e pela comanda (travas do Postgres) é conferida no roteiro E2E.
public class CombosTests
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

    private record Loja(AppDbContext Db, int Saquinho, int Jesus, int Folha, int OutraLoja);

    private static async Task<Loja> Lojinha()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Lojinha" }, new Empresa { Id = 2, Nome = "Outra" });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { UsuarioId = "dona1", EmpresaId = 1, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "dona2", EmpresaId = 2, Papel = PapelUsuario.Dono });
        var saquinho = new Produto { EmpresaId = 1, Nome = "Saquinho", Preco = 1.5m, Estoque = 90 };
        var jesus = new Produto { EmpresaId = 1, Nome = "Jesus", Preco = 15m, Custo = 4.99m, Estoque = 20 };
        var folha = new Produto { EmpresaId = 1, Nome = "Folha", Preco = 1.8m, Estoque = 10 };
        var deOutra = new Produto { EmpresaId = 2, Nome = "Da outra loja", Preco = 1m, Estoque = 5 };
        db.Produtos.AddRange(saquinho, jesus, folha, deOutra);
        await db.SaveChangesAsync();
        return new Loja(db, saquinho.Id, jesus.Id, folha.Id, deOutra.Id);
    }

    private static ProdutosController Produtos(AppDbContext db, string usuario = "dona1") => new(db) { ControllerContext = Usuario(usuario) };

    private static JsonElement Json(object? valor) => JsonSerializer.SerializeToElement(valor);

    private static CriarProdutoRequest Combo(string nome, decimal preco, params ItemComboRequest[] itens) =>
        new(nome, "Combos", preco, 0m, 50, 0, ItensCombo: itens.ToList());

    private static async Task<int> CriarCombo(Loja l, string nome, decimal preco, params ItemComboRequest[] itens)
    {
        var r = Assert.IsType<OkObjectResult>(await Produtos(l.Db).Criar(1, Combo(nome, preco, itens)));
        return Json(r.Value).GetProperty("Id").GetInt32();
    }

    private static async Task<JsonElement> NaLista(AppDbContext db, int id)
    {
        var lista = Json(Assert.IsType<OkObjectResult>(await Produtos(db).Listar(1)).Value);
        return lista.EnumerateArray().Single(p => p.GetProperty("Id").GetInt32() == id);
    }

    [Fact]
    public void Combo_vira_os_itens_de_dentro_vezes_a_quantidade_e_soma_repetidos()
    {
        var combos = new Dictionary<int, List<(int ProdutoId, int Quantidade)>>
        {
            [100] = new() { (1, 1), (2, 2), (3, 1) }, // saquinho + 2 Jesus + folha
        };
        var baixas = Combos.BaixasDeEstoque(new[] { (100, 2), (2, 1) }, combos);

        Assert.Equal(new[] { (1, 2), (2, 5), (3, 2) }, baixas);
    }

    [Fact]
    public void Disponivel_e_o_item_que_acaba_primeiro()
    {
        Assert.Equal(10, Combos.Disponivel(new[] { (90, 1), (20, 2), (10, 1) }));
        Assert.Equal(0, Combos.Disponivel(new[] { (90, 1), (1, 2) }));
        Assert.Equal(0, Combos.Disponivel(new[] { (-3, 1) }));
        Assert.Equal(0, Combos.Disponivel(Array.Empty<(int, int)>()));
    }

    [Fact]
    public async Task Cadastra_combo_com_preco_fechado_e_estoque_calculado_dos_itens()
    {
        var l = await Lojinha();
        var id = await CriarCombo(l, "Combo 2 Jesus", 25m, new(l.Saquinho, 1), new(l.Jesus, 2), new(l.Folha, 1));

        var combo = await NaLista(l.Db, id);
        Assert.True(combo.GetProperty("EhCombo").GetBoolean());
        Assert.Equal(25m, combo.GetProperty("Preco").GetDecimal());
        // 90 saquinhos, 20 Jesus (2 por combo = 10), 10 folhas: dá pra montar 10.
        Assert.Equal(10, combo.GetProperty("Estoque").GetInt32());
        var itens = combo.GetProperty("ItensCombo").EnumerateArray().ToList();
        Assert.Equal(3, itens.Count);
        Assert.Contains(itens, i => i.GetProperty("Nome").GetString() == "Jesus" && i.GetProperty("Quantidade").GetInt32() == 2);

        // O estoque digitado no formulário não vale para combo: quem tem estoque são os itens.
        Assert.Equal(0, (await l.Db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == id)).Estoque);

        var comum = await NaLista(l.Db, l.Jesus);
        Assert.False(comum.GetProperty("EhCombo").GetBoolean());
        Assert.Equal(JsonValueKind.Null, comum.GetProperty("ItensCombo").ValueKind);
    }

    [Fact]
    public async Task Recusa_combo_vazio_repetido_de_outra_loja_ou_combo_dentro_de_combo()
    {
        var l = await Lojinha();
        Assert.IsType<BadRequestObjectResult>(await Produtos(l.Db).Criar(1, Combo("Sem nada", 10m, new ItemComboRequest(l.Jesus, 0))));
        Assert.IsType<BadRequestObjectResult>(await Produtos(l.Db).Criar(1, Combo("Repetido", 10m, new(l.Jesus, 1), new(l.Jesus, 1))));
        Assert.IsType<BadRequestObjectResult>(await Produtos(l.Db).Criar(1, Combo("Outra loja", 10m, new ItemComboRequest(l.OutraLoja, 1))));

        var combo = await CriarCombo(l, "Combo 1 Jesus", 15m, new(l.Saquinho, 1), new(l.Jesus, 1), new(l.Folha, 1));
        Assert.IsType<BadRequestObjectResult>(await Produtos(l.Db).Criar(1, Combo("Combo de combo", 30m, new ItemComboRequest(combo, 1))));

        // Produto que está dentro de um combo não pode virar combo.
        var virar = new AtualizarProdutoRequest("Jesus", null, 15m, 4.99m, 20, 0, ItensCombo: new() { new(l.Folha, 1) });
        Assert.IsType<BadRequestObjectResult>(await Produtos(l.Db).Atualizar(1, l.Jesus, virar));

        Assert.Equal(1, await l.Db.Produtos.IgnoreQueryFilters().CountAsync(p => p.EhCombo));
    }

    [Fact]
    public async Task Editar_troca_os_itens_manter_nao_mexe_e_lista_vazia_desfaz_o_combo()
    {
        var l = await Lojinha();
        var id = await CriarCombo(l, "Combo", 15m, new(l.Saquinho, 1), new(l.Jesus, 1));

        // Tela antiga (ou a foto do Story) não manda itens: o combo continua igual.
        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Atualizar(1, id, new AtualizarProdutoRequest("Combo", null, 16m, 0m, 7, 0)));
        Assert.Equal(2, await l.Db.ItensCombo.IgnoreQueryFilters().CountAsync(i => i.ComboId == id));
        Assert.Equal(0, (await l.Db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == id)).Estoque);

        var trocar = new AtualizarProdutoRequest("Combo", null, 25m, 0m, 0, 0, ItensCombo: new() { new(l.Saquinho, 1), new(l.Jesus, 2), new(l.Folha, 1) });
        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Atualizar(1, id, trocar));
        var itens = await l.Db.ItensCombo.IgnoreQueryFilters().Where(i => i.ComboId == id).ToListAsync();
        Assert.Equal(3, itens.Count);
        Assert.Equal(2, itens.Single(i => i.ProdutoId == l.Jesus).Quantidade);

        var desfazer = new AtualizarProdutoRequest("Combo", null, 25m, 0m, 4, 0, ItensCombo: new());
        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Atualizar(1, id, desfazer));
        var produto = await l.Db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == id);
        Assert.False(produto.EhCombo);
        Assert.Equal(4, produto.Estoque);
        Assert.Equal(0, await l.Db.ItensCombo.IgnoreQueryFilters().CountAsync(i => i.ComboId == id));
    }

    [Fact]
    public async Task Outra_loja_nao_ve_nem_usa_o_combo()
    {
        var l = await Lojinha();
        var id = await CriarCombo(l, "Combo", 15m, new(l.Saquinho, 1), new(l.Jesus, 1));

        var daOutra = Json(Assert.IsType<OkObjectResult>(await Produtos(l.Db, "dona2").Listar(2)).Value);
        Assert.DoesNotContain(daOutra.EnumerateArray(), p => p.GetProperty("Id").GetInt32() == id);
        Assert.IsType<BadRequestObjectResult>(await Produtos(l.Db, "dona2").Criar(2, Combo("Pega o de lá", 1m, new ItemComboRequest(l.Jesus, 1))));
    }

    [Fact]
    public async Task Estoque_para_vender_do_combo_vem_dos_itens()
    {
        var l = await Lojinha();
        var id = await CriarCombo(l, "Combo", 25m, new(l.Saquinho, 1), new(l.Jesus, 2));
        var combo = await l.Db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == id);

        Assert.Equal(10, await Combos.EstoqueParaVenderAsync(l.Db, combo));
        (await l.Db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == l.Jesus)).Estoque = 1;
        await l.Db.SaveChangesAsync();
        Assert.Equal(0, await Combos.EstoqueParaVenderAsync(l.Db, combo));
    }
    [Fact]
    public async Task Custo_do_combo_e_a_soma_dos_itens_e_acompanha_mudanca()
    {
        var l = await Lojinha();
        var saq = await l.Db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == l.Saquinho);
        saq.Custo = 2.5m;
        (await l.Db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == l.Folha)).Custo = 1.8m;
        await l.Db.SaveChangesAsync();

        // Digitou 4,99 (só o Jesus), mas o combo custa saquinho + Jesus + folha.
        var r = await Produtos(l.Db).Criar(1, new CriarProdutoRequest("Kit Jesus", null, 15m, 4.99m, 0, 0,
            ItensCombo: new() { new(l.Saquinho, 1), new(l.Jesus, 1), new(l.Folha, 1) }));
        var id = Json(Assert.IsType<OkObjectResult>(r).Value).GetProperty("Id").GetInt32();
        Assert.Equal(9.29m, (await l.Db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == id)).Custo);
        Assert.Equal(9.29m, (await NaLista(l.Db, id)).GetProperty("Custo").GetDecimal());

        saq.Custo = 3m;
        await l.Db.SaveChangesAsync();
        Assert.Equal(9.79m, (await NaLista(l.Db, id)).GetProperty("Custo").GetDecimal());
    }

    [Fact]
    public async Task Produto_com_estoque_proprio_nao_vira_combo_mas_sem_estoque_vira()
    {
        var l = await Lojinha();
        var virarJesus = new AtualizarProdutoRequest("Jesus", null, 15m, 4.99m, 20, 0, ItensCombo: new() { new(l.Saquinho, 1), new(l.Folha, 1) });
        var erro = Assert.IsType<BadRequestObjectResult>(await Produtos(l.Db).Atualizar(1, l.Jesus, virarJesus));
        Assert.Contains("estoque próprio", Json(erro.Value).GetProperty("mensagem").GetString());
        var jesus = await l.Db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == l.Jesus);
        Assert.False(jesus.EhCombo);
        Assert.Equal(20, jesus.Estoque);

        var vazio = new Produto { EmpresaId = 1, Nome = "Kit", Preco = 15m, Estoque = 0 };
        l.Db.Produtos.Add(vazio);
        await l.Db.SaveChangesAsync();
        var virarKit = new AtualizarProdutoRequest("Kit", null, 15m, 0m, 0, 0, ItensCombo: new() { new(l.Saquinho, 1), new(l.Jesus, 1) });
        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Atualizar(1, vazio.Id, virarKit));
        Assert.True((await l.Db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == vazio.Id)).EhCombo);
    }
    [Fact]
    public void Preco_por_quantidade_usa_o_pacote_maior_e_fecha_os_centavos()
    {
        var faixas = new List<FaixaPreco> { new(2, 25m) };
        Assert.Equal(15m, PrecoPorQuantidade.Total(15m, faixas, 1));
        Assert.Equal(25m, PrecoPorQuantidade.Total(15m, faixas, 2));
        Assert.Equal(40m, PrecoPorQuantidade.Total(15m, faixas, 3));
        Assert.Equal(50m, PrecoPorQuantidade.Total(15m, faixas, 4));
        Assert.Equal(30m, PrecoPorQuantidade.Total(15m, new List<FaixaPreco>(), 2));

        // 3 por R$ 10: as linhas somam 10,00 certinho (2 x 3,33 + 1 x 3,34).
        var linhas = PrecoPorQuantidade.Linhas(4m, new List<FaixaPreco> { new(3, 10m) }, 3);
        Assert.Equal(10m, linhas.Sum(l => l.Quantidade * l.PrecoUnitario));
        Assert.Equal(3, linhas.Sum(l => l.Quantidade));
    }

    [Fact]
    public void Faixas_invalidas_sao_recusadas()
    {
        Assert.NotNull(PrecoPorQuantidade.Sanitizar(new List<FaixaPreco> { new(1, 15m) }).Erro);
        Assert.NotNull(PrecoPorQuantidade.Sanitizar(new List<FaixaPreco> { new(2, 0m) }).Erro);
        Assert.NotNull(PrecoPorQuantidade.Sanitizar(new List<FaixaPreco> { new(2, 25m), new(2, 20m) }).Erro);
        var (erro, json) = PrecoPorQuantidade.Sanitizar(new List<FaixaPreco> { new(3, 35m), new(2, 25m) });
        Assert.Null(erro);
        Assert.Equal(new[] { 2, 3 }, PrecoPorQuantidade.Ler(json).Select(f => f.Quantidade));
        Assert.Null(PrecoPorQuantidade.Sanitizar(null).Json);
    }

    [Fact]
    public async Task Combo_guarda_o_preco_por_quantidade_e_a_lista_devolve()
    {
        var l = await Lojinha();
        var r = await Produtos(l.Db).Criar(1, new CriarProdutoRequest("Kit Jesus", null, 15m, 0m, 0, 0,
            ItensCombo: new() { new(l.Saquinho, 1), new(l.Jesus, 1), new(l.Folha, 1) },
            FaixasPreco: new() { new(2, 25m) }));
        var id = Json(Assert.IsType<OkObjectResult>(r).Value).GetProperty("Id").GetInt32();
        var faixa = Assert.Single((await NaLista(l.Db, id)).GetProperty("FaixasPreco").EnumerateArray());
        Assert.Equal(2, faixa.GetProperty("Quantidade").GetInt32());
        Assert.Equal(25m, faixa.GetProperty("Preco").GetDecimal());

        // Editar sem mandar faixas (tela antiga, foto do Story) mantém; lista vazia apaga.
        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Atualizar(1, id, new AtualizarProdutoRequest("Kit Jesus", null, 15m, 0m, 0, 0)));
        Assert.Single((await NaLista(l.Db, id)).GetProperty("FaixasPreco").EnumerateArray());
        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Atualizar(1, id, new AtualizarProdutoRequest("Kit Jesus", null, 15m, 0m, 0, 0, FaixasPreco: new())));
        Assert.Empty((await NaLista(l.Db, id)).GetProperty("FaixasPreco").EnumerateArray());

        Assert.IsType<BadRequestObjectResult>(await Produtos(l.Db).Atualizar(1, id, new AtualizarProdutoRequest("Kit Jesus", null, 15m, 0m, 0, 0, FaixasPreco: new() { new(1, 10m) })));
    }

    [Fact]
    public async Task Mostrar_itens_do_combo_comeca_ligado_e_a_dona_pode_desligar()
    {
        var l = await Lojinha();
        var id = await CriarCombo(l, "Kit Jesus", 15m, new(l.Saquinho, 1), new(l.Jesus, 1));
        Assert.True((await NaLista(l.Db, id)).GetProperty("MostrarItensCombo").GetBoolean());

        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Atualizar(1, id, new AtualizarProdutoRequest("Kit Jesus", null, 15m, 0m, 0, 0, MostrarItensCombo: false)));
        Assert.False((await NaLista(l.Db, id)).GetProperty("MostrarItensCombo").GetBoolean());

        // Tela que não manda o campo (foto do Story) não muda a escolha.
        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Atualizar(1, id, new AtualizarProdutoRequest("Kit Jesus", null, 15m, 0m, 0, 0)));
        Assert.False((await NaLista(l.Db, id)).GetProperty("MostrarItensCombo").GetBoolean());
    }

    [Fact]
    public async Task Resumo_do_caixa_mostra_o_desconto_dado()
    {
        var l = await Lojinha();
        var caixa = new Caixa { EmpresaId = 1, ValorAbertura = 0 };
        l.Db.Caixas.Add(caixa);
        await l.Db.SaveChangesAsync();
        l.Db.Vendas.Add(new Venda { EmpresaId = 1, FormaPagamento = "PIX", Total = 25m, Desconto = 5m, CaixaId = caixa.Id });
        l.Db.Vendas.Add(new Venda { EmpresaId = 1, FormaPagamento = "PIX", Total = 12.5m, Desconto = 2.5m, CaixaId = caixa.Id });
        await l.Db.SaveChangesAsync();

        var resumo = await NexoGestao.Api.Caixas.CaixaUtil.ResumoAsync(l.Db, caixa);
        Assert.Equal(37.5m, resumo.TotalVendas);
        Assert.Equal(7.5m, resumo.Descontos);
    }

    [Fact]
    public async Task Editar_estoque_soma_so_a_diferenca_e_nao_desfaz_venda_feita_com_a_tela_aberta()
    {
        var l = await Lojinha();
        // A tela abriu com 10 folhas; enquanto isso vendeu 2 (banco foi para 8); a dona deu entrada de 5 (tela: 15).
        var folha = await l.Db.Produtos.IgnoreQueryFilters().FirstAsync(p => p.Id == l.Folha);
        folha.Estoque = 8;
        await l.Db.SaveChangesAsync();

        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Atualizar(1, l.Folha, new AtualizarProdutoRequest("Folha", null, 1.8m, 0m, 15, 0, EstoqueAnterior: 10)));
        Assert.Equal(13, (await l.Db.Produtos.FirstAsync(p => p.Id == l.Folha)).Estoque);

        // Tela antiga, sem EstoqueAnterior: grava o número que veio.
        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Atualizar(1, l.Folha, new AtualizarProdutoRequest("Folha", null, 1.8m, 0m, 30, 0)));
        Assert.Equal(30, (await l.Db.Produtos.FirstAsync(p => p.Id == l.Folha)).Estoque);
    }

    [Fact]
    public async Task Excluir_produto_some_da_lista_mas_nao_sai_se_estiver_dentro_de_combo()
    {
        var l = await Lojinha();
        var combo = await CriarCombo(l, "Kit", 15m, new(l.Jesus, 1), new(l.Saquinho, 1));

        // Jesus está dentro do Kit: não sai, e a mensagem diz qual combo.
        var travado = Assert.IsType<ConflictObjectResult>(await Produtos(l.Db).Excluir(1, l.Jesus));
        Assert.Contains("Kit", JsonSerializer.Serialize(travado.Value));

        // A folha não está em combo: sai da lista e do código de barras, mas continua no banco.
        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Excluir(1, l.Folha));
        var lista = JsonSerializer.Serialize(Assert.IsType<OkObjectResult>(await Produtos(l.Db).Listar(1)).Value);
        Assert.DoesNotContain("\"Folha\"", lista);
        var folha = await l.Db.Produtos.IgnoreQueryFilters().FirstAsync(p => p.Id == l.Folha);
        Assert.True(folha.Excluido);
        Assert.False(folha.Ativo);
        Assert.IsType<NotFoundObjectResult>(await Produtos(l.Db).Excluir(1, l.Folha));

        // Excluído não entra em combo novo; excluindo o combo, o Jesus pode sair.
        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Excluir(1, combo));
        Assert.IsType<OkObjectResult>(await Produtos(l.Db).Excluir(1, l.Jesus));
    }

    [Fact]
    public void Copao_custo_por_ml_e_baixa_abrindo_garrafa()
    {
        // Whisky 1L custando R$ 60: 60 ml custa R$ 3,60.
        Assert.Equal(3.6m, Combos.CustoItem(60m, 1000, 1, 60));
        var garrafa = new Produto { ConteudoMl = 1000, Estoque = 2, EstoqueMl = 100 };
        Combos.BaixarMl(garrafa, 120); // 2 copões: acaba a aberta e abre outra
        Assert.Equal(1, garrafa.Estoque);
        Assert.Equal(980m, garrafa.EstoqueMl);
        Combos.DevolverMl(garrafa, 120);
        Assert.Equal(2, garrafa.Estoque);
        Assert.Equal(100m, garrafa.EstoqueMl);
    }

    [Fact]
    public async Task Copao_sem_conteudo_da_garrafa_nao_cadastra()
    {
        var l = await Lojinha();
        var r = await Produtos(l.Db).Criar(1, new CriarProdutoRequest("Copão", null, 20m, 0m, 0, 0,
            ItensCombo: new() { new(l.Jesus, 1, Ml: 60) }));
        Assert.IsType<BadRequestObjectResult>(r);
    }
}
