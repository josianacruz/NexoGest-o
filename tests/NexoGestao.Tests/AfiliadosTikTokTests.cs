using System.Net;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Afiliados;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Aba de afiliada do TikTok Shop: link curto do botão Compartilhar, roteiro com gancho/desenvolvimento/CTA e
// prompts do Flow, sem nunca inventar o que o anúncio não diz.
public class AfiliadosTikTokTests
{
    private const string LinkCurto = "https://vt.tiktok.com/ZS9apUtjau3hq-w8sHQ/";

    [Theory]
    [InlineData(LinkCurto, LinkCurto)]
    [InlineData("Olha que achado! https://vt.tiktok.com/ZS9apUtjau3hq-w8sHQ/ confere", LinkCurto)]
    [InlineData("http://vt.tiktok.com/ZS9apUtjau3hq-w8sHQ/", LinkCurto)]
    [InlineData("https://www.tiktok.com/view/product/1738784683500930539?region=BR", "https://www.tiktok.com/view/product/1738784683500930539?region=BR")]
    [InlineData("https://shop.tiktok.com/view/product/1738784683500930539", "https://shop.tiktok.com/view/product/1738784683500930539")]
    public void Entende_os_links_do_TikTok(string colado, string esperado) =>
        Assert.Equal(esperado, LinkTikTok.Extrair(colado)?.ToString());

    [Theory]
    [InlineData("https://shopee.com.br/produto-i.1.2")]
    [InlineData("https://tiktok.com.golpe.net/view/product/1738784683500930539")]
    [InlineData("https://eviltiktok.com/x")]
    [InlineData("https://user:senha@vt.tiktok.com/x")]
    [InlineData("https://vt.tiktok.com:8443/x")]
    [InlineData("javascript:alert(1)")]
    [InlineData("")]
    public void Recusa_o_que_nao_e_do_TikTok(string colado) => Assert.Null(LinkTikTok.Extrair(colado));

    [Theory]
    [InlineData("https://www.tiktok.com/view/product/1738784683500930539?region=BR", "1738784683500930539")]
    [InlineData("https://shop.tiktok.com/view/product/1738784683500930539", "1738784683500930539")]
    [InlineData("https://www.tiktok.com/shop/pdp/calca/1738784683500930539", null)]
    [InlineData("https://www.tiktok.com/x?product_id=1738784683500930539&a=1", "1738784683500930539")]
    [InlineData(LinkCurto, null)]
    public void Acha_o_numero_do_produto_no_endereco(string link, string? numero) =>
        Assert.Equal(numero, LinkTikTok.NumeroDoProduto(new Uri(link)));

    // Responde o link curto com um redirecionamento, como o TikTok faz.
    private sealed class TikTokFalso(string? destino, bool falha = false) : HttpMessageHandler
    {
        public List<Uri> Pedidos { get; } = new();
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Pedidos.Add(request.RequestUri!);
            if (falha) throw new HttpRequestException("fora do ar");
            var r = new HttpResponseMessage(HttpStatusCode.MovedPermanently);
            if (destino is not null) r.Headers.Location = new Uri(destino);
            return Task.FromResult(r);
        }
    }

    [Fact]
    public async Task Link_curto_le_so_o_primeiro_redirecionamento()
    {
        var falso = new TikTokFalso("https://www.tiktok.com/view/product/1738784683500930539?_svg=1");
        var r = new ResolvedorLinkTikTok(new HttpClient(falso));
        Assert.Equal("1738784683500930539", await r.NumeroDoProdutoAsync(new Uri(LinkCurto)));
        Assert.Single(falso.Pedidos);

        // Nunca chama endereço que não seja link curto do TikTok.
        Assert.Null(await r.NumeroDoProdutoAsync(new Uri("https://www.tiktok.com/view/product/1")));
        Assert.Null(await r.NumeroDoProdutoAsync(new Uri("https://exemplo.com/x")));
        Assert.Single(falso.Pedidos);

        // Destino fora do TikTok não vira número; TikTok fora do ar não quebra o cadastro.
        Assert.Null(await new ResolvedorLinkTikTok(new HttpClient(new TikTokFalso("https://golpe.com/view/product/1738784683500930539"))).NumeroDoProdutoAsync(new Uri(LinkCurto)));
        Assert.Null(await new ResolvedorLinkTikTok(new HttpClient(new TikTokFalso(null, falha: true))).NumeroDoProdutoAsync(new Uri(LinkCurto)));
    }

    // O produto que a Josiana testou: título cru do anúncio e características soltas.
    private static ProdutoAfiliado Blusinha(bool preenchida = true) => new()
    {
        Nome = "Blusinha 1 unidade",
        Nicho = "Moda feminina",
        Preco = 18.9m,
        ComissaoPercentual = 8,
        Vendas = 3800,
        Caracteristicas = "Regata feminina\nBásica\nSuplex\nSem manga\nGola redonda",
        OQueE = preenchida ? "essa regata básica de suplex" : null,
        ParaQuem = preenchida ? "quer um básico que combina com tudo" : null,
        Problema = preenchida ? "blusa que marca e perde a forma" : null,
        Beneficio = preenchida ? "não amassa e vai com tudo" : null,
        Experiencia = preenchida ? "o tecido é macio e fresquinho" : null,
        Oferta = preenchida ? "tem frete grátis" : null,
    };

    [Fact]
    public void Gancho_nunca_usa_o_titulo_do_anuncio_nem_lista_caracteristicas()
    {
        foreach (var preenchida in new[] { true, false })
            foreach (var estilo in new[] { "dor", "beneficio", "prova", "publico", null })
            {
                var c = GeradorConteudoTikTok.Gerar(Blusinha(preenchida), estilo);
                var fala = $"{c.Gancho} {c.Desenvolvimento} {c.Cta}";
                Assert.DoesNotContain("1 unidade", fala);
                Assert.DoesNotContain("Blusinha", fala);
                Assert.DoesNotContain("Suplex", fala); // característica crua não vira fala
                Assert.DoesNotContain("Tem regata", fala);
                Assert.Contains("carrinho laranja", c.Cta);
                Assert.False(GeradorConteudoTikTok.FalaPreco(fala), fala); // nunca fala o preço
                Assert.DoesNotContain("18,90", c.Prompt);
            }
    }

    [Theory]
    [InlineData("dor", "Cansada de blusa que marca e perde a forma? Olha essa regata básica de suplex.")]
    [InlineData("prova", "Chega de blusa que marca e perde a forma. Isso já vendeu mais de 3 mil.")]
    public void Cada_estilo_de_gancho_usa_o_que_ela_escreveu(string estilo, string gancho)
    {
        var s = GeradorConteudoTikTok.Gerar(Blusinha(), estilo).Sugestao;
        Assert.Equal(estilo, s.Estilo);
        Assert.Equal(gancho, s.Gancho);
    }

    [Fact]
    public void Todo_roteiro_tem_dor_conveniencia_e_experiencia_e_cabe_em_10_segundos()
    {
        var dor = GeradorConteudoTikTok.Gerar(Blusinha(), "dor");
        Assert.Equal("Não amassa e vai com tudo. O tecido é macio e fresquinho.", dor.Desenvolvimento); // a oferta sai para caber em 10 s
        Assert.Equal("Link no carrinho laranja.", dor.Cta); // CTA curto para caber
        var prova = GeradorConteudoTikTok.Gerar(Blusinha(), "prova");
        Assert.Equal("Não amassa e vai com tudo. O tecido é macio e fresquinho.", prova.Desenvolvimento);
        Assert.Contains("\"blusa que marca e perde a forma\"", dor.Prompt);  // dor
        Assert.Contains("\"não amassa e vai com tudo\"", dor.Prompt);        // conveniência
        Assert.Contains("\"o tecido é macio e fresquinho\"", dor.Prompt);    // experiência

        // Com o mínimo de folga a oferta entra (nunca o preço).
        var curto = new ProdutoAfiliado { Nome = "x", OQueE = "isso", Problema = "calor", Beneficio = "é leve", Experiencia = "é macio", Oferta = "tem frete grátis" };
        Assert.Equal("É leve. É macio. Tem frete grátis.", GeradorConteudoTikTok.Gerar(curto).Desenvolvimento);
        foreach (var e in new[] { "dor", "beneficio", "prova", "publico" })
            foreach (var preenchida in new[] { true, false })
            {
                var c = GeradorConteudoTikTok.Gerar(Blusinha(preenchida), e);
                Assert.True($"{c.Gancho} {c.Desenvolvimento} {c.Cta}".Split(' ').Length <= GeradorConteudoTikTok.MaxPalavras, $"{e} {preenchida}: {c.Gancho} {c.Desenvolvimento} {c.Cta}");
            }
    }

    [Fact]
    public void Qualquer_produto_da_tabela_sai_sem_preco_e_cabe_em_10_segundos()
    {
        var longos = new List<string>();
        foreach (var tipo in AutoRoteiro.Tipos)
            foreach (var estilo in new[] { "dor", "beneficio", "prova", "publico" })
            {
                var p = new ProdutoAfiliado { Nome = tipo.Palavras[0], Preco = 49.9m, Vendas = 12000 };
                p.Nicho = AutoRoteiro.DetectarNicho(p.Nome, null, null);
                var c = GeradorConteudoTikTok.Gerar(p, estilo);
                var fala = $"{c.Gancho} {c.Desenvolvimento} {c.Cta}";
                Assert.False(GeradorConteudoTikTok.FalaPreco(fala), fala);
                Assert.DoesNotContain("49,90", c.Prompt);
                Assert.Contains(fala, c.Prompt);
                foreach (var ponto in new[] { c.Campos.Problema, c.Campos.Beneficio, c.Campos.Experiencia })
                {
                    Assert.False(string.IsNullOrWhiteSpace(ponto), tipo.Falado);
                    Assert.Contains($"\"{ponto}\"", c.Prompt); // dor, conveniência e experiência em todo prompt
                }
                Assert.Contains(c.Campos.Problema!, c.Gancho); // o gancho é a dor
                if (fala.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length > GeradorConteudoTikTok.MaxPalavras)
                    longos.Add($"{estilo}: {fala}");
            }
        Assert.True(longos.Count == 0, string.Join("\n", longos));
    }

    [Theory]
    [InlineData("Sai por R$ 19.", true)]
    [InlineData("Tá 18,90 hoje.", true)]
    [InlineData("Só 19 reais.", true)]
    [InlineData("Já tem mais de 3 mil vendas.", false)]
    [InlineData("Toca no carrinho laranja e confere o preço de hoje.", false)]
    public void Percebe_preco_na_fala(string fala, bool tem) => Assert.Equal(tem, GeradorConteudoTikTok.FalaPreco(fala));

    [Fact]
    public void Preco_que_ela_escreveu_na_fala_gera_aviso()
    {
        var p = Blusinha();
        p.RoteiroDesenvolvimento = "E sai por R$ 18,90.";
        Assert.Contains(GeradorConteudoTikTok.Gerar(p).Avisos, a => a.StartsWith("Tire o preço da fala"));
        Assert.DoesNotContain(GeradorConteudoTikTok.Gerar(Blusinha()).Avisos, a => a.StartsWith("Tire o preço da fala"));
    }

    [Fact]
    public void Caracteristicas_vao_para_a_imagem_e_o_prompt_segue_a_fala()
    {
        var c = GeradorConteudoTikTok.Gerar(Blusinha(), "dor");
        Assert.Contains("Regata feminina, Básica, Suplex, Sem manga, Gola redonda", c.Prompt);
        Assert.Contains($"\"{c.Gancho} {c.Desenvolvimento} {c.Cta}\"", c.Prompt); // um prompt só com a fala inteira
        Assert.Contains("9:16", c.Prompt);
        Assert.Contains("10 seconds", c.Prompt);
        Assert.Contains("#modafeminina", c.Hashtags);
        Assert.Equal("Chega de blusa que marca e perde a forma 🧡 Link no carrinho laranja!", c.Legenda);
        Assert.False(c.Editado);
    }

    [Fact]
    public void Fala_editada_por_ela_manda_nos_prompts()
    {
        var p = Blusinha();
        p.RoteiroGancho = "Para de comprar regata que deforma na primeira lavada!";
        p.RoteiroCta = "Corre no carrinho laranja.";
        var c = GeradorConteudoTikTok.Gerar(p);
        Assert.True(c.Editado);
        Assert.Equal("Para de comprar regata que deforma na primeira lavada!", c.Gancho);
        Assert.Contains("\"Para de comprar regata que deforma na primeira lavada! ", c.Prompt);
        Assert.Contains("Corre no carrinho laranja", c.Prompt);
        Assert.Equal("Não amassa e vai com tudo. O tecido é macio e fresquinho.", c.Desenvolvimento); // o resto segue a sugestão
    }

    [Fact]
    public void Sem_preencher_nada_o_roteiro_sai_pronto_pelo_nome_do_anuncio()
    {
        var c = GeradorConteudoTikTok.Gerar(Blusinha(false));
        Assert.Equal("essa blusinha de suplex", c.Campos.OQueE);
        Assert.Equal("Cansada de não ter o que vestir? Olha essa blusinha de suplex.", c.Gancho);
        Assert.Equal("Combina com calça, short e saia. O tecido é macio no corpo.", c.Desenvolvimento);
        Assert.Equal("o tecido é macio no corpo", c.Campos.Experiencia);
        Assert.Contains("carrinho laranja", c.Cta);
        Assert.All(c.Estilos, e => Assert.True(e.Disponivel, e.Chave));
        Assert.Contains(c.Avisos, a => a.Contains("Preenchi sozinho"));
        Assert.Contains(c.Gancho, c.Prompt);

        // O que ela escreveu vale mais que o automático.
        var p = Blusinha(false);
        p.Problema = "blusa que marca";
        Assert.StartsWith("Cansada de blusa que marca?", GeradorConteudoTikTok.Gerar(p).Gancho);

        var vazio = GeradorConteudoTikTok.Gerar(new ProdutoAfiliado { Nome = "Kit 3 unidades", Nicho = "xyz" });
        Assert.Equal("esse achadinho", vazio.Campos.OQueE);
        Assert.Contains("#achadinhos #utilidades", vazio.Hashtags);
    }

    [Theory]
    [InlineData("Calça Legging Fitness Cintura Alta", null, "essa legging", "Fitness")]
    [InlineData("Garrafa Térmica Inox 1L", null, "essa garrafa de inox", "Casa e cozinha")]
    [InlineData("Fone de Ouvido Bluetooth TWS", null, "esse fone", "Eletrônicos")]
    [InlineData("Kit Organizador de Gaveta 6 peças", null, "esse organizador", "Casa e cozinha")]
    [InlineData("Brinco Argola Banhado a Ouro", null, "esse brinco", "Acessórios")]
    [InlineData("Peça básica", "Regata feminina\nAlgodão", "essa regata de algodão", "Moda feminina")]
    [InlineData("Protetor Solar Facial FPS 50", null, "esse protetor solar", "Beleza e cuidados")]
    [InlineData("Coleira Peitoral para Cachorro", null, "essa coleira", "Pet")]
    [InlineData("Body Splash Morango 200ml", null, "esse perfume", "Beleza e cuidados")]
    [InlineData("Blusinha Regata Canelada", null, "essa regata", "Moda feminina")]
    public void Reconhece_o_tipo_de_produto_pelo_nome(string nome, string? pontos, string falado, string nicho)
    {
        var p = new ProdutoAfiliado { Nome = nome, Caracteristicas = pontos, Nicho = AutoRoteiro.DetectarNicho(nome, pontos, null) };
        Assert.Equal(nicho, p.Nicho);
        Assert.Equal(falado, AutoRoteiro.Completar(p, CamposRoteiro.De(p)).OQueE);
    }

    [Theory]
    [InlineData("Dê uma olhada em Regata Feminina Básica Suplex por R$18,90 no TikTok Shop! https://vt.tiktok.com/ZS9apUtjau3hq-w8sHQ/", "Regata Feminina Básica Suplex", 18.90)]
    [InlineData("Confira este produto: Garrafa Térmica 1L R$ 1.234,50 https://vt.tiktok.com/x/", "Garrafa Térmica 1L", 1234.50)]
    [InlineData("https://vt.tiktok.com/ZS9apUtjau3hq-w8sHQ/", null, null)]
    public void Le_nome_e_preco_do_texto_que_o_TikTok_copia(string texto, string? nome, double? preco)
    {
        var (n, p) = AutoRoteiro.LerTextoColado(texto);
        Assert.Equal(nome, n);
        Assert.Equal(preco is null ? null : (decimal)preco.Value, p);
    }

    [Fact]
    public void Avisa_promessa_de_saude_e_urgencia_falsa_na_fala()
    {
        var p = new ProdutoAfiliado { Nome = "Chá", Nicho = "Fitness", Beneficio = "emagrece rápido com resultado garantido", Oferta = "últimas unidades" };
        var c = GeradorConteudoTikTok.Gerar(p, "beneficio");
        Assert.Contains(c.Avisos, a => a.Contains("\"emagrec\""));
        Assert.Contains(c.Avisos, a => a.Contains("\"garantid\""));
        Assert.Contains(c.Avisos, a => a.Contains("\"últimas unidades\""));
    }

    [Theory]
    [InlineData(7, "7")]
    [InlineData(100, "100")]
    [InlineData(1000, "1 mil")]
    [InlineData(1450, "mais de 1 mil")]
    [InlineData(25300, "mais de 25 mil")]
    [InlineData(1_000_000, "1 milhão")]
    [InlineData(3_400_000, "mais de 3 milhões")]
    public void Vendas_arredondam_para_baixo(int n, string texto) => Assert.Equal(texto, GeradorConteudoTikTok.Vendas(n));

    // ---------- tela: cadastro, campeões, situação e isolamento entre empresas ----------

    private static ControllerContext Usuario(string id) => new()
    {
        HttpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, id) }, "teste")),
            RequestServices = new ServiceCollection()
                .AddSingleton<IConfiguration>(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build())
                .BuildServiceProvider(),
        },
    };

    private static async Task<AppDbContext> Banco()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Afiliada" }, new Empresa { Id = 2, Nome = "Outra" }, new Empresa { Id = 3, Nome = "Sem módulo" });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { UsuarioId = "ju", EmpresaId = 1, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "outra", EmpresaId = 2, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "sem", EmpresaId = 3, Papel = PapelUsuario.Dono });
        db.ModulosEmpresa.AddRange(
            new ModuloEmpresa { EmpresaId = 1, Modulo = Modulo.Afiliados, Habilitado = true },
            new ModuloEmpresa { EmpresaId = 2, Modulo = Modulo.Afiliados, Habilitado = true });
        await db.SaveChangesAsync();
        return db;
    }

    private static AfiliadosController Tela(AppDbContext db, string usuario = "ju", string? destino = "https://www.tiktok.com/view/product/1738784683500930539") =>
        new(db, new ResolvedorLinkTikTok(new HttpClient(new TikTokFalso(destino)))) { ControllerContext = Usuario(usuario) };

    private static SalvarProdutoAfiliadoRequest Pedido(string link = LinkCurto, string nome = "Calça wide leg", decimal? preco = 39.9m, decimal? comissao = 10, int? vendas = 500) =>
        new(link, nome, null, "Moda feminina", preco, comissao, vendas, "Cintura alta");

    private static JsonElement Json(object? v) => JsonSerializer.SerializeToElement(v);

    [Fact]
    public async Task So_colar_o_texto_do_TikTok_cadastra_com_nome_preco_e_nicho()
    {
        var db = await Banco();
        var r = Assert.IsType<OkObjectResult>(await Tela(db).Criar(1, new("Dê uma olhada em Regata Feminina Básica Suplex por R$18,90 no TikTok Shop! " + LinkCurto, null, null, null, null, null, null, null), default));
        var p = await db.ProdutosAfiliados.IgnoreQueryFilters().SingleAsync(x => x.Id == Json(r.Value).GetProperty("Id").GetInt32());
        Assert.Equal("Regata Feminina Básica Suplex", p.Nome);
        Assert.Equal(18.90m, p.Preco);
        Assert.Equal("Moda feminina", p.Nicho);
        Assert.Equal(LinkCurto, p.Link);

        var c = Json(Assert.IsType<OkObjectResult>(await Tela(db).Conteudo(1, p.Id)).Value);
        Assert.Equal("Cansada de não ter o que vestir no calor? Olha essa regata de suplex.", c.GetProperty("Gancho").GetString());
    }

    [Fact]
    public async Task Link_curto_do_TikTok_e_aceito_e_o_mesmo_produto_nao_entra_duas_vezes()
    {
        var db = await Banco();
        var ok = Assert.IsType<OkObjectResult>(await Tela(db).Criar(1, Pedido(), default));
        Assert.Equal("1738784683500930539", Json(ok.Value).GetProperty("ProdutoTikTokId").GetString());

        // Mesmo produto com o endereço longo: já está na lista.
        Assert.IsType<ConflictObjectResult>(await Tela(db).Criar(1, Pedido("https://www.tiktok.com/view/product/1738784683500930539"), default));
        // Outra empresa pode divulgar o mesmo produto.
        Assert.IsType<OkObjectResult>(await Tela(db, "outra").Criar(2, Pedido(), default));
    }

    [Fact]
    public async Task Sem_resposta_do_TikTok_o_produto_entra_mesmo_assim()
    {
        var db = await Banco();
        var tela = new AfiliadosController(db, new ResolvedorLinkTikTok(new HttpClient(new TikTokFalso(null, falha: true)))) { ControllerContext = Usuario("ju") };
        Assert.IsType<OkObjectResult>(await tela.Criar(1, Pedido(), default));
        Assert.IsType<ConflictObjectResult>(await tela.Criar(1, Pedido(), default)); // mesmo link exato
    }

    [Theory]
    [InlineData("https://shopee.com.br/x-i.1.2", "Calça", "link do produto do TikTok Shop")]
    [InlineData(LinkCurto, " ", "nome do produto")]
    public async Task Recusa_link_que_nao_e_do_TikTok_e_produto_sem_nome(string link, string nome, string trecho)
    {
        var db = await Banco();
        var r = Assert.IsType<BadRequestObjectResult>(await Tela(db).Criar(1, Pedido(link, nome), default));
        Assert.Contains(trecho, Json(r.Value).GetProperty("mensagem").GetString());
    }

    [Fact]
    public async Task Campeoes_primeiro_e_ganho_por_venda_calculado()
    {
        var db = await Banco();
        await Tela(db, destino: "https://www.tiktok.com/view/product/11111111111").Criar(1, Pedido(nome: "Pouca venda", vendas: 10, preco: 100, comissao: 20), default);
        await Tela(db, destino: "https://www.tiktok.com/view/product/22222222222").Criar(1, Pedido("https://vt.tiktok.com/OUTRO/", "Campeão", vendas: 9000, preco: 50, comissao: 10), default);

        var porVendas = Json(Assert.IsType<OkObjectResult>(await Tela(db).Listar(1, null, null)).Value);
        Assert.Equal("Campeão", porVendas[0].GetProperty("Nome").GetString());
        Assert.Equal(5m, porVendas[0].GetProperty("GanhoPorVenda").GetDecimal());

        var porGanho = Json(Assert.IsType<OkObjectResult>(await Tela(db).Listar(1, null, "ganho")).Value);
        Assert.Equal("Pouca venda", porGanho[0].GetProperty("Nome").GetString()); // R$ 20 por venda

        var outroNicho = Json(Assert.IsType<OkObjectResult>(await Tela(db).Listar(1, "Pet", null)).Value);
        Assert.Equal(0, outroNicho.GetArrayLength());
    }

    [Fact]
    public async Task Marcar_postado_conta_no_dia_e_voltar_tira_a_data()
    {
        var db = await Banco();
        var id = Json(Assert.IsType<OkObjectResult>(await Tela(db).Criar(1, Pedido(), default)).Value).GetProperty("Id").GetInt32();

        Assert.IsType<OkObjectResult>(await Tela(db).MudarStatus(1, id, new("Postado")));
        Assert.Equal(1, Json(Assert.IsType<OkObjectResult>(await Tela(db).Resumo(1)).Value).GetProperty("PostadosHoje").GetInt32());

        Assert.IsType<OkObjectResult>(await Tela(db).MudarStatus(1, id, new("VideoFeito")));
        Assert.Null((await db.ProdutosAfiliados.IgnoreQueryFilters().SingleAsync(p => p.Id == id)).PostadoEm);
        Assert.IsType<BadRequestObjectResult>(await Tela(db).MudarStatus(1, id, new("Publicado")));
        Assert.IsType<BadRequestObjectResult>(await Tela(db).MudarStatus(1, id, new("99")));
    }

    [Fact]
    public async Task Uma_empresa_nao_ve_nem_mexe_nos_produtos_da_outra_e_sem_modulo_nao_entra()
    {
        var db = await Banco();
        var id = Json(Assert.IsType<OkObjectResult>(await Tela(db).Criar(1, Pedido(), default)).Value).GetProperty("Id").GetInt32();

        Assert.IsType<ForbidResult>(await Tela(db, "outra").Listar(1, null, null)); // empresa que não é dela
        Assert.IsType<NotFoundObjectResult>(await Tela(db, "outra").Conteudo(2, id));
        Assert.IsType<NotFoundObjectResult>(await Tela(db, "outra").Excluir(2, id));
        Assert.IsType<NotFoundObjectResult>(await Tela(db, "outra").MudarStatus(2, id, new("Postado")));
        Assert.IsType<ForbidResult>(await Tela(db, "sem").Listar(3, null, null)); // Afiliados desligado

        var conteudo = Assert.IsType<OkObjectResult>(await Tela(db).Conteudo(1, id, "prova"));
        Assert.Equal("prova", Json(conteudo.Value).GetProperty("Sugestao").GetProperty("Estilo").GetString());
        Assert.IsType<NotFoundObjectResult>(await Tela(db, "outra").SalvarRoteiro(2, id, new("x", null, null, null, null, null, null, null)));
        Assert.IsType<NotFoundObjectResult>(await Tela(db, "outra").Sugerir(2, id, new("x", null, null, null, null, null)));
        Assert.IsType<NoContentResult>(await Tela(db).Excluir(1, id));
    }

    [Fact]
    public async Task Salvar_roteiro_guarda_campos_e_fala_e_sugestao_nao_salva()
    {
        var db = await Banco();
        var id = Json(Assert.IsType<OkObjectResult>(await Tela(db).Criar(1, Pedido(), default)).Value).GetProperty("Id").GetInt32();

        var sug = Json(Assert.IsType<OkObjectResult>(await Tela(db).Sugerir(1, id, new("essa calça", null, "calça que aperta", null, null, "dor"))).Value);
        Assert.Equal("Cansada de calça que aperta? Olha essa calça.", sug.GetProperty("Sugestao").GetProperty("Gancho").GetString());
        Assert.Null((await db.ProdutosAfiliados.IgnoreQueryFilters().SingleAsync(p => p.Id == id)).OQueE); // não salvou

        var salvo = Json(Assert.IsType<OkObjectResult>(await Tela(db).SalvarRoteiro(1, id,
            new("essa calça", null, "calça que aperta", "veste bem", null, "Meu gancho!", "  ", "Carrinho laranja!"))).Value);
        Assert.Equal("Meu gancho!", salvo.GetProperty("Gancho").GetString());
        Assert.True(salvo.GetProperty("Editado").GetBoolean());
        var p = await db.ProdutosAfiliados.IgnoreQueryFilters().SingleAsync(x => x.Id == id);
        Assert.Equal("essa calça", p.OQueE);
        Assert.Null(p.RoteiroDesenvolvimento); // em branco volta a seguir a sugestão

        Assert.IsType<BadRequestObjectResult>(await Tela(db).SalvarRoteiro(1, id, new(new string('a', 201), null, null, null, null, null, null, null)));
    }
}
