using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Avaliacoes;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Interesses;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// "Cada nicho na sua sala": o salão não vê coisa de lanchonete, a lanchonete não vê agenda, a loja não vê comandas.
// Estes testes conferem, para CADA perfil e CADA módulo, que a API só libera o que o perfil liga.
public class NichosSemMisturaTests
{
    private sealed class Porta : TenantControllerBase
    {
        public Porta(AppDbContext db, string usuario, string? email = null, string? admins = null) : base(db)
        {
            ControllerContext = ContextoDe(usuario, email, admins);
        }

        public Task<int?> Abre(int empresa, Modulo modulo) => ObterEmpresaAutorizadaAsync(empresa, modulo);
    }

    // Usuário logado; com admins, simula a variável Admin__Emails do Render (a lista da administradora máster).
    private static ControllerContext ContextoDe(string usuario, string? email = null, string? admins = null)
    {
        var claims = new List<Claim> { new(ClaimTypes.NameIdentifier, usuario) };
        if (email is not null) { claims.Add(new Claim(ClaimTypes.Email, email)); claims.Add(new Claim(NexoGestao.Api.Shared.AdminMaster.ClaimAutenticador, "1")); }
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(admins is null ? new Dictionary<string, string?>() : new() { ["Admin:Emails"] = admins }).Build();
        return new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(claims, "teste")),
                RequestServices = new ServiceCollection().AddSingleton<IConfiguration>(cfg).BuildServiceProvider(),
            },
        };
    }

    private static AppDbContext Banco() => new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static async Task<AppDbContext> EmpresaComPerfil(string perfil, params Modulo[] extras)
    {
        var db = Banco();
        var empresa = new Empresa { Id = 1, Nome = "Teste" };
        db.Empresas.Add(empresa);
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, empresa, perfil);
        foreach (var m in extras)
            (await db.ModulosEmpresa.SingleAsync(x => x.EmpresaId == 1 && x.Modulo == m)).Habilitado = true;
        await db.SaveChangesAsync();
        return db;
    }

    public static IEnumerable<object[]> Perfis => PerfisDeAcesso.EscolhiveisPelaDona.Select(p => new object[] { p });

    [Theory]
    [MemberData(nameof(Perfis))]
    public async Task Cada_perfil_abre_so_os_proprios_modulos(string perfil)
    {
        var db = await EmpresaComPerfil(perfil);
        var porta = new Porta(db, "dona");
        var doPerfil = PerfisDeAcesso.Modulos[perfil];

        foreach (var modulo in Enum.GetValues<Modulo>())
        {
            var abriu = await porta.Abre(1, modulo) is not null;
            Assert.True(abriu == doPerfil.Contains(modulo), $"{perfil}: o módulo {modulo} {(abriu ? "abriu sem ser do perfil" : "não abriu sendo do perfil")}");
        }
    }

    [Fact]
    public void Salao_lanchonete_e_loja_nao_dividem_o_que_e_proprio_de_cada_um()
    {
        var salao = PerfisDeAcesso.Modulos["Salao"];
        var lanche = PerfisDeAcesso.Modulos["Alimentacao"];
        var loja = PerfisDeAcesso.Modulos["Loja"];

        // Salão: sem estoque, vendas, comandas e interesses (a geladeira é ligada à parte, de propósito).
        Assert.DoesNotContain(Modulo.Produtos, salao);
        Assert.DoesNotContain(Modulo.Vendas, salao);
        Assert.DoesNotContain(Modulo.Comandas, salao);
        Assert.DoesNotContain(Modulo.Interesses, salao);
        // Lanchonete: sem agenda, serviços e interesses.
        Assert.DoesNotContain(Modulo.Agenda, lanche);
        Assert.DoesNotContain(Modulo.Servicos, lanche);
        Assert.DoesNotContain(Modulo.Interesses, lanche);
        // Loja: sem comandas, agenda e serviços.
        Assert.DoesNotContain(Modulo.Comandas, loja);
        Assert.DoesNotContain(Modulo.Agenda, loja);
        Assert.DoesNotContain(Modulo.Servicos, loja);
    }

    [Fact]
    public async Task Loja_generica_nasce_sem_campos_de_roupa()
    {
        var db = await EmpresaComPerfil("Loja");
        Assert.Equal(NichoLoja.Outros, (await db.Empresas.SingleAsync()).Nicho); // antes nascia Moda (cores e PP a XG)
        Assert.Equal(NichoLoja.Alimentos, PerfisDeAcesso.NichoDoPerfil("Alimentacao"));
        Assert.Equal(NichoLoja.BelezaServicos, PerfisDeAcesso.NichoDoPerfil("Salao"));
    }

    [Fact]
    public async Task Salao_com_geladeira_ganha_produtos_e_vendas_e_nada_mais()
    {
        var db = await EmpresaComPerfil("Salao", Modulo.Produtos, Modulo.Vendas);
        var porta = new Porta(db, "dona");
        Assert.NotNull(await porta.Abre(1, Modulo.Produtos));
        Assert.NotNull(await porta.Abre(1, Modulo.Vendas));
        Assert.Null(await porta.Abre(1, Modulo.Comandas));
        Assert.Null(await porta.Abre(1, Modulo.Interesses));
        Assert.Equal("Personalizado", PerfisDeAcesso.Inferir(await db.ModulosEmpresa.Where(m => m.Habilitado).Select(m => m.Modulo).ToListAsync()));
    }

    // ---------- acesso da administradora máster ----------

    [Theory]
    [MemberData(nameof(Perfis))]
    public async Task Administradora_master_abre_todos_os_modulos_de_qualquer_nicho(string perfil)
    {
        var db = await EmpresaComPerfil(perfil);
        // Ela não é membro da empresa: entra só por estar na lista Admin__Emails.
        var admin = new Porta(db, "josiana-id", "josiana@x.com", admins: "josiana@x.com");
        foreach (var modulo in Enum.GetValues<Modulo>())
            Assert.True(await admin.Abre(1, modulo) is not null, $"{perfil}: a administradora não abriu {modulo}");
    }

    [Fact]
    public async Task So_quem_esta_na_lista_tem_acesso_total()
    {
        var db = await EmpresaComPerfil("Salao");
        // Mesmo e-mail fora da lista, ou lista vazia: nada de acesso total (e ela nem é membro, então nada abre).
        Assert.Null(await new Porta(db, "josiana-id", "josiana@x.com", admins: "outra@x.com").Abre(1, Modulo.Comandas));
        Assert.Null(await new Porta(db, "josiana-id", "josiana@x.com", admins: null).Abre(1, Modulo.Agenda));
        // A dona do salão continua sem Comandas.
        Assert.Null(await new Porta(db, "dona").Abre(1, Modulo.Comandas));
    }

    [Fact]
    public async Task Administradora_ve_as_avaliacoes_de_qualquer_salao_e_a_lanchonete_nao_ve()
    {
        var db = await EmpresaComPerfil("Alimentacao"); // lanchonete: sem Agenda
        var daDona = new AvaliacoesController(db) { ControllerContext = ContextoDe("dona") };
        var daAdmin = new AvaliacoesController(db) { ControllerContext = ContextoDe("josiana-id", "josiana@x.com", "josiana@x.com") };
        Assert.IsType<ForbidResult>(await daDona.Listar(1));
        Assert.IsType<OkObjectResult>(await daAdmin.Listar(1));
    }

    // ---------- link público de interesse (Story do produto) ----------

    private static async Task<AppDbContext> ProdutoComLink(string perfil)
    {
        var db = await EmpresaComPerfil(perfil);
        db.Produtos.Add(new Produto { EmpresaId = 1, Nome = "Coxinha", Preco = 8, Estoque = 10, Ativo = true, LinkStoryToken = "tok123", LinkStoryAtivo = true });
        await db.SaveChangesAsync();
        return db;
    }

    [Fact]
    public async Task Link_de_interesse_nao_aceita_pedido_de_quem_nao_tem_a_tela_Interesses()
    {
        var db = await ProdutoComLink("Alimentacao"); // lanchonete tem produtos, mas não tem Interesses
        var c = new InteressePublicoController(db);

        Assert.IsType<ConflictObjectResult>(await c.Criar("tok123", new CriarInteresseRequest("Ana", "11912345678")));
        Assert.Empty(await db.Interesses.IgnoreQueryFilters().ToListAsync());
        var obter = Assert.IsType<OkObjectResult>(await c.Obter("tok123"));
        Assert.Contains("\"disponivel\":false", JsonSerializer.Serialize(obter.Value));
    }

    [Fact]
    public async Task Link_de_interesse_continua_funcionando_na_loja()
    {
        var db = await ProdutoComLink("Loja");
        Assert.IsType<OkObjectResult>(await new InteressePublicoController(db).Criar("tok123", new CriarInteresseRequest("Ana", "11912345678")));
        Assert.Single(await db.Interesses.IgnoreQueryFilters().ToListAsync());
    }

    [Fact]
    public async Task Link_de_interesse_traz_preco_por_quantidade_itens_do_combo_e_WhatsApp_da_loja()
    {
        var db = await ProdutoComLink("Loja");
        var empresa = await db.Empresas.IgnoreQueryFilters().FirstAsync(e => e.Id == 1);
        empresa.WhatsApp = "5516999990000";
        var jesus = new Produto { EmpresaId = 1, Nome = "Jesus", Preco = 10, Estoque = 5, Ativo = true };
        var saquinho = new Produto { EmpresaId = 1, Nome = "Saquinho", Preco = 2, Estoque = 5, Ativo = true };
        db.Produtos.AddRange(jesus, saquinho);
        await db.SaveChangesAsync();
        var combo = new Produto
        {
            EmpresaId = 1, Nome = "Kit Jesus", Preco = 15, Ativo = true, EhCombo = true, LinkStoryToken = "kit1", LinkStoryAtivo = true,
            FaixasPrecoJson = "[{\"quantidade\":2,\"preco\":25}]",
        };
        db.Produtos.Add(combo);
        await db.SaveChangesAsync();
        db.ItensCombo.Add(new ItemCombo { EmpresaId = 1, ComboId = combo.Id, ProdutoId = jesus.Id, Quantidade = 2 });
        db.ItensCombo.Add(new ItemCombo { EmpresaId = 1, ComboId = combo.Id, ProdutoId = saquinho.Id, Quantidade = 1 });
        await db.SaveChangesAsync();

        var r = Assert.IsType<OkObjectResult>(await new InteressePublicoController(db).Obter("kit1"));
        var json = JsonSerializer.Serialize(r.Value);
        Assert.Contains("\"disponivel\":true", json);
        // O "+" sai escapado no JSON (\u002B); lido de volta, fica o texto certo.
        Assert.Equal("2 Jesus + Saquinho", JsonDocument.Parse(json).RootElement.GetProperty("itensDoCombo").GetString());
        Assert.Contains("\"Quantidade\":2", json);
        Assert.Contains("5516999990000", json);
    }

    [Fact]
    public async Task Link_de_interesse_guarda_a_opcao_escolhida_2_por_25()
    {
        var db = await ProdutoComLink("Loja");
        var coxinha = await db.Produtos.IgnoreQueryFilters().FirstAsync(p => p.LinkStoryToken == "tok123");
        coxinha.FaixasPrecoJson = "[{\"quantidade\":2,\"preco\":15}]";
        await db.SaveChangesAsync();
        var c = new InteressePublicoController(db);

        // quantidade que não é opção da página: recusa
        Assert.IsType<BadRequestObjectResult>(await c.Criar("tok123", new CriarInteresseRequest("Ana", "11912345678", 3)));

        Assert.IsType<OkObjectResult>(await c.Criar("tok123", new CriarInteresseRequest("Ana", "11912345678", 2)));
        var interesse = Assert.Single(await db.Interesses.IgnoreQueryFilters().ToListAsync());
        Assert.Equal(2, interesse.Quantidade);
        Assert.Equal(15m, interesse.ProdutoPreco); // 2 por R$ 15, não 2 x R$ 8
    }

    [Fact]
    public async Task Link_de_interesse_mostra_a_frase_e_esconde_os_itens_quando_a_dona_escolhe()
    {
        var db = await ProdutoComLink("Loja");
        var jesus = new Produto { EmpresaId = 1, Nome = "Jesus", Preco = 10, Estoque = 5, Ativo = true };
        db.Produtos.Add(jesus);
        await db.SaveChangesAsync();
        var combo = new Produto
        {
            EmpresaId = 1, Nome = "Mini Jesus", Preco = 15, Ativo = true, EhCombo = true, MostrarItensCombo = false,
            LinkStoryToken = "mini1", LinkStoryAtivo = true, Frase = "Na embalagem, com uma mensagem especial",
        };
        db.Produtos.Add(combo);
        await db.SaveChangesAsync();
        db.ItensCombo.Add(new ItemCombo { EmpresaId = 1, ComboId = combo.Id, ProdutoId = jesus.Id, Quantidade = 1 });
        await db.SaveChangesAsync();

        var r = Assert.IsType<OkObjectResult>(await new InteressePublicoController(db).Obter("mini1"));
        var raiz = JsonDocument.Parse(JsonSerializer.Serialize(r.Value)).RootElement;
        Assert.Equal("Na embalagem, com uma mensagem especial", raiz.GetProperty("frase").GetString());
        Assert.Equal(JsonValueKind.Null, raiz.GetProperty("itensDoCombo").ValueKind);
    }

    [Fact]
    public async Task Link_curto_abre_o_mesmo_produto_e_o_antigo_continua_valendo()
    {
        var db = await ProdutoComLink("Loja");
        var produto = await db.Produtos.IgnoreQueryFilters().FirstAsync(p => p.LinkStoryToken == "tok123");
        produto.LinkStoryToken = "92a29738f122c5ae7a0f86204cbcb056b418e0c6a7d3d631";
        await db.SaveChangesAsync();
        var c = new InteressePublicoController(db);

        Assert.IsType<OkObjectResult>(await c.Obter("mini-jesus-92a29738"));
        Assert.IsType<OkObjectResult>(await c.Obter("92a29738"));
        Assert.IsType<OkObjectResult>(await c.Obter("92a29738f122c5ae7a0f86204cbcb056b418e0c6a7d3d631"));
        Assert.IsNotType<OkObjectResult>(await c.Obter("mini-jesus-92a29739"));
        Assert.Null(LinkCurto.Codigo("mini-jesus-xyz"));
    }

    [Fact]
    public async Task Link_de_interesse_traz_o_pix_com_o_total_de_cada_quantidade()
    {
        var db = await ProdutoComLink("Loja");
        var produto = await db.Produtos.IgnoreQueryFilters().FirstAsync(p => p.LinkStoryToken == "tok123");
        produto.Preco = 15;
        produto.FaixasPrecoJson = "[{\"quantidade\":2,\"preco\":25},{\"quantidade\":3,\"preco\":40}]";
        await db.SaveChangesAsync();

        // Sem chave Pix cadastrada: não vem Pix.
        var sem = JsonDocument.Parse(JsonSerializer.Serialize(Assert.IsType<OkObjectResult>(await new InteressePublicoController(db).Obter("tok123")).Value)).RootElement;
        Assert.Equal(JsonValueKind.Null, sem.GetProperty("pix").ValueKind);

        db.ConfiguracoesPix.Add(new ConfiguracaoPix { EmpresaId = produto.EmpresaId, TipoChavePix = TipoChavePix.Celular, ChavePix = "+5516999990000", NomeRecebedor = "LOJA TESTE", CidadeRecebedor = "RIBEIRAO PRETO" });
        await db.SaveChangesAsync();
        var raiz = JsonDocument.Parse(JsonSerializer.Serialize(Assert.IsType<OkObjectResult>(await new InteressePublicoController(db).Obter("tok123")).Value)).RootElement;
        var opcoes = raiz.GetProperty("pix").GetProperty("opcoes").EnumerateArray().ToList();
        Assert.Equal(new[] { 1, 2, 3 }, opcoes.Select(o => o.GetProperty("quantidade").GetInt32()));
        Assert.Equal(new[] { 15m, 25m, 40m }, opcoes.Select(o => o.GetProperty("total").GetDecimal()));
        // O valor vai dentro do código do Pix (campo 54).
        Assert.Contains("540540.00", opcoes[2].GetProperty("copiaECola").GetString());
    }

    [Fact]
    public void Frase_do_produto_tira_espacos_e_vazio_vira_sem_frase()
    {
        Assert.Null(FraseDoProduto.Limpar("   "));
        Assert.Equal("Oi", FraseDoProduto.Limpar("  Oi "));
        Assert.Equal(FraseDoProduto.Maximo, FraseDoProduto.Limpar(new string('a', 300))!.Length);
    }

    // ---------- "Na geladeira" (cardápio público do salão) ----------

    private static CardapioPublicoController Cardapio(AppDbContext db) => new(db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };

    private static async Task<AppDbContext> ComItens(AppDbContext db)
    {
        db.Produtos.Add(new Produto { EmpresaId = 1, Nome = "Coca lata", Categoria = "Bebidas", Preco = 6, Custo = 3.2m, Estoque = 12, Ativo = true });
        db.Produtos.Add(new Produto { EmpresaId = 1, Nome = "Água", Categoria = "Bebidas", Preco = 4, Custo = 1, Estoque = 0, Ativo = true });   // sem estoque
        db.Produtos.Add(new Produto { EmpresaId = 1, Nome = "Bolo", Categoria = "Comidas", Preco = 9, Custo = 4, Estoque = 3, Ativo = false }); // desativado
        db.Empresas.Add(new Empresa { Id = 2, Nome = "Outra" });
        db.Produtos.Add(new Produto { EmpresaId = 2, Nome = "De outra loja", Preco = 1, Estoque = 5, Ativo = true });
        await db.SaveChangesAsync();
        return db;
    }

    [Fact]
    public async Task Cardapio_do_salao_mostra_so_comidas_e_bebidas_ativas_sem_custo_nem_estoque()
    {
        var db = await ComItens(await EmpresaComPerfil("Salao", Modulo.Produtos, Modulo.Vendas));
        db.Produtos.Add(new Produto { EmpresaId = 1, Nome = "Pulseira", Categoria = "Acessorio", Preco = 10, Estoque = 5, Ativo = true });
        await db.SaveChangesAsync();
        var r = Assert.IsType<OkObjectResult>(await Cardapio(db).Listar(1));
        var json = JsonSerializer.Serialize(r.Value);

        Assert.Contains("Coca lata", json);
        Assert.Contains("gua\"", json);                // "Água": salão não controla estoque do cardápio
        Assert.DoesNotContain("Pulseira", json);       // não é comida nem bebida
        Assert.DoesNotContain("Bolo", json);
        Assert.DoesNotContain("De outra loja", json); // nunca mistura empresas
        Assert.DoesNotContain("Custo", json);          // custo nunca vai para a página pública
        Assert.DoesNotContain("Estoque", json);        // nem o estoque exato
    }

    [Theory]
    [InlineData("Loja")]         // loja comum não ganha vitrine na página de agendar
    [InlineData("Alimentacao")]  // nem a lanchonete
    [InlineData("Salao")]        // salão que NÃO ligou o cardápio de comidas
    public async Task Geladeira_fica_vazia_para_quem_nao_tem_agenda_e_produtos(string perfil)
    {
        var db = await ComItens(await EmpresaComPerfil(perfil));
        var r = Assert.IsType<OkObjectResult>(await Cardapio(db).Listar(1));
        Assert.Equal("[]", JsonSerializer.Serialize(r.Value));
    }

    [Fact]
    public async Task Loja_com_agenda_e_produtos_continua_mostrando_so_o_que_tem_estoque()
    {
        var db = await ComItens(await EmpresaComPerfil("ServicosGerais", Modulo.Produtos));
        var json = JsonSerializer.Serialize(Assert.IsType<OkObjectResult>(await Cardapio(db).Listar(1)).Value);
        Assert.Contains("Coca lata", json);
        Assert.DoesNotContain("Água", json);
    }

    [Fact]
    public async Task Tirar_do_cardapio_esconde_o_item_sem_apagar()
    {
        var db = await ComItens(await EmpresaComPerfil("Salao", Modulo.Produtos));
        var coca = await db.Produtos.IgnoreQueryFilters().FirstAsync(p => p.Nome == "Coca lata");
        var produtos = new NexoGestao.Api.Produtos.ProdutosController(db) { ControllerContext = ContextoDe("dona") };
        Assert.IsType<OkObjectResult>(await produtos.Atualizar(1, coca.Id, new NexoGestao.Api.Produtos.AtualizarProdutoRequest("Coca lata", "Bebida", 6, 0, 0, 0, null, null, false)));

        var json = JsonSerializer.Serialize(Assert.IsType<OkObjectResult>(await Cardapio(db).Listar(1)).Value);
        Assert.DoesNotContain("Coca lata", json);
        Assert.True(await db.Produtos.IgnoreQueryFilters().AnyAsync(p => p.Nome == "Coca lata")); // continua guardado
    }
}
