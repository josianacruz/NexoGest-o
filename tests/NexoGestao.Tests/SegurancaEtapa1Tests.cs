using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using NexoGestao.Api.Auth;
using NexoGestao.Api.Data;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Auditoria de segurança, etapa 1: login obrigatório por padrão, senha, sessão roubada, login sem revelar conta e
// cabeçalhos de segurança da API.
public class SegurancaEtapa1Tests
{
    // ---------- M7: só as rotas públicas de propósito abrem sem login ----------

    private static readonly HashSet<string> RotasSemLoginPermitidas = new()
    {
        "AuthController.Registrar", "AuthController.Login", "AuthController.Refresh", "AuthController.Logout",
        "AuthController.EsqueciSenha", "AuthController.NovaSenha", "AuthController.VerificarEntrada",
        "AgendamentoPublicoController.*", "VagaPublicaController.*", "AvaliacaoPublicoController.*",
        "InteressePublicoController.*", "CardapioPublicoController.*", "StoriesPublicosController.*",
        "VisitaDoCadastroController.*",
        // Autenticados por chave própria (token do worker / chave do agendador), conferida dentro da rota.
        "WorkerController.*", "RadarGatilhoController.*",
    };

    private static IEnumerable<(Type Classe, MethodInfo Acao)> Acoes() =>
        typeof(AuthController).Assembly.GetTypes()
            .Where(t => typeof(ControllerBase).IsAssignableFrom(t) && !t.IsAbstract)
            .SelectMany(t => t.GetMethods(BindingFlags.Instance | BindingFlags.Public | BindingFlags.DeclaredOnly)
                .Where(m => m.GetCustomAttributes().Any(a => a is Microsoft.AspNetCore.Mvc.Routing.HttpMethodAttribute))
                .Select(m => (t, m)));

    private static bool SemLogin(Type classe, MethodInfo acao) =>
        classe.GetCustomAttribute<AllowAnonymousAttribute>() is not null || acao.GetCustomAttribute<AllowAnonymousAttribute>() is not null;

    private static bool ComLogin(Type classe, MethodInfo acao) =>
        classe.GetCustomAttribute<AuthorizeAttribute>() is not null || acao.GetCustomAttribute<AuthorizeAttribute>() is not null;

    [Fact]
    public void Toda_rota_aberta_sem_login_esta_na_lista_das_publicas()
    {
        var abertas = Acoes().Where(x => SemLogin(x.Classe, x.Acao)).Select(x => $"{x.Classe.Name}.{x.Acao.Name}").ToList();
        Assert.NotEmpty(abertas);
        var fora = abertas.Where(n => !RotasSemLoginPermitidas.Contains(n) && !RotasSemLoginPermitidas.Contains(n.Split('.')[0] + ".*")).ToList();
        Assert.True(fora.Count == 0, "Rotas sem login fora da lista: " + string.Join(", ", fora));
    }

    [Fact]
    public void Toda_rota_diz_se_precisa_de_login_e_nenhuma_mistura_AllowAnonymous_com_Authorize()
    {
        foreach (var (classe, acao) in Acoes())
        {
            Assert.True(SemLogin(classe, acao) || ComLogin(classe, acao), $"{classe.Name}.{acao.Name} não diz se precisa de login");
            // [AllowAnonymous] na classe anula um [Authorize] na ação: combinação perigosa.
            Assert.False(classe.GetCustomAttribute<AllowAnonymousAttribute>() is not null && acao.GetCustomAttribute<AuthorizeAttribute>() is not null,
                $"{classe.Name}.{acao.Name}: [Authorize] na ação não vale com [AllowAnonymous] na classe");
        }
    }

    [Fact]
    public void Rotas_de_loja_e_administracao_pedem_login()
    {
        foreach (var (classe, acao) in Acoes().Where(x => x.Classe.Name is "ClientesController" or "AdminController" or "VendasController" or "MonitorController"))
            Assert.True(ComLogin(classe, acao) && !SemLogin(classe, acao), $"{classe.Name}.{acao.Name} abriu sem login");
    }

    // ---------- M1: senha ----------

    [Theory]
    [InlineData("curta", "PasswordTooShort")]
    [InlineData("1234567890", "PasswordTooCommon")]
    [InlineData("Senha@1234", "PasswordTooCommon")]
    [InlineData("mariana-2026-salao", "PasswordHasEmail")]
    [InlineData("cafe com bolo na varanda", null)]
    [InlineData("Salao@2026x", null)]
    public void Regra_de_senha(string senha, string? esperado) =>
        Assert.Equal(esperado, RegraDeSenha.Problema(senha, "mariana@gmail.com"));

    [Fact]
    public void Senha_gigante_e_recusada() =>
        Assert.Equal("PasswordTooLong", RegraDeSenha.Problema(new string('a', 129) + "b1c2", null));

    [Fact]
    public void Opcoes_de_senha_exigem_10_sem_obrigar_simbolo()
    {
        var o = new PasswordOptions();
        RegraDeSenha.Aplicar(o);
        Assert.Equal(10, o.RequiredLength);
        Assert.False(o.RequireNonAlphanumeric || o.RequireDigit || o.RequireUppercase || o.RequireLowercase);
    }

    [Fact]
    public async Task Validador_recusa_senha_comum_no_cadastro()
    {
        var (c, _, _) = Montar(comRegraNova: true);
        var r = Assert.IsType<BadRequestObjectResult>(await c.Registrar(new RegisterRequest("nova@loja.com", "1234567890", "16 99999-8888")));
        Assert.Contains("PasswordTooCommon", System.Text.Json.JsonSerializer.Serialize(r.Value));
        Assert.IsType<OkObjectResult>(await c.Registrar(new RegisterRequest("nova@loja.com", "cafe com bolo na varanda", "16 99999-8888")));
    }

    [Fact]
    public void Hash_antigo_de_100_mil_rodadas_e_refeito_no_proximo_login()
    {
        var u = new IdentityUser { Id = "a", UserName = "a@a.com" };
        var antigo = new PasswordHasher<IdentityUser>(Options.Create(new PasswordHasherOptions { IterationCount = 100_000 })).HashPassword(u, "cafe com bolo");
        var novo = new PasswordHasher<IdentityUser>(Options.Create(new PasswordHasherOptions { IterationCount = RegraDeSenha.RodadasDoHash }));
        Assert.Equal(PasswordVerificationResult.SuccessRehashNeeded, novo.VerifyHashedPassword(u, antigo, "cafe com bolo"));
        Assert.Equal(PasswordVerificationResult.Success, novo.VerifyHashedPassword(u, novo.HashPassword(u, "cafe com bolo"), "cafe com bolo"));
    }

    // ---------- B5: e-mail sem conta se comporta igual a conta de verdade ----------

    [Fact]
    public async Task Email_sem_conta_trava_igual_conta_de_verdade()
    {
        var (c, usuarios, _) = Montar();
        await usuarios.CreateAsync(new IdentityUser { UserName = "real@loja.com", Email = "real@loja.com" }, "Senha@123");
        var fantasma = $"fantasma-{Guid.NewGuid():N}@loja.com";

        for (var i = 1; i < AuthController.TentativasAntesDeTravar; i++)
        {
            Assert.IsType<UnauthorizedObjectResult>(await c.Login(new LoginRequest("real@loja.com", "errada")));
            Assert.IsType<UnauthorizedObjectResult>(await c.Login(new LoginRequest(fantasma, "errada")));
        }
        var real = await c.Login(new LoginRequest("real@loja.com", "errada"));
        var falso = await c.Login(new LoginRequest(fantasma, "errada"));
        Assert.Equal(429, Status(real));
        Assert.Equal(429, Status(falso));
        Assert.Equal(Texto(real), Texto(falso));
    }

    // ---------- M5: token de renovação copiado derruba todas as sessões ----------

    [Fact]
    public async Task Reuso_de_token_ja_trocado_encerra_todas_as_sessoes()
    {
        var (c, usuarios, db) = Montar();
        await usuarios.CreateAsync(new IdentityUser { UserName = "dona@loja.com", Email = "dona@loja.com" }, "Senha@123");
        var primeiro = RefreshDe(await c.Login(new LoginRequest("dona@loja.com", "Senha@123")));
        var outroAparelho = RefreshDe(await c.Login(new LoginRequest("dona@loja.com", "Senha@123")));
        var segundo = RefreshDe(await c.Refresh(new RefreshRequest(primeiro)));

        // O token velho foi trocado há 2 minutos: quem o usa agora tem uma cópia.
        foreach (var r in db.RefreshTokens.Where(r => r.RevogadoEm != null))
            r.RevogadoEm = DateTime.UtcNow.AddMinutes(-2);
        await db.SaveChangesAsync();

        Assert.IsType<UnauthorizedResult>(await c.Refresh(new RefreshRequest(primeiro)));
        Assert.IsType<UnauthorizedResult>(await c.Refresh(new RefreshRequest(segundo)));
        Assert.IsType<UnauthorizedResult>(await c.Refresh(new RefreshRequest(outroAparelho)));
        Assert.All(db.RefreshTokens, r => Assert.NotNull(r.RevogadoEm));
    }

    [Fact]
    public async Task Duas_abas_renovando_juntas_nao_derrubam_a_sessao()
    {
        var (c, usuarios, db) = Montar();
        await usuarios.CreateAsync(new IdentityUser { UserName = "bia@loja.com", Email = "bia@loja.com" }, "Senha@123");
        var token = RefreshDe(await c.Login(new LoginRequest("bia@loja.com", "Senha@123")));
        var novo = RefreshDe(await c.Refresh(new RefreshRequest(token)));
        Assert.IsType<UnauthorizedResult>(await c.Refresh(new RefreshRequest(token)));   // a outra aba chega segundos depois
        Assert.IsType<OkObjectResult>(await c.Refresh(new RefreshRequest(novo)));        // a sessão continua
    }

    [Fact]
    public async Task Token_de_quem_clicou_em_Sair_so_e_recusado()
    {
        var (c, usuarios, db) = Montar();
        await usuarios.CreateAsync(new IdentityUser { UserName = "cris@loja.com", Email = "cris@loja.com" }, "Senha@123");
        var celular = RefreshDe(await c.Login(new LoginRequest("cris@loja.com", "Senha@123")));
        var computador = RefreshDe(await c.Login(new LoginRequest("cris@loja.com", "Senha@123")));
        await c.Logout(new LogoutRequest(celular));
        foreach (var r in db.RefreshTokens.Where(r => r.RevogadoEm != null))
            r.RevogadoEm = DateTime.UtcNow.AddMinutes(-10);
        await db.SaveChangesAsync();

        Assert.IsType<UnauthorizedResult>(await c.Refresh(new RefreshRequest(celular)));
        Assert.IsType<OkObjectResult>(await c.Refresh(new RefreshRequest(computador)));   // o outro aparelho segue logado
    }

    // ---------- B2: cabeçalhos da API ----------

    [Fact]
    public void Api_responde_com_protecoes_do_navegador()
    {
        var http = new DefaultHttpContext();
        CabecalhosDeSeguranca.Aplicar(http);
        var h = http.Response.Headers;
        Assert.Equal("nosniff", h["X-Content-Type-Options"]);
        Assert.Equal("DENY", h["X-Frame-Options"]);
        Assert.Equal("no-referrer", h["Referrer-Policy"]);
        Assert.Contains("frame-ancestors 'none'", h["Content-Security-Policy"].ToString());
        Assert.Contains("default-src 'none'", h["Content-Security-Policy"].ToString());
    }

    // ---------- apoio ----------

    private static (AuthController, UserManager<IdentityUser>, AppDbContext) Montar(bool comRegraNova = false)
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var opcoes = new IdentityOptions();
        opcoes.Lockout.MaxFailedAccessAttempts = AuthController.TentativasAntesDeTravar;
        opcoes.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(AuthController.MinutosTravada);
        if (comRegraNova)
            RegraDeSenha.Aplicar(opcoes.Password);
        IPasswordValidator<IdentityUser>[] validadores = comRegraNova
            ? new IPasswordValidator<IdentityUser>[] { new PasswordValidator<IdentityUser>(), new SenhaComumValidator() }
            : new IPasswordValidator<IdentityUser>[] { new PasswordValidator<IdentityUser>() };
        var usuarios = new UserManager<IdentityUser>(new UserStore<IdentityUser>(db), Options.Create(opcoes), new PasswordHasher<IdentityUser>(),
            new[] { new UserValidator<IdentityUser>() }, validadores, new UpperInvariantLookupNormalizer(),
            new IdentityErrorDescriber(), null!, NullLogger<UserManager<IdentityUser>>.Instance);
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Jwt:Key"] = "chave-de-teste-com-mais-de-32-caracteres-123456",
            ["Jwt:Issuer"] = "NexoGestao",
            ["Jwt:Audience"] = "NexoGestao",
            ["Jwt:ExpiresInMinutes"] = "60",
        }).Build();
        var c = new AuthController(usuarios, config, db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };
        return (c, usuarios, db);
    }

    private static int? Status(IActionResult r) => r switch { ObjectResult o => o.StatusCode, StatusCodeResult s => s.StatusCode, _ => null };

    private static string Texto(IActionResult r) => System.Text.Json.JsonSerializer.Serialize((r as ObjectResult)?.Value);

    private static string RefreshDe(IActionResult r)
    {
        var valor = Assert.IsType<OkObjectResult>(r).Value!;
        return (string)valor.GetType().GetProperty("refreshToken")!.GetValue(valor)!;
    }
}
