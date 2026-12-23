using System.Security.Claims;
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
using NexoGestao.Api.Domain;
using NexoGestao.Api.Empresas;
using Xunit;

namespace NexoGestao.Tests;

// Cadastro novo exige telefone com DDD, e a administradora vê esse telefone na tela Administração.
public class TelefoneNoCadastroTests
{
    private static (AuthController Controle, UserManager<IdentityUser> Usuarios, AppDbContext Db) Montar()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var usuarios = new UserManager<IdentityUser>(
            new UserStore<IdentityUser>(db),
            Options.Create(new IdentityOptions()),
            new PasswordHasher<IdentityUser>(),
            new[] { new UserValidator<IdentityUser>() },
            new[] { new PasswordValidator<IdentityUser>() },
            new UpperInvariantLookupNormalizer(),
            new IdentityErrorDescriber(),
            null!,
            NullLogger<UserManager<IdentityUser>>.Instance);
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        var controle = new AuthController(usuarios, config, db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };
        return (controle, usuarios, db);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("9999-9999")]       // sem DDD
    [InlineData("(01) 99999-8888")] // DDD não começa com 0
    public async Task Sem_telefone_valido_a_conta_nao_e_criada(string? telefone)
    {
        var (controle, usuarios, _) = Montar();

        var r = Assert.IsType<BadRequestObjectResult>(await controle.Registrar(new RegisterRequest("nova@loja.com", "Senha@123", telefone)));

        Assert.Contains("telefone", System.Text.Json.JsonSerializer.Serialize(r.Value));
        Assert.Null(await usuarios.FindByEmailAsync("nova@loja.com"));
    }

    [Theory]
    [InlineData("(16) 99999-8888", "5516999998888")]
    [InlineData("16 3333-4444", "551633334444")]
    [InlineData("+55 16 99999-8888", "5516999998888")]
    public async Task Telefone_com_DDD_fica_guardado_na_conta(string telefone, string esperado)
    {
        var (controle, usuarios, _) = Montar();

        Assert.IsType<OkObjectResult>(await controle.Registrar(new RegisterRequest("nova@loja.com", "Senha@123", telefone)));

        var conta = await usuarios.FindByEmailAsync("nova@loja.com");
        Assert.NotNull(conta);
        Assert.Equal(esperado, conta!.PhoneNumber);
    }

    [Fact]
    public async Task Administradora_ve_o_telefone_da_dona_e_conta_antiga_sem_telefone_nao_quebra()
    {
        var (_, _, db) = Montar();
        db.Users.Add(new IdentityUser { Id = "nova", UserName = "nova@loja.com", Email = "nova@loja.com", PhoneNumber = "5516999998888" });
        db.Users.Add(new IdentityUser { Id = "antiga", UserName = "antiga@loja.com", Email = "antiga@loja.com" });
        db.Empresas.Add(new Empresa { Id = 1, Nome = "Loja Nova" });
        db.Empresas.Add(new Empresa { Id = 2, Nome = "Loja Antiga" });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "nova", EmpresaId = 1, Papel = PapelUsuario.Dono });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "antiga", EmpresaId = 2, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();

        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Admin:Emails"] = "josiana@x.com" }).Build();
        var u = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, "adm"), new Claim(ClaimTypes.Email, "josiana@x.com"), new Claim(NexoGestao.Api.Shared.AdminMaster.ClaimAutenticador, "1") }, "teste"));
        var admin = new AdminController(db, cfg) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = u } } };

        var json = System.Text.Json.JsonSerializer.Serialize(Assert.IsType<OkObjectResult>(await admin.Listar()).Value);

        Assert.Contains("\"Nome\":\"Loja Nova\"", json);
        Assert.Contains("\"Telefones\":[\"5516999998888\"]", json);
        Assert.Contains("\"Telefones\":[]", json);
    }
}
