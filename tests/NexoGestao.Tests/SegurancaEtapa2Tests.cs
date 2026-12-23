using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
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

// Auditoria de segurança, etapa 2: código por e-mail em aparelho novo, aparelho confiável, app autenticador com códigos
// de recuperação (obrigatório para a administradora), de onde veio cada entrada e aviso de ataque.
public class SegurancaEtapa2Tests
{
    private const string Chave = "chave-de-teste-com-mais-de-32-caracteres-123456";
    private static readonly DateTime Agora = new(2026, 12, 22, 12, 0, 0, DateTimeKind.Utc);

    // ---------- desafio e aparelho confiável ----------

    [Fact]
    public async Task Desafio_vale_10_minutos_e_morre_com_a_troca_de_senha()
    {
        var d = SegundaEtapa.GerarDesafio("u1", SegundaEtapa.TipoEmail, true, "carimbo", Chave, Agora);
        var ok = await SegundaEtapa.ConferirDesafioAsync(d, Chave, Agora.AddMinutes(9), _ => Task.FromResult<string?>("carimbo"));
        Assert.Equal(new SegundaEtapa.Desafio("u1", SegundaEtapa.TipoEmail, true), ok);
        Assert.Null(await SegundaEtapa.ConferirDesafioAsync(d, Chave, Agora.AddMinutes(11), _ => Task.FromResult<string?>("carimbo")));
        Assert.Null(await SegundaEtapa.ConferirDesafioAsync(d, Chave, Agora, _ => Task.FromResult<string?>("carimbo-novo")));
        Assert.Null(await SegundaEtapa.ConferirDesafioAsync(d, "outra-chave-com-mais-de-32-caracteres-999999", Agora, _ => Task.FromResult<string?>("carimbo")));
        Assert.Null(await SegundaEtapa.ConferirDesafioAsync(d[..^2] + "xx", Chave, Agora, _ => Task.FromResult<string?>("carimbo")));
    }

    [Fact]
    public async Task Selo_do_aparelho_vale_30_dias_so_para_a_mesma_conta()
    {
        var selo = SegundaEtapa.GerarSeloDoAparelho("u1", "c", Chave, Agora);
        Assert.True(await SegundaEtapa.AparelhoConfiavelAsync(selo, "u1", "c", Chave, Agora.AddDays(364)));
        Assert.False(await SegundaEtapa.AparelhoConfiavelAsync(selo, "u1", "c", Chave, Agora.AddDays(366)));
        Assert.False(await SegundaEtapa.AparelhoConfiavelAsync(selo, "u2", "c", Chave, Agora));
        Assert.False(await SegundaEtapa.AparelhoConfiavelAsync(selo, "u1", "senha-trocada", Chave, Agora));
        Assert.False(await SegundaEtapa.AparelhoConfiavelAsync(null, "u1", "c", Chave, Agora));
        // O selo não serve como desafio (propósitos separados).
        Assert.Null(await SegundaEtapa.ConferirDesafioAsync(selo, Chave, Agora, _ => Task.FromResult<string?>("c")));
    }

    // ---------- código por e-mail ----------

    [Fact]
    public void Codigo_do_email_vale_uma_vez_10_minutos_e_5_tentativas()
    {
        var guardado = SegundaEtapa.GuardarCodigo("u1", "123456", Chave, Agora);
        Assert.DoesNotContain("123456", guardado);   // só o hash fica guardado
        Assert.Equal(SegundaEtapa.ResultadoDoCodigo.Certo, SegundaEtapa.ConferirCodigo(guardado, "u1", "123 456", Chave, Agora.AddMinutes(5)).Resultado);
        Assert.Equal(SegundaEtapa.ResultadoDoCodigo.VencidoOuEsgotado, SegundaEtapa.ConferirCodigo(guardado, "u1", "123456", Chave, Agora.AddMinutes(11)).Resultado);
        Assert.Equal(SegundaEtapa.ResultadoDoCodigo.Errado, SegundaEtapa.ConferirCodigo(guardado, "u2", "123456", Chave, Agora).Resultado);

        var atual = guardado;
        for (var i = 1; i < SegundaEtapa.TentativasDoCodigo; i++)
        {
            var (r, g) = SegundaEtapa.ConferirCodigo(atual, "u1", "000000", Chave, Agora);
            Assert.Equal(SegundaEtapa.ResultadoDoCodigo.Errado, r);
            atual = g;
        }
        var (ultimo, apagar) = SegundaEtapa.ConferirCodigo(atual, "u1", "000000", Chave, Agora);
        Assert.Equal(SegundaEtapa.ResultadoDoCodigo.VencidoOuEsgotado, ultimo);
        Assert.Null(apagar);
    }

    [Fact]
    public void Email_aparece_mascarado() => Assert.Equal("jo•••••@gmail.com", SegundaEtapa.MascararEmail("josiana@gmail.com"));

    // ---------- app autenticador ----------

    [Fact]
    public void Codigo_do_app_segue_o_padrao_RFC_6238()
    {
        var chave = SegundaEtapa.ParaBase32(Encoding.ASCII.GetBytes("12345678901234567890"));
        Assert.Equal("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", chave);
        Assert.Equal("287082", SegundaEtapa.CodigoDoApp(chave, 59 / 30));
        Assert.Equal("081804", SegundaEtapa.CodigoDoApp(chave, 1111111109 / 30));
    }

    [Fact]
    public void Codigo_do_app_aceita_30_segundos_de_folga_e_nunca_o_mesmo_duas_vezes()
    {
        var chave = SegundaEtapa.NovaChaveDoApp();
        var passo = SegundaEtapa.PassoDe(Agora);
        Assert.Equal(passo, SegundaEtapa.ConferirCodigoDoApp(chave, SegundaEtapa.CodigoDoApp(chave, passo), Agora, 0));
        Assert.Equal(passo - 1, SegundaEtapa.ConferirCodigoDoApp(chave, SegundaEtapa.CodigoDoApp(chave, passo - 1), Agora, 0));
        Assert.Null(SegundaEtapa.ConferirCodigoDoApp(chave, SegundaEtapa.CodigoDoApp(chave, passo - 3), Agora, 0));
        Assert.Null(SegundaEtapa.ConferirCodigoDoApp(chave, SegundaEtapa.CodigoDoApp(chave, passo), Agora, passo));   // já usado
    }

    [Fact]
    public void Codigo_de_recuperacao_vale_uma_vez()
    {
        var codigos = SegundaEtapa.NovosCodigosDeRecuperacao();
        Assert.Equal(10, codigos.Distinct().Count());
        var guardado = SegundaEtapa.GuardarRecuperacao(codigos);
        Assert.DoesNotContain(codigos[0], guardado);
        var depois = SegundaEtapa.UsarRecuperacao(guardado, codigos[0].ToUpperInvariant());
        Assert.NotNull(depois);
        Assert.Equal(9, SegundaEtapa.QuantosRestam(depois));
        Assert.Null(SegundaEtapa.UsarRecuperacao(depois, codigos[0]));
    }

    // ---------- login de ponta a ponta ----------

    [Fact]
    public async Task Aparelho_novo_pede_codigo_por_email_e_depois_entra_so_com_a_senha()
    {
        var (auth, usuarios, _, email) = Montar();
        await usuarios.CreateAsync(new IdentityUser { UserName = "dona@loja.com", Email = "dona@loja.com" }, "cafe com bolo");

        var primeira = Valor(await auth.Login(new LoginRequest("dona@loja.com", "cafe com bolo")));
        Assert.Equal("email", Ler(primeira, "etapa"));
        var desafio = Ler(primeira, "desafio")!;
        var codigo = await CodigoDoEmail(email, "dona@loja.com");

        Assert.IsType<UnauthorizedObjectResult>(await auth.VerificarEntrada(new VerificarEntradaRequest(desafio, codigo == "000000" ? "111111" : "000000")));
        var entrou = Valor(await auth.VerificarEntrada(new VerificarEntradaRequest(desafio, codigo)));
        Assert.NotNull(Ler(entrou, "token"));
        var selo = Ler(entrou, "aparelho");
        Assert.NotNull(selo);
        Assert.True((await usuarios.FindByEmailAsync("dona@loja.com"))!.EmailConfirmed);   // código no e-mail confirma o e-mail
        for (var i = 0; i < 100 && !email.Enviados.ToArray().Any(e => e.Para == "dona@loja.com" && e.Assunto.Contains("aparelho novo")); i++)
            await Task.Delay(20);
        Assert.Contains(email.Enviados.ToArray(), e => e.Para == "dona@loja.com" && e.Assunto.Contains("aparelho novo"));

        // O mesmo código não serve de novo.
        Assert.IsType<BadRequestObjectResult>(await auth.VerificarEntrada(new VerificarEntradaRequest(desafio, codigo)));

        // No aparelho já conhecido: só a senha.
        var segunda = Valor(await auth.Login(new LoginRequest("dona@loja.com", "cafe com bolo", selo)));
        Assert.NotNull(Ler(segunda, "token"));
        Assert.Null(Ler(segunda, "etapa"));
    }

    [Fact]
    public async Task Sem_envio_de_email_ligado_o_login_continua_so_com_a_senha()
    {
        var (auth, usuarios, _, email) = Montar(emailLigado: false);
        await usuarios.CreateAsync(new IdentityUser { UserName = "bia@loja.com", Email = "bia@loja.com" }, "cafe com bolo");
        Assert.NotNull(Ler(Valor(await auth.Login(new LoginRequest("bia@loja.com", "cafe com bolo"))), "token"));
    }

    [Fact]
    public async Task Administradora_so_vira_administradora_com_o_app_autenticador()
    {
        var (auth, usuarios, db, email) = Montar(admins: "adm@nexo.com");
        await usuarios.CreateAsync(new IdentityUser { UserName = "adm@nexo.com", Email = "adm@nexo.com" }, "cafe com bolo");
        var adm = (await usuarios.FindByEmailAsync("adm@nexo.com"))!;

        // Antes do app: entra (com código do e-mail), mas o login não tem a marca de administradora.
        var p = Valor(await auth.Login(new LoginRequest("adm@nexo.com", "cafe com bolo")));
        var entrou = Valor(await auth.VerificarEntrada(new VerificarEntradaRequest(Ler(p, "desafio")!, await CodigoDoEmail(email, "adm@nexo.com"))));
        Assert.Equal(true, entrou.GetType().GetProperty("precisaLigarAutenticador")!.GetValue(entrou));
        Assert.False(AdminMaster.Eh(Principal(Ler(entrou, "token")!), Config("adm@nexo.com")));

        // Liga o app.
        var seg = Seguranca(usuarios, db, adm.Id, "adm@nexo.com");
        var inicio = Valor(await seg.Iniciar());
        var chaveApp = Ler(inicio, "chave")!.Replace(" ", "");
        Assert.StartsWith("otpauth://totp/", Ler(inicio, "link"));
        var agora = DateTime.UtcNow;
        Assert.IsType<BadRequestObjectResult>(await seg.Ativar(new CodigoRequest("000000" == SegundaEtapa.CodigoDoApp(chaveApp, SegundaEtapa.PassoDe(agora)) ? "111111" : "000000")));
        var ativou = Valor(await seg.Ativar(new CodigoRequest(SegundaEtapa.CodigoDoApp(chaveApp, SegundaEtapa.PassoDe(agora)))));
        var recuperacao = (List<string>)ativou.GetType().GetProperty("codigosDeRecuperacao")!.GetValue(ativou)!;
        Assert.Equal(10, recuperacao.Count);
        Assert.True(AdminMaster.Eh(Principal(Ler(ativou, "token")!), Config("adm@nexo.com")));
        // As sessões de antes de ligar o app foram encerradas.
        Assert.IsType<UnauthorizedResult>(await auth.Refresh(new RefreshRequest(Ler(entrou, "refreshToken")!)));

        // O selo de antes de ligar o app não vale mais: pede o código do app.
        var comApp = Valor(await auth.Login(new LoginRequest("adm@nexo.com", "cafe com bolo", Ler(entrou, "aparelho"))));
        Assert.Equal("app", Ler(comApp, "etapa"));
        var proximo = SegundaEtapa.CodigoDoApp(chaveApp, SegundaEtapa.PassoDe(DateTime.UtcNow) + 1);
        var final = Valor(await auth.VerificarEntrada(new VerificarEntradaRequest(Ler(comApp, "desafio")!, proximo)));
        Assert.True(AdminMaster.Eh(Principal(Ler(final, "token")!), Config("adm@nexo.com")));

        // Neste aparelho, já lembrado, só a senha basta, e ela continua administradora.
        var lembrado = Ler(final, "aparelho");
        Assert.NotNull(lembrado);
        var deNovo = Valor(await auth.Login(new LoginRequest("adm@nexo.com", "cafe com bolo", lembrado)));
        Assert.Null(Ler(deNovo, "etapa"));
        Assert.True(AdminMaster.Eh(Principal(Ler(deNovo, "token")!), Config("adm@nexo.com")));
        Assert.NotNull(Ler(deNovo, "aparelho"));                               // selo renovado a cada entrada

        // O selo que veio ao ligar o app também vale neste aparelho.
        Assert.Null(Ler(Valor(await auth.Login(new LoginRequest("adm@nexo.com", "cafe com bolo", Ler(ativou, "aparelho")))), "etapa"));

        // "Esquecer meus outros aparelhos": o selo antigo volta a pedir o código; o novo deste aparelho vale.
        var esqueceu = Valor(await Seguranca(usuarios, db, adm.Id, "adm@nexo.com").EsquecerAparelhos());
        Assert.Equal("app", Ler(Valor(await auth.Login(new LoginRequest("adm@nexo.com", "cafe com bolo", lembrado))), "etapa"));
        Assert.Null(Ler(Valor(await auth.Login(new LoginRequest("adm@nexo.com", "cafe com bolo", Ler(esqueceu, "aparelho")))), "etapa"));

        // Celular perdido: um código de recuperação entra uma vez.
        var outra = Valor(await auth.Login(new LoginRequest("adm@nexo.com", "cafe com bolo")));
        Assert.NotNull(Ler(Valor(await auth.VerificarEntrada(new VerificarEntradaRequest(Ler(outra, "desafio")!, recuperacao[0]))), "token"));
        var denovo = Valor(await auth.Login(new LoginRequest("adm@nexo.com", "cafe com bolo")));
        Assert.IsType<UnauthorizedObjectResult>(await auth.VerificarEntrada(new VerificarEntradaRequest(Ler(denovo, "desafio")!, recuperacao[0])));
    }

    [Fact]
    public void Email_na_lista_sem_a_marca_do_app_nao_e_administradora()
    {
        var cfg = Config("adm@nexo.com");
        var semApp = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.Email, "adm@nexo.com") }, "t"));
        var comApp = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.Email, "adm@nexo.com"), new Claim(AdminMaster.ClaimAutenticador, "1") }, "t"));
        var outra = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.Email, "x@nexo.com"), new Claim(AdminMaster.ClaimAutenticador, "1") }, "t"));
        Assert.False(AdminMaster.Eh(semApp, cfg));
        Assert.True(AdminMaster.Eh(comApp, cfg));
        Assert.False(AdminMaster.Eh(outra, cfg));
    }

    // ---------- de onde veio a entrada e aviso de ataque ----------

    [Theory]
    [InlineData("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", "iPhone · Safari")]
    [InlineData("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36", "Android · Chrome")]
    [InlineData("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0", "Windows · Edge")]
    [InlineData("curl/8.5.0", "Outro · Programa (não é navegador)")]
    public void Aparelho_vira_resumo_curto(string navegador, string esperado) => Assert.Equal(esperado, LocalDoAcesso.DescreverAparelho(navegador));

    [Theory]
    [InlineData("200.150.10.1", true)]
    [InlineData("10.0.0.5", false)]
    [InlineData("192.168.1.10", false)]
    [InlineData("127.0.0.1", false)]
    [InlineData("100.64.0.1", false)]
    [InlineData("isso não é ip", false)]
    public void So_ip_publico_e_consultado(string ip, bool publico) => Assert.Equal(publico, LocalDoAcesso.EhIpPublico(ip));

    [Fact]
    public void Muitas_senhas_erradas_do_mesmo_ip_avisam_uma_vez_por_hora()
    {
        var ip = $"203.0.113.{Random.Shared.Next(1, 250)}-{Guid.NewGuid():N}";
        for (var i = 1; i < AlertaDeAtaque.ContasSuspeitas; i++)
            Assert.False(AlertaDeAtaque.SenhaErrada(ip, $"c{i}@x.com", Agora, out _));
        Assert.True(AlertaDeAtaque.SenhaErrada(ip, "c5@x.com", Agora, out var resumo));   // 5 contas diferentes
        Assert.Contains("5 conta", resumo);
        Assert.False(AlertaDeAtaque.SenhaErrada(ip, "c6@x.com", Agora.AddMinutes(1), out _));   // já avisou nesta hora

        var outro = $"198.51.100.{Guid.NewGuid():N}";
        for (var i = 1; i < AlertaDeAtaque.ErrosSuspeitos; i++)
            Assert.False(AlertaDeAtaque.SenhaErrada(outro, "uma@x.com", Agora, out _));
        Assert.True(AlertaDeAtaque.SenhaErrada(outro, "uma@x.com", Agora, out _));   // 20 erros na mesma conta
    }

    [Fact]
    public void Banco_e_migracoes_estao_em_dia_com_o_codigo()
    {
        using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseNpgsql("Host=localhost;Database=x;Username=x;Password=x").Options);
        Assert.False(db.Database.HasPendingModelChanges(), "O modelo mudou e falta migração (ou o AppDbContextModelSnapshot está desatualizado).");
    }

    // ---------- apoio ----------

    private sealed class EmailFalso : IEnvioDeEmail
    {
        public bool Ligado { get; init; } = true;
        public bool Configurado => Ligado;
        public List<(string Para, string Assunto, string Texto)> Enviados { get; } = new();
        public Task EnviarAsync(string para, string assunto, string texto, string html)
        {
            lock (Enviados) Enviados.Add((para, assunto, texto));
            return Task.CompletedTask;
        }
    }

    private static IConfiguration Config(string? admins = null) => new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["Jwt:Key"] = Chave,
        ["Jwt:Issuer"] = "NexoGestao",
        ["Jwt:Audience"] = "NexoGestao",
        ["Jwt:ExpiresInMinutes"] = "60",
        ["Admin:Emails"] = admins,
    }).Build();

    private static (AuthController, UserManager<IdentityUser>, AppDbContext, EmailFalso) Montar(bool emailLigado = true, string? admins = null)
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var usuarios = Usuarios(db);
        var email = new EmailFalso { Ligado = emailLigado };
        var auth = new AuthController(usuarios, Config(admins), db, email) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };
        return (auth, usuarios, db, email);
    }

    private static UserManager<IdentityUser> Usuarios(AppDbContext db)
    {
        var opcoes = new IdentityOptions();
        opcoes.Lockout.MaxFailedAccessAttempts = AuthController.TentativasAntesDeTravar;
        RegraDeSenha.Aplicar(opcoes.Password);
        return new UserManager<IdentityUser>(new UserStore<IdentityUser>(db), Options.Create(opcoes), new PasswordHasher<IdentityUser>(),
            new[] { new UserValidator<IdentityUser>() }, new IPasswordValidator<IdentityUser>[] { new PasswordValidator<IdentityUser>(), new SenhaComumValidator() },
            new UpperInvariantLookupNormalizer(), new IdentityErrorDescriber(), null!, NullLogger<UserManager<IdentityUser>>.Instance);
    }

    private static SegurancaDaContaController Seguranca(UserManager<IdentityUser> usuarios, AppDbContext db, string id, string email) =>
        new(usuarios, Config("adm@nexo.com"), db)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, id), new Claim(ClaimTypes.Email, email) }, "teste")),
                },
            },
        };

    private static ClaimsPrincipal Principal(string jwt) =>
        new(new ClaimsIdentity(new JwtSecurityTokenHandler().ReadJwtToken(jwt).Claims.Select(c => c.Type == "email" ? new Claim(ClaimTypes.Email, c.Value) : c), "jwt"));

    private static object Valor(IActionResult r) => Assert.IsType<OkObjectResult>(r).Value!;

    private static string? Ler(object valor, string nome) => valor.GetType().GetProperty(nome)?.GetValue(valor) as string;

    private static async Task<string> CodigoDoEmail(EmailFalso email, string para)
    {
        for (var i = 0; i < 100; i++)
        {
            lock (email.Enviados)
            {
                var achado = email.Enviados.LastOrDefault(e => e.Para == para && e.Assunto.Contains("seu código"));
                if (achado.Texto is not null)
                {
                    email.Enviados.Remove(achado);
                    return SegundaEtapa.SoNumeros(achado.Texto.Split("é: ")[1].Split('\n')[0]);
                }
            }
            await Task.Delay(20);
        }
        throw new Xunit.Sdk.XunitException("O e-mail com o código não chegou.");
    }
}
