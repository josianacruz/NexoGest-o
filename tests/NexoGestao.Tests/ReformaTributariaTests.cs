using System.Security.Claims;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Fiscal;
using NexoGestao.Api.Fiscal.Reforma;
using NexoGestao.Api.Produtos;
using Xunit;

namespace NexoGestao.Tests;

// Reforma tributária (IBS/CBS) e NCM: tabelas oficiais, cálculo, conferência antes da nota, planilha do contador
// e, principalmente, que uma loja nunca lê nem muda os dados fiscais de outra.
public class ReformaTributariaTests
{
    // Pedaço do arquivo oficial do Siscomex, no mesmo formato (degraus "- " e "-- ").
    private const string NcmJson = """
    {
      "Data_Ultima_Atualizacao_NCM": "Vigente em 31/12/2026",
      "Ato": "Resolução Gecex nº 948/2026",
      "Nomenclaturas": [
        { "Codigo": "22", "Descricao": "Bebidas, líquidos alcoólicos e vinagres.", "Data_Inicio": "01/04/2022", "Data_Fim": "31/12/9999" },
        { "Codigo": "22.02", "Descricao": "Águas, incluindo as águas minerais e as águas gaseificadas, adicionadas de açúcar ou de outros edulcorantes ou aromatizadas, e outras bebidas não alcoólicas.", "Data_Inicio": "01/04/2022", "Data_Fim": "31/12/9999" },
        { "Codigo": "2202.10.00", "Descricao": "- Águas, incluindo as águas minerais e as águas gaseificadas, adicionadas de açúcar ou de outros edulcorantes ou aromatizadas", "Data_Inicio": "01/04/2022", "Data_Fim": "31/12/9999" },
        { "Codigo": "22.03", "Descricao": "Cervejas de malte.", "Data_Inicio": "01/04/2022", "Data_Fim": "31/12/9999" },
        { "Codigo": "2203.00.00", "Descricao": "Cervejas de malte.", "Data_Inicio": "01/04/2022", "Data_Fim": "31/12/9999" },
        { "Codigo": "22.08", "Descricao": "Álcool etílico não desnaturado; aguardentes, licores e outras bebidas espirituosas.", "Data_Inicio": "01/04/2022", "Data_Fim": "31/12/9999" },
        { "Codigo": "2208.30", "Descricao": "- Uísques", "Data_Inicio": "01/04/2022", "Data_Fim": "31/12/9999" },
        { "Codigo": "2208.30.20", "Descricao": "-- Em recipientes de capacidade inferior ou igual a 2 l", "Data_Inicio": "01/04/2022", "Data_Fim": "31/12/9999" },
        { "Codigo": "09", "Descricao": "Café, chá, mate e especiarias.", "Data_Inicio": "01/04/2022", "Data_Fim": "31/12/9999" },
        { "Codigo": "09.01", "Descricao": "Café, mesmo torrado ou descafeinado.", "Data_Inicio": "01/04/2022", "Data_Fim": "31/12/9999" },
        { "Codigo": "0901.21.00", "Descricao": "-- Não descafeinado", "Data_Inicio": "01/04/2022", "Data_Fim": "31/12/9999" },
        { "Codigo": "0901.90.00", "Descricao": "- Outros", "Data_Inicio": "01/04/2022", "Data_Fim": "31/12/2025" }
      ]
    }
    """;

    private static readonly DateOnly Dia2027 = new(2027, 1, 10);
    private static readonly DateOnly DiaDepoisDeMarco = new(2027, 3, 2);

    // ---------- tabelas oficiais ----------

    [Fact]
    public void Tabela_de_cclasstrib_tem_o_cst_nos_3_primeiros_numeros()
    {
        Assert.True(TabelaClassTrib.Todos.Count > 150);
        Assert.All(TabelaClassTrib.Todos, c => Assert.Equal(c.Codigo[..3], c.Cst));
        Assert.All(TabelaClassTrib.Todos, c => Assert.NotNull(TabelaClassTrib.NomeDoCst(c.Cst)));
        Assert.Equal(TabelaClassTrib.Todos.Count, TabelaClassTrib.Todos.Select(c => c.Codigo).Distinct().Count());
        Assert.True(TabelaClassTrib.Combina("000", "000001"));
        Assert.False(TabelaClassTrib.Combina("200", "000001"));
        Assert.False(TabelaClassTrib.Combina("000", "999999"));
        Assert.Contains(TabelaClassTrib.Buscar("bares restaurantes"), c => c.Codigo == "200047");
        Assert.Contains(TabelaClassTrib.Buscar("alimentação humana"), c => c.Codigo == "200003");
        Assert.All(TabelaClassTrib.Buscar("200"), c => Assert.StartsWith("200", c.Codigo));
    }

    [Fact]
    public void Aliquotas_de_2027_e_calculo_com_reducao()
    {
        var a = AliquotasReforma.DoAno(2027);
        Assert.Equal(10.4m, a.Cbs);
        Assert.Equal(0.1m, a.Ibs);

        var cheio = CalculoIbsCbs.Calcular(100m, TabelaClassTrib.Achar("000001"), a)!;
        Assert.Equal(10.40m, cheio.VCbs);
        Assert.Equal(0.05m, cheio.VIbsUf);
        Assert.Equal(0.05m, cheio.VIbsMun);
        Assert.Equal(0.10m, cheio.VIbs);

        var reduzido = CalculoIbsCbs.Calcular(100m, TabelaClassTrib.Achar("200034"), a)!; // 60% de redução
        Assert.Equal(4.16m, reduzido.VCbs);

        var cesta = CalculoIbsCbs.Calcular(100m, TabelaClassTrib.Achar("200003"), a)!; // alíquota zero
        Assert.Equal(0m, cesta.VCbs + cesta.VIbs);

        Assert.Null(CalculoIbsCbs.Calcular(100m, TabelaClassTrib.Achar("200009"), a)); // % depende de regra: contador
    }

    [Fact]
    public void Le_o_arquivo_do_siscomex_com_a_descricao_completa()
    {
        var arquivo = LeitorNcm.Ler(JsonDocument.Parse(NcmJson));
        Assert.Equal("Vigente em 31/12/2026", arquivo.Vigencia);
        Assert.Equal(5, arquivo.Itens.Count); // só os de 8 números
        var uisque = arquivo.Itens.Single(i => i.Codigo == "22083020");
        Assert.Equal("Em recipientes de capacidade inferior ou igual a 2 l", uisque.DescricaoItem);
        Assert.Contains("Uísques", uisque.Descricao);
        Assert.StartsWith("Bebidas", uisque.Descricao);
        Assert.Equal(new DateOnly(2025, 12, 31), arquivo.Itens.Single(i => i.Codigo == "09019000").Fim);
    }

    // ---------- lojas de teste ----------

    private sealed class Ambiente
    {
        public required string Nome { get; init; }
        public required IServiceProvider Servicos { get; init; }
        public AppDbContext NovoDb() => Servicos.CreateScope().ServiceProvider.GetRequiredService<AppDbContext>();
        public CatalogoNcm Catalogo => Servicos.GetRequiredService<CatalogoNcm>();
        public ConferenciaFiscal Conferencia => new(Catalogo);
    }

    private static async Task<Ambiente> Montar(bool comTabela = true)
    {
        var nome = Guid.NewGuid().ToString();
        var servicos = new ServiceCollection()
            .AddDbContext<AppDbContext>(o => o.UseInMemoryDatabase(nome))
            .AddSingleton<CatalogoNcm>()
            .AddLogging()
            .BuildServiceProvider();
        var amb = new Ambiente { Nome = nome, Servicos = servicos };
        var db = amb.NovoDb();
        db.Empresas.AddRange(
            new Empresa { Id = 1, Nome = "Depósito da Jô", TipoNegocio = TipoNegocio.Comercio },
            new Empresa { Id = 2, Nome = "Outra loja", TipoNegocio = TipoNegocio.Comercio });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { UsuarioId = "dona1", EmpresaId = 1, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "caixa1", EmpresaId = 1, Papel = PapelUsuario.Caixa },
            new MembroEmpresa { UsuarioId = "dona2", EmpresaId = 2, Papel = PapelUsuario.Dono });
        db.ModulosEmpresa.AddRange(
            new ModuloEmpresa { EmpresaId = 1, Modulo = Modulo.Produtos, Habilitado = true },
            new ModuloEmpresa { EmpresaId = 1, Modulo = Modulo.Vendas, Habilitado = true },
            new ModuloEmpresa { EmpresaId = 2, Modulo = Modulo.Produtos, Habilitado = true });
        db.Produtos.AddRange(
            new Produto { Id = 1, EmpresaId = 1, Nome = "Cerveja lata", Preco = 5m, Ncm = "22030000", Cest = "0302100" },
            new Produto { Id = 2, EmpresaId = 1, Nome = "Café torrado", Preco = 20m, Ncm = "09019000" }, // NCM vencido
            new Produto { Id = 3, EmpresaId = 1, Nome = "Cerveja long neck", Preco = 8m, Ncm = "09012100" }, // NCM de café
            new Produto { Id = 4, EmpresaId = 1, Nome = "Sem NCM", Preco = 3m },
            new Produto { Id = 5, EmpresaId = 1, Nome = "Código inventado", Preco = 3m, Ncm = "12345678" },
            new Produto { Id = 20, EmpresaId = 2, Nome = "Cerveja da outra loja", Preco = 6m, Ncm = "22030000", CstIbsCbs = "000", CClassTrib = "000001" });
        db.ConfiguracoesFiscais.AddRange(
            new ConfiguracaoFiscal { EmpresaId = 1, RegimeTributario = "LucroPresumido" },
            new ConfiguracaoFiscal { EmpresaId = 2, RegimeTributario = "SimplesNacional", CAtivSN = "01", AliquotaIbsSimples = 0.5m, AliquotaCbsSimples = 1.2m });
        await db.SaveChangesAsync();
        if (comTabela)
        {
            var atualizador = new AtualizadorNcm(new HttpClient(), servicos.GetRequiredService<IServiceScopeFactory>(), amb.Catalogo,
                servicos.GetRequiredService<Microsoft.Extensions.Logging.ILogger<AtualizadorNcm>>());
            var (ok, _) = await atualizador.GravarAsync(LeitorNcm.Ler(JsonDocument.Parse(NcmJson)), CancellationToken.None, minimo: 1);
            Assert.True(ok);
        }
        return amb;
    }

    private static ControllerContext Como(string usuario) => new()
    {
        HttpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, usuario) }, "teste")),
            RequestServices = new ServiceCollection().AddSingleton<IConfiguration>(new ConfigurationBuilder().Build()).BuildServiceProvider(),
        },
    };

    private static ReformaController Reforma(Ambiente amb, string usuario, AppDbContext? db = null) =>
        new(db ?? amb.NovoDb(), amb.Conferencia, amb.Catalogo) { ControllerContext = Como(usuario) };

    private static JsonElement Json(IActionResult r) =>
        JsonDocument.Parse(JsonSerializer.Serialize(((ObjectResult)r).Value, new JsonSerializerOptions(JsonSerializerDefaults.Web))).RootElement;

    // ---------- busca de NCM ----------

    [Fact]
    public async Task Busca_de_ncm_pelo_nome_e_pelo_codigo_so_traz_os_que_valem()
    {
        var amb = await Montar();
        var cerveja = await amb.Catalogo.BuscarAsync("cervejas");
        Assert.Equal("22030000", cerveja[0].Codigo);
        Assert.Equal("2203.00.00", cerveja[0].Formatado);
        Assert.Contains(await amb.Catalogo.BuscarAsync("2208"), n => n.Codigo == "22083020");
        Assert.Contains(await amb.Catalogo.BuscarAsync("uisque"), n => n.Codigo == "22083020"); // sem acento também acha
        var cafe = await amb.Catalogo.BuscarAsync("café");
        Assert.DoesNotContain(cafe, n => n.Codigo == "09019000"); // vencido não aparece
    }

    // ---------- conferência ----------

    [Fact]
    public async Task Confere_ncm_cest_e_codigos_da_reforma_em_portugues_simples()
    {
        var amb = await Montar();
        var db = amb.NovoDb();
        db.EmpresaAtualId = 1;
        var cfg = await db.ConfiguracoesFiscais.SingleAsync(c => c.EmpresaId == 1);
        var p = await db.Produtos.ToDictionaryAsync(x => x.Id);

        var ok = await amb.Conferencia.ConferirAsync(p[1], cfg, Dia2027);
        Assert.DoesNotContain(ok.Avisos, a => a.Campo == "ncm");
        Assert.Contains(ok.Avisos, a => a.Campo == "cclasstrib" && a.Nivel == NivelAviso.Erro); // Lucro Presumido já exige

        Assert.Contains((await amb.Conferencia.ConferirAsync(p[2], cfg, Dia2027)).Avisos, a => a.Campo == "ncm" && a.Texto.Contains("não vale mais"));
        Assert.Contains((await amb.Conferencia.ConferirAsync(p[3], cfg, Dia2027)).Avisos, a => a.Campo == "ncm" && a.Nivel == NivelAviso.Atencao && a.Texto.Contains("não parece"));
        Assert.Contains((await amb.Conferencia.ConferirAsync(p[4], cfg, Dia2027)).Avisos, a => a.Campo == "ncm" && a.Texto.Contains("sem NCM"));
        Assert.Contains((await amb.Conferencia.ConferirAsync(p[5], cfg, Dia2027)).Avisos, a => a.Campo == "ncm" && a.Texto.Contains("não existe"));

        // Padrão da loja vale para quem não tem código próprio.
        cfg.CstIbsCbsPadrao = "000";
        cfg.CClassTribPadrao = "000001";
        var comPadrao = await amb.Conferencia.ConferirAsync(p[1], cfg, Dia2027);
        Assert.True(comPadrao.UsaPadraoDaLoja);
        Assert.True(comPadrao.Pronto);
        Assert.Empty(comPadrao.Avisos);
    }

    [Fact]
    public async Task Simples_avisa_antes_de_marco_e_exige_depois_e_mei_nao_precisa()
    {
        var amb = await Montar();
        var produto = new Produto { Id = 99, EmpresaId = 1, Nome = "Cerveja lata", Ncm = "22030000", Cest = "0302100" };
        var simples = new ConfiguracaoFiscal { EmpresaId = 1, RegimeTributario = "SimplesNacional" };
        Assert.Contains((await amb.Conferencia.ConferirAsync(produto, simples, Dia2027)).Avisos, a => a.Campo == "cclasstrib" && a.Nivel == NivelAviso.Atencao);
        Assert.Contains((await amb.Conferencia.ConferirAsync(produto, simples, DiaDepoisDeMarco)).Avisos, a => a.Campo == "cclasstrib" && a.Nivel == NivelAviso.Erro);
        var mei = new ConfiguracaoFiscal { EmpresaId = 1, RegimeTributario = "Mei" };
        Assert.DoesNotContain((await amb.Conferencia.ConferirAsync(produto, mei, DiaDepoisDeMarco)).Avisos, a => a.Campo == "cclasstrib");
        Assert.Contains(ConferenciaFiscal.ConferirLoja(simples, Dia2027), a => a.Campo == "cativsn");
    }

    // ---------- separação entre lojas ----------

    [Fact]
    public async Task Uma_loja_nao_le_nem_muda_dados_fiscais_de_outra()
    {
        var amb = await Montar();

        // A dona da loja 2 não abre o painel nem baixa a planilha da loja 1.
        Assert.IsType<ForbidResult>(await Reforma(amb, "dona2").Painel(1, CancellationToken.None));
        Assert.IsType<ForbidResult>(await Reforma(amb, "dona2").Planilha(1, CancellationToken.None));
        Assert.IsType<ForbidResult>(await Reforma(amb, "dona2").ConferirProduto(1, 1, CancellationToken.None));
        Assert.IsType<ForbidResult>(await Reforma(amb, "dona2").SalvarPadrao(1, new PadraoReformaRequest("000", "000001", null, null, null, null), CancellationToken.None));
        // O caixa também não (cadastro fiscal é da dona).
        Assert.IsType<ForbidResult>(await Reforma(amb, "caixa1").Painel(1, CancellationToken.None));

        // Pela própria loja, mandando ids da outra: nada muda lá.
        var lote = Json(await Reforma(amb, "dona2").AplicarEmLote(2, new LoteReformaRequest("200", "200047", ProdutoIds: new() { 1, 2, 3 }), CancellationToken.None));
        Assert.Equal(0, lote.GetProperty("alterados").GetInt32());
        var planilha = "Codigo;NCM;CST IBS/CBS;cClassTrib\n1;22030000;200;200047\n";
        var import = Json(await Reforma(amb, "dona2").ImportarPlanilha(2, new PlanilhaReformaRequest(planilha), CancellationToken.None));
        Assert.Equal(0, import.GetProperty("alterados").GetInt32());
        Assert.Contains("não encontrado", import.GetProperty("erros")[0].GetString());

        // O padrão da loja 2 fica só na loja 2.
        Assert.IsType<OkObjectResult>(await Reforma(amb, "dona2").SalvarPadrao(2, new PadraoReformaRequest(null, "200047", "01", false, 0.5m, 1.2m), CancellationToken.None));
        var db = amb.NovoDb();
        Assert.Null((await db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == 1)).CClassTrib);
        Assert.Null((await db.ConfiguracoesFiscais.SingleAsync(c => c.EmpresaId == 1)).CClassTribPadrao);
        Assert.Equal("200047", (await db.ConfiguracoesFiscais.SingleAsync(c => c.EmpresaId == 2)).CClassTribPadrao);

        // E o painel da loja 2 só lista produto da loja 2.
        var painel = Json(await Reforma(amb, "dona2").Painel(2, CancellationToken.None));
        Assert.Equal(1, painel.GetProperty("resumo").GetProperty("total").GetInt32());
        Assert.DoesNotContain("Cerveja lata", painel.GetRawText());
    }

    // ---------- painel, lote e planilha ----------

    [Fact]
    public async Task Painel_lote_e_planilha_do_contador()
    {
        var amb = await Montar();
        var painel = Json(await Reforma(amb, "dona1").Painel(1, CancellationToken.None));
        Assert.Equal(5, painel.GetProperty("resumo").GetProperty("total").GetInt32());
        Assert.Equal(1, painel.GetProperty("resumo").GetProperty("semNcm").GetInt32());
        Assert.True(painel.GetProperty("tabelaNcm").GetProperty("carregada").GetBoolean());
        // Alíquotas do ano de hoje em Brasília (em 31/12/2026 ainda são as de 2026).
        var ano = painel.GetProperty("aliquotas").GetProperty("ano").GetInt32();
        Assert.Equal(AliquotasReforma.DoAno(ano).Cbs, painel.GetProperty("aliquotas").GetProperty("cbs").GetDecimal());

        Assert.IsType<BadRequestObjectResult>(await Reforma(amb, "dona1").AplicarEmLote(1, new LoteReformaRequest("200", "000001", SemCodigo: true), CancellationToken.None));
        var lote = Json(await Reforma(amb, "dona1").AplicarEmLote(1, new LoteReformaRequest("000", "000001", Ncm: "22030000"), CancellationToken.None));
        Assert.Equal(1, lote.GetProperty("alterados").GetInt32());

        var arquivo = (FileContentResult)await Reforma(amb, "dona1").Planilha(1, CancellationToken.None);
        var csv = Encoding.UTF8.GetString(arquivo.FileContents);
        Assert.Contains("Codigo;Produto;", csv);
        Assert.Contains("Cerveja lata", csv);
        Assert.Contains("22030000", csv); // NCM vai na planilha
        Assert.Contains("(sugestão, confirmar)", csv); // produto sem NCM ganha sugestão pelo nome

        // O contador devolve a planilha preenchida.
        var devolvida = "\uFEFFCodigo;Produto;NCM;CEST;CST IBS/CBS;cClassTrib\n3;Cerveja long neck;22030000;0302100;;000001\n4;Sem NCM;123;;;\n";
        var import = Json(await Reforma(amb, "dona1").ImportarPlanilha(1, new PlanilhaReformaRequest(devolvida), CancellationToken.None));
        Assert.Equal(1, import.GetProperty("alterados").GetInt32());
        var p3 = await amb.NovoDb().Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == 3);
        Assert.Equal("22030000", p3.Ncm);
        Assert.Equal("0302100", p3.Cest);
        Assert.Equal("000", p3.CstIbsCbs);
        Assert.Equal("000001", p3.CClassTrib);
    }

    [Fact]
    public void Celula_da_planilha_nao_vira_formula()
    {
        Assert.Equal("'=HYPERLINK(1)", ReformaController.Celula("=HYPERLINK(1)"));
        Assert.Equal("\"a;b\"", ReformaController.Celula("a;b"));
        Assert.Equal(new List<string> { "1", "a;b", "x" }, ReformaController.LerLinha("1;\"a;b\";x"));
    }

    // ---------- cadastro do produto ----------

    [Fact]
    public async Task Cadastro_confere_cclasstrib_na_tabela_oficial_e_o_cest()
    {
        var amb = await Montar(comTabela: false);
        var db = amb.NovoDb();
        var p = new ProdutosController(db) { ControllerContext = Como("dona1") };
        Assert.IsType<BadRequestObjectResult>(await p.Criar(1, new CriarProdutoRequest("Cerveja", null, 5, 3, 1, 0, CstIbsCbs: "200", CClassTrib: "000001")));
        Assert.IsType<BadRequestObjectResult>(await p.Criar(1, new CriarProdutoRequest("Cerveja", null, 5, 3, 1, 0, CClassTrib: "999999")));
        Assert.IsType<BadRequestObjectResult>(await p.Criar(1, new CriarProdutoRequest("Cerveja", null, 5, 3, 1, 0, Cest: "123")));
        Assert.IsType<OkObjectResult>(await p.Criar(1, new CriarProdutoRequest("Cerveja nova", null, 5, 3, 1, 0, CClassTrib: "200047", Cest: "03.021.00")));
        var novo = await amb.NovoDb().Produtos.IgnoreQueryFilters().SingleAsync(x => x.Nome == "Cerveja nova");
        Assert.Equal("200", novo.CstIbsCbs); // o CST vem do cClassTrib
        Assert.Equal("0302100", novo.Cest);

        // Editar trocando só o CST para um que não combina é recusado.
        var p2 = new ProdutosController(amb.NovoDb()) { ControllerContext = Como("dona1") };
        Assert.IsType<BadRequestObjectResult>(await p2.Atualizar(1, novo.Id, new AtualizarProdutoRequest("Cerveja nova", null, 5, 3, 1, 0, CstIbsCbs: "000")));
    }

    // ---------- nota ----------

    private sealed class ProvedorFalso : IProvedorFiscal
    {
        public PedidoDeNota? Ultimo;
        public Task<ResultadoDaNota> EmitirAsync(string token, PedidoDeNota pedido, CancellationToken ct)
        {
            Ultimo = pedido;
            return Task.FromResult(new ResultadoDaNota(StatusNotaFiscal.Autorizada, "Cupom autorizado (homologação).", "1", new string('1', 44), "9"));
        }
    }

    [Fact]
    public async Task Nota_nao_e_segurada_e_leva_ibs_e_cbs_quando_o_produto_tem_codigo()
    {
        // O NexoGestão não emite nota hoje: a conferência da reforma não trava a emissão (ela vai para o Nexo Confere).
        var amb = await Montar();
        var cofre = new SegredoFiscal(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Fiscal:ChaveCriptografia"] = Convert.ToBase64String(new byte[32]),
        }).Build());
        var db = amb.NovoDb();
        var cfg = await db.ConfiguracoesFiscais.SingleAsync(c => c.EmpresaId == 1);
        cfg.Habilitado = true;
        cfg.Ambiente = AmbienteFiscal.Homologacao;
        cfg.Cnpj = "11222333000181";
        cfg.InscricaoEstadual = "123456789";
        cfg.CscId = "1";
        cfg.CscCriptografado = cofre.Proteger("csc");
        cfg.TokenProvedorCriptografado = cofre.Proteger("token");
        cfg.CertificadoCriptografado = cofre.Proteger(JsonSerializer.Serialize(new { arquivoBase64 = "AAAA", senha = "x" }));
        db.Vendas.Add(new Venda
        {
            Id = 1, EmpresaId = 1, Total = 10m, FormaPagamento = "PIX",
            Itens = new List<ItemVenda> { new() { ProdutoId = 1, Quantidade = 2, PrecoUnitario = 5m } },
        });
        await db.SaveChangesAsync();

        var provedor = new ProvedorFalso();
        FiscalController Nota() => new(amb.NovoDb(), cofre, provedor) { ControllerContext = Como("dona1") };

        // Sem cClassTrib: não trava, só vai sem o grupo do IBS/CBS.
        Assert.IsType<OkObjectResult>(await Nota().Emitir(1, 1, new EmitirNotaRequest(), CancellationToken.None));
        Assert.Null(Assert.Single(provedor.Ultimo!.Itens).Tributos);

        var produto = await amb.NovoDb().Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == 1);
        var editar = amb.NovoDb();
        editar.Produtos.Attach(produto);
        produto.CstIbsCbs = "000";
        produto.CClassTrib = "000001";
        await editar.SaveChangesAsync();
        var semNota = amb.NovoDb();
        semNota.NotasFiscaisVenda.RemoveRange(await semNota.NotasFiscaisVenda.IgnoreQueryFilters().ToListAsync());
        await semNota.SaveChangesAsync();

        Assert.IsType<OkObjectResult>(await Nota().Emitir(1, 1, new EmitirNotaRequest(), CancellationToken.None));
        var item = Assert.Single(provedor.Ultimo!.Itens);
        Assert.Equal("0302100", item.Cest);
        Assert.Equal("000001", item.Tributos!.CClassTrib);
        Assert.Equal(10m, item.Tributos.Regular!.Base);
        Assert.True(item.Tributos.Regular.VCbs > 0);
        Assert.True(provedor.Ultimo.Homologacao);
    }

    [Fact]
    public void Simples_dentro_do_das_vai_no_grupo_do_simples()
    {
        var produto = new Produto { Nome = "Cerveja", CstIbsCbs = "000", CClassTrib = "000001" };
        var simples = new ConfiguracaoFiscal { RegimeTributario = "SimplesNacional", CAtivSN = "01", AliquotaIbsSimples = 0.5m, AliquotaCbsSimples = 1.2m };
        var t = MontarTributos.Do(produto, 100m, simples, DiaDepoisDeMarco)!;
        Assert.Null(t.Regular);
        Assert.Equal("01", t.CAtivSN);
        Assert.Equal(0.50m, t.Simples!.VIbsSn);
        Assert.Equal(1.20m, t.Simples.VCbsSn);
        Assert.Null(MontarTributos.Do(produto, 100m, new ConfiguracaoFiscal { RegimeTributario = "Mei" }, DiaDepoisDeMarco));
    }
}
