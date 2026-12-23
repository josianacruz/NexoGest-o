using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using NexoGestao.Api.Auth;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Empresas;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Cadastro conferido (e-mail válido e não repetido), aviso para a administradora a cada loja nova
// e registro de acessos que só ela vê.
public class CadastroEAcessosTests
{
    private sealed class EmailDeTeste : IEnvioDeEmail
    {
        public List<(string Para, string Assunto, string Texto)> Enviados { get; } = new();
        public bool Configurado => true;
        public Task EnviarAsync(string para, string assunto, string texto, string html)
        {
            lock (Enviados) Enviados.Add((para, assunto, texto));
            return Task.CompletedTask;
        }
    }

    private static AppDbContext NovoBanco() =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static UserManager<IdentityUser> Usuarios(AppDbContext db) => new(
        new UserStore<IdentityUser>(db),
        Options.Create(new IdentityOptions()),
        new PasswordHasher<IdentityUser>(),
        new[] { new UserValidator<IdentityUser>() },
        new[] { new PasswordValidator<IdentityUser>() },
        new UpperInvariantLookupNormalizer(),
        new IdentityErrorDescriber(),
        null!,
        NullLogger<UserManager<IdentityUser>>.Instance);

    private static IConfiguration Config() => new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["Admin:Emails"] = "josiana@x.com",
        ["Jwt:Key"] = "chave-de-teste-com-mais-de-32-caracteres-123456",
        ["Jwt:Issuer"] = "NexoGestao",
        ["Jwt:Audience"] = "NexoGestao",
        ["Jwt:ExpiresInMinutes"] = "60",
    }).Build();

    private static AuthController Auth(AppDbContext db) =>
        new(Usuarios(db), Config(), db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };

    private static ClaimsPrincipal Pessoa(string id, string email) =>
        new(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, id), new Claim(ClaimTypes.Email, email), new Claim(NexoGestao.Api.Shared.AdminMaster.ClaimAutenticador, "1") }, "teste"));

    private static EmpresasController Empresas(AppDbContext db, ClaimsPrincipal u, IEnvioDeEmail email)
    {
        var servicos = new ServiceCollection().AddSingleton(Config()).AddSingleton(email).BuildServiceProvider();
        return new EmpresasController(db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = u, RequestServices = servicos } } };
    }

    private static AdminController Admin(AppDbContext db, string email) =>
        new(db, Config()) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = Pessoa("adm", email) } } };

    private static string Json(object? v) => System.Text.Json.JsonSerializer.Serialize(v, new System.Text.Json.JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });

    [Theory]
    [InlineData("naoeumemail")]
    [InlineData("ana@")]
    [InlineData("@gmail.com")]
    [InlineData("ana@gmail")]
    [InlineData("ana silva@gmail.com")]
    [InlineData("ana@@gmail.com")]
    [InlineData("ana@gmail..com")]
    [InlineData("ana@gmail.c")]
    public void Email_que_nao_e_email_e_recusado(string email)
    {
        Assert.NotNull(EmailDoCadastro.Validar(email));
    }

    [Theory]
    [InlineData("maria@gmail.vom", "maria@gmail.com")]
    [InlineData("maria@gmial.com", "maria@gmail.com")]
    [InlineData("maria@gmail.con", "maria@gmail.com")]
    [InlineData("maria@hotmal.com", "maria@hotmail.com")]
    [InlineData("maria@outlok.com", "maria@outlook.com")]
    public void Erro_de_digitacao_comum_sugere_o_certo(string digitado, string certo)
    {
        Assert.Equal($"Confira o e-mail: você quis dizer {certo}?", EmailDoCadastro.Validar(digitado));
    }

    [Theory]
    [InlineData("maria@gmail.com")]
    [InlineData("maria.silva+loja@hotmail.com.br")]
    [InlineData("contato@lojadamaria.com.br")]
    [InlineData("ana@mail.com")]
    [InlineData("ana@ig.com.br")]
    [InlineData("ana@empresa.io")]
    public void Email_bom_passa(string email)
    {
        Assert.Null(EmailDoCadastro.Validar(email));
    }

    [Fact]
    public async Task Cadastro_recusa_email_invalido_e_nao_cria_conta()
    {
        var db = NovoBanco();
        var r = Assert.IsType<BadRequestObjectResult>(await Auth(db).Registrar(new RegisterRequest("maria@gmail.vom", "Senha@123", "16 99999-8888")));
        Assert.Contains("maria@gmail.com", Json(r.Value));
        Assert.Empty(db.Users);
    }

    [Fact]
    public async Task Email_repetido_avisa_que_ja_tem_cadastro_mesmo_com_maiusculas_e_espacos()
    {
        var db = NovoBanco();
        Assert.IsType<OkObjectResult>(await Auth(db).Registrar(new RegisterRequest("ana@loja.com", "Senha@123", "16 99999-8888", "Ana")));

        var r = Assert.IsType<ConflictObjectResult>(await Auth(db).Registrar(new RegisterRequest("  ANA@loja.com ", "Senha@123", "16 99999-8888")));
        Assert.Contains("já tem cadastro", Json(r.Value));
        Assert.Single(db.Users);
    }

    [Fact]
    public async Task Login_aceita_email_com_espaco_e_fica_no_registro_com_nome_e_loja()
    {
        var db = NovoBanco();
        Assert.IsType<OkObjectResult>(await Auth(db).Registrar(new RegisterRequest("ana@loja.com", "Senha@123", "16 99999-8888", "Ana Paula")));
        var id = db.Users.Single().Id;
        db.Empresas.Add(new Empresa { Id = 7, Nome = "Loja da Ana" });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = id, EmpresaId = 7, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();

        Assert.IsType<OkObjectResult>(await Auth(db).Login(new LoginRequest(" ana@loja.com ", "Senha@123")));
        Assert.IsType<UnauthorizedObjectResult>(await Auth(db).Login(new LoginRequest("ana@loja.com", "errada")));

        var registros = db.RegistrosAcesso.OrderBy(r => r.Id).ToList();
        Assert.Equal(new[] { TipoAcesso.ContaCriada, TipoAcesso.Login }, registros.Select(r => r.Tipo));
        var login = registros[1];
        Assert.Equal("Ana Paula", login.Nome);
        Assert.Equal("ana@loja.com", login.Email);
        Assert.Equal("Loja da Ana", login.EmpresaNome);
    }

    [Fact]
    public async Task Loja_nova_avisa_a_administradora_por_email_e_fica_no_registro()
    {
        var db = NovoBanco();
        db.Users.Add(new IdentityUser { Id = "joao", UserName = "joao@x.com", Email = "joao@x.com", PhoneNumber = "5516999998888" });
        db.UserClaims.Add(new IdentityUserClaim<string> { UserId = "joao", ClaimType = AuthController.ClaimNome, ClaimValue = "João" });
        await db.SaveChangesAsync();
        var email = new EmailDeTeste();

        var r = Assert.IsType<OkObjectResult>(await Empresas(db, Pessoa("joao", "joao@x.com"), email).Criar(new CriarEmpresaRequest("  Doces do João ", null, true, TipoNegocio.Comercio)));
        Assert.Contains("\"Nome\":\"Doces do João\"", Json(r.Value));

        for (var i = 0; i < 50 && email.Enviados.Count < 2; i++) await Task.Delay(20);
        var aviso = Assert.Single(email.Enviados, e => e.Para == "josiana@x.com"); // o outro é o de boas-vindas para o João
        Assert.Contains("Doces do João", aviso.Assunto);
        Assert.Contains("Varejo (loja)", aviso.Texto);
        Assert.Contains("João", aviso.Texto);
        Assert.Contains("joao@x.com", aviso.Texto);
        Assert.Contains("5516999998888", aviso.Texto);

        var reg = Assert.Single(db.RegistrosAcesso);
        Assert.Equal(TipoAcesso.LojaCadastrada, reg.Tipo);
        Assert.Equal("Doces do João", reg.EmpresaNome);
    }

    [Fact]
    public async Task Loja_de_teste_da_propria_administradora_nao_manda_aviso()
    {
        var db = NovoBanco();
        db.Users.Add(new IdentityUser { Id = "adm", UserName = "josiana@x.com", Email = "josiana@x.com" });
        await db.SaveChangesAsync();
        var email = new EmailDeTeste();
        Assert.IsType<OkObjectResult>(await Empresas(db, Pessoa("adm", "josiana@x.com"), email).Criar(new CriarEmpresaRequest("Teste", null, true, TipoNegocio.Beleza)));
        await Task.Delay(100);
        Assert.Empty(email.Enviados);
    }

    [Fact]
    public async Task Empresa_com_nome_enorme_ou_ramo_inventado_e_recusada()
    {
        var db = NovoBanco();
        var c = Empresas(db, Pessoa("joao", "joao@x.com"), new EmailDeTeste());
        Assert.IsType<BadRequestObjectResult>(await c.Criar(new CriarEmpresaRequest(new string('x', 500), null, true, TipoNegocio.Comercio)));
        Assert.IsType<BadRequestObjectResult>(await c.Criar(new CriarEmpresaRequest("Loja", null, true, (TipoNegocio)99)));
        Assert.Empty(db.Empresas);
    }

    [Fact]
    public async Task Novos_clientes_e_acessos_so_a_administradora_ve()
    {
        var db = NovoBanco();
        db.Users.Add(new IdentityUser { Id = "joao", UserName = "joao@x.com", Email = "joao@x.com", PhoneNumber = "5516999998888" });
        db.Users.Add(new IdentityUser { Id = "semloja", UserName = "sem@x.com", Email = "sem@x.com" });
        db.UserClaims.Add(new IdentityUserClaim<string> { UserId = "joao", ClaimType = AuthController.ClaimNome, ClaimValue = "João" });
        db.Empresas.Add(new Empresa { Id = 1, Nome = "Doces do João", TipoNegocio = TipoNegocio.Comercio, DataCriacao = DateTime.UtcNow.AddHours(-1) });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "joao", EmpresaId = 1, Papel = PapelUsuario.Dono });
        db.RefreshTokens.Add(new RefreshToken { UsuarioId = "joao", TokenHash = "A", CriadoEm = DateTime.UtcNow.AddMinutes(-50), SubstituidoPorHash = "B" });
        db.RefreshTokens.Add(new RefreshToken { UsuarioId = "joao", TokenHash = "B", CriadoEm = DateTime.UtcNow.AddMinutes(-5) }); // renovação
        db.RegistrosAcesso.Add(new RegistroAcesso { Tipo = TipoAcesso.AbriuCadastro });
        db.RegistrosAcesso.Add(new RegistroAcesso { Tipo = TipoAcesso.Login, Email = "joao@x.com", Nome = "João", EmpresaNome = "Doces do João" });
        await db.SaveChangesAsync();

        Assert.IsType<ForbidResult>(await Admin(db, "joao@x.com").NovosClientes());
        Assert.IsType<ForbidResult>(await Admin(db, "joao@x.com").Acessos());

        var novos = Json(Assert.IsType<OkObjectResult>(await Admin(db, "josiana@x.com").NovosClientes()).Value);
        Assert.Contains("\"Nome\":\"João\"", novos);
        Assert.Contains("\"WhatsApp\":\"5516999998888\"", novos);
        Assert.Contains("\"Entradas\":1", novos);          // a renovação não conta como entrada
        Assert.Contains("\"SemLoja\":1", novos);
        Assert.Contains("\"Ramo\":\"Varejo (loja)\"", novos);

        var acessos = Json(Assert.IsType<OkObjectResult>(await Admin(db, "josiana@x.com").Acessos()).Value);
        Assert.Contains("\"AbriramCadastro\":{\"Hoje\":1,\"Periodo\":1}", acessos);
        Assert.Contains("\"Tipo\":\"Login\"", acessos);
        Assert.DoesNotContain("AbriuCadastro\",", acessos); // visita não aparece como linha (não tem dado de ninguém)
    }

    [Fact]
    public async Task Visita_na_tela_de_cadastro_so_conta()
    {
        var db = NovoBanco();
        Assert.IsType<NoContentResult>(await new VisitaDoCadastroController(db).AbriuCadastro());
        var r = Assert.Single(db.RegistrosAcesso);
        Assert.Equal(TipoAcesso.AbriuCadastro, r.Tipo);
        Assert.Null(r.Email);
        Assert.Null(r.UsuarioId);
    }
}
