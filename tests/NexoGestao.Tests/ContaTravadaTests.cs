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
using Xunit;

namespace NexoGestao.Tests;

// Senha errada várias vezes seguidas na mesma conta trava só essa conta por um tempo.
public class ContaTravadaTests
{
    private static (AuthController, UserManager<IdentityUser>) Montar()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var opcoes = new IdentityOptions();
        opcoes.Lockout.MaxFailedAccessAttempts = AuthController.TentativasAntesDeTravar;
        opcoes.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(AuthController.MinutosTravada);
        var usuarios = new UserManager<IdentityUser>(new UserStore<IdentityUser>(db), Options.Create(opcoes), new PasswordHasher<IdentityUser>(),
            new[] { new UserValidator<IdentityUser>() }, new[] { new PasswordValidator<IdentityUser>() }, new UpperInvariantLookupNormalizer(),
            new IdentityErrorDescriber(), null!, NullLogger<UserManager<IdentityUser>>.Instance);
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Jwt:Key"] = "chave-de-teste-com-mais-de-32-caracteres-123456",
            ["Jwt:Issuer"] = "NexoGestao",
            ["Jwt:Audience"] = "NexoGestao",
            ["Jwt:ExpiresInMinutes"] = "60",
        }).Build();
        return (new AuthController(usuarios, config, db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } }, usuarios);
    }

    private static int? Status(IActionResult r) => r switch { ObjectResult o => o.StatusCode, StatusCodeResult s => s.StatusCode, _ => null };

    [Fact]
    public async Task Oito_senhas_erradas_travam_a_conta_e_ate_a_certa_espera()
    {
        var (c, usuarios) = Montar();
        var conta = new IdentityUser { UserName = "ana@loja.com", Email = "ana@loja.com", LockoutEnabled = false }; // conta antiga, sem trava
        await usuarios.CreateAsync(conta, "Senha@123");

        for (var i = 1; i < AuthController.TentativasAntesDeTravar; i++)
            Assert.IsType<UnauthorizedObjectResult>(await c.Login(new LoginRequest("ana@loja.com", "errada")));
        Assert.Equal(429, Status(await c.Login(new LoginRequest("ana@loja.com", "errada"))));
        Assert.Equal(429, Status(await c.Login(new LoginRequest("ana@loja.com", "Senha@123"))));
    }

    [Fact]
    public async Task Acertar_a_senha_zera_as_tentativas()
    {
        var (c, usuarios) = Montar();
        await usuarios.CreateAsync(new IdentityUser { UserName = "bia@loja.com", Email = "bia@loja.com" }, "Senha@123");
        for (var rodada = 0; rodada < 3; rodada++)
        {
            for (var i = 1; i < AuthController.TentativasAntesDeTravar; i++)
                await c.Login(new LoginRequest("bia@loja.com", "errada"));
            Assert.IsType<OkObjectResult>(await c.Login(new LoginRequest("bia@loja.com", "Senha@123")));
        }
    }

    [Fact]
    public async Task Email_que_nao_existe_responde_igual_a_senha_errada()
    {
        var (c, _) = Montar();
        var r = Assert.IsType<UnauthorizedObjectResult>(await c.Login(new LoginRequest("ninguem@loja.com", "Senha@123")));
        Assert.Contains("E-mail ou senha inválidos", System.Text.Json.JsonSerializer.Serialize(r.Value, new System.Text.Json.JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }));
    }
}
