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

    private static ProdutoAfiliado Calca(int? vendas = 1450, string? pontos = "Cintura alta\n- perna larga\nTecido jeans com elastano.") => new()
    {
        Nome = "Calça Jeans Wide Leg Feminina Cintura Alta Lavagem Clara",
        Nicho = "Moda feminina",
        Preco = 39.9m,
        ComissaoPercentual = 12,
        Vendas = vendas,
        Caracteristicas = pontos,
    };

    [Fact]
    public void Roteiro_tem_gancho_desenvolvimento_e_carrinho_laranja_com_os_fatos_do_anuncio()
    {
        var c = GeradorConteudoTikTok.Gerar(Calca(), 0);

        Assert.Equal("Calça jeans wide leg com mais de 1 mil vendas no TikTok Shop. Olha o porquê.", c.Gancho);
        Assert.Equal("Tem cintura alta, perna larga e tecido jeans com elastano.", c.Desenvolvimento);
        Assert.Contains("carrinho laranja", c.Cta);
        Assert.Contains(c.Gancho, c.PromptCenaA);
        Assert.Contains("9:16", c.PromptCenaA);
        Assert.Contains("8 seconds", c.PromptCenaB);
        Assert.Contains("full-length mirror", c.PromptCenaA); // cenário do nicho
        Assert.Contains(c.Cta, c.PromptCenaB);
        Assert.Contains("#tiktokshop", c.Hashtags);
        Assert.Contains("#modafeminina", c.Hashtags);
        Assert.Contains(c.Avisos, a => a.Contains("conteúdo feito com IA"));
        Assert.Equal(4, c.TotalVersoes);
    }

    [Fact]
    public void Sem_vendas_nem_pontos_a_fala_nao_inventa_nada()
    {
        var c = GeradorConteudoTikTok.Gerar(Calca(vendas: null, pontos: null), 0);
        Assert.DoesNotContain("vendas", c.Gancho);
        Assert.Equal("Repara nos detalhes de perto.", c.Desenvolvimento);
        Assert.Contains(c.Avisos, a => a.Contains("Cadastre 2 ou 3 pontos"));

        var v1 = GeradorConteudoTikTok.Gerar(new ProdutoAfiliado { Nome = "Garrafa térmica", Nicho = "xyz" }, 1);
        Assert.Equal("Para tudo e olha isso: garrafa térmica.", v1.Gancho); // sem preço, não fala preço
        Assert.Contains("#achadinhos #utilidades", v1.Hashtags); // nicho desconhecido vira Outros
    }

    [Fact]
    public void As_quatro_versoes_trocam_o_gancho_e_a_fala_cabe_em_8_segundos()
    {
        var p = Calca(pontos: "Cintura alta com cós largo e botão reforçado\nPerna larga que alonga a silhueta\nBolsos funcionais na frente e atrás\nLavagem clara");
        var ganchos = Enumerable.Range(0, 4).Select(v => GeradorConteudoTikTok.Gerar(p, v)).ToList();
        Assert.Equal(4, ganchos.Select(g => g.Gancho).Distinct().Count());
        Assert.Equal("Calça jeans wide leg por R$ 39,90? Eu precisava te mostrar.", ganchos[1].Gancho);
        Assert.All(ganchos, g => Assert.True(g.FalaCenaB.Split(' ').Length <= 22, g.FalaCenaB));
        Assert.Equal(GeradorConteudoTikTok.Gerar(p, 0).Gancho, GeradorConteudoTikTok.Gerar(p, 4).Gancho); // volta ao começo
    }

    [Fact]
    public void Avisa_promessa_de_saude_que_o_TikTok_barra()
    {
        var c = GeradorConteudoTikTok.Gerar(new ProdutoAfiliado { Nome = "Chá que emagrece rápido", Nicho = "Fitness", Caracteristicas = "Resultado garantido" }, 0);
        Assert.Contains(c.Avisos, a => a.Contains("\"emagrec\""));
        Assert.Contains(c.Avisos, a => a.Contains("\"garantid\""));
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

        var conteudo = Assert.IsType<OkObjectResult>(await Tela(db).Conteudo(1, id, 2));
        Assert.Equal(2, Json(conteudo.Value).GetProperty("Versao").GetInt32());
        Assert.IsType<NoContentResult>(await Tela(db).Excluir(1, id));
    }
}
