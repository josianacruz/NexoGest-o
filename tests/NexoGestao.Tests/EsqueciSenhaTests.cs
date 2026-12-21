using System.Text.Json;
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
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// "Esqueci minha senha": o link chega só para o dono do e-mail, vale uma vez, vence em 30 minutos, não diz quem tem
// conta e aponta só para o próprio site.
public class EsqueciSenhaTests
{
    private const string Chave = "chave-de-teste-com-mais-de-32-caracteres-ok!!";

    private sealed class EmailFalso : IEnvioDeEmail
    {
        public bool Ligado { get; set; } = true;
        public bool Configurado => Ligado;
        public List<(string Para, string Texto)> Enviados { get; } = new();
        public Task EnviarAsync(string para, string assunto, string texto, string html)
        {
            lock (Enviados) Enviados.Add((para, texto));
            return Task.CompletedTask;
        }
    }

    private static (AuthController Controle, UserManager<IdentityUser> Usuarios, AppDbContext Db, EmailFalso Email) Montar(string? origem = null, bool emailLigado = true, string? siteUrl = null)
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
        var itens = new Dictionary<string, string?> { ["Jwt:Key"] = Chave };
        if (siteUrl is not null)
            itens["Site:Url"] = siteUrl;
        var config = new ConfigurationBuilder().AddInMemoryCollection(itens).Build();
        var email = new EmailFalso { Ligado = emailLigado };
        var http = new DefaultHttpContext();
        if (origem is not null)
            http.Request.Headers.Origin = origem;
        var controle = new AuthController(usuarios, config, db, email) { ControllerContext = new ControllerContext { HttpContext = http } };
        return (controle, usuarios, db, email);
    }

    private static string Mensagem(IActionResult r) =>
        JsonSerializer.Serialize(((ObjectResult)r).Value);

    private static async Task<string> EsperarCodigo(EmailFalso email)
    {
        for (var i = 0; i < 50 && email.Enviados.Count == 0; i++)
            await Task.Delay(20);
        var texto = Assert.Single(email.Enviados).Texto;
        var inicio = texto.IndexOf("codigo=", StringComparison.Ordinal) + "codigo=".Length;
        var fim = texto.IndexOfAny(new[] { '\n', ' ' }, inicio);
        return Uri.UnescapeDataString(texto[inicio..(fim < 0 ? texto.Length : fim)]);
    }

    [Fact]
    public async Task Resposta_e_igual_com_ou_sem_conta_e_so_o_dono_recebe_o_link()
    {
        var (controle, usuarios, _, email) = Montar();
        await usuarios.CreateAsync(new IdentityUser { UserName = "dona@salao.com", Email = "dona@salao.com" }, "Antiga@123");

        var comConta = Assert.IsType<OkObjectResult>(await controle.EsqueciSenha(new EsqueciSenhaRequest("dona@salao.com")));
        var semConta = Assert.IsType<OkObjectResult>(await controle.EsqueciSenha(new EsqueciSenhaRequest("ninguem@x.com")));
        Assert.Equal(Mensagem(comConta), Mensagem(semConta));

        await EsperarCodigo(email);
        Assert.Equal("dona@salao.com", Assert.Single(email.Enviados).Para);
    }

    [Fact]
    public async Task Link_troca_a_senha_uma_vez_so_e_encerra_as_sessoes()
    {
        var (controle, usuarios, db, email) = Montar();
        var dona = new IdentityUser { UserName = "dona@salao.com", Email = "dona@salao.com" };
        await usuarios.CreateAsync(dona, "Antiga@123");
        db.RefreshTokens.Add(new RefreshToken { UsuarioId = dona.Id, TokenHash = "x", ExpiraEm = DateTime.UtcNow.AddDays(10) });
        await db.SaveChangesAsync();

        await controle.EsqueciSenha(new EsqueciSenhaRequest("dona@salao.com"));
        var codigo = await EsperarCodigo(email);

        Assert.IsType<BadRequestObjectResult>(await controle.NovaSenha(new NovaSenhaRequest(codigo, "fraca")));   // senha fraca não passa
        Assert.IsType<OkObjectResult>(await controle.NovaSenha(new NovaSenhaRequest(codigo, "Nova@2026")));

        var atualizada = (await usuarios.FindByEmailAsync("dona@salao.com"))!;
        Assert.True(await usuarios.CheckPasswordAsync(atualizada, "Nova@2026"));
        Assert.False(await usuarios.CheckPasswordAsync(atualizada, "Antiga@123"));
        Assert.All(db.RefreshTokens, r => Assert.NotNull(r.RevogadoEm));

        // O mesmo link não serve de novo.
        Assert.IsType<BadRequestObjectResult>(await controle.NovaSenha(new NovaSenhaRequest(codigo, "Outra@2026")));
    }

    [Fact]
    public async Task Link_vencido_ou_alterado_nao_serve()
    {
        var (controle, usuarios, _, _) = Montar();
        var dona = new IdentityUser { UserName = "dona@salao.com", Email = "dona@salao.com" };
        await usuarios.CreateAsync(dona, "Antiga@123");
        var carimbo = (await usuarios.FindByIdAsync(dona.Id))!.SecurityStamp;

        var vencido = LinkDeNovaSenha.Gerar(dona.Id, carimbo, Chave, DateTime.UtcNow.AddHours(-1));
        Assert.IsType<BadRequestObjectResult>(await controle.NovaSenha(new NovaSenhaRequest(vencido, "Nova@2026")));

        var bom = LinkDeNovaSenha.Gerar(dona.Id, carimbo, Chave, DateTime.UtcNow);
        var alterado = bom[..^2] + (bom[^2] == 'A' ? "B" : "A") + bom[^1];
        Assert.IsType<BadRequestObjectResult>(await controle.NovaSenha(new NovaSenhaRequest(alterado, "Nova@2026")));
        Assert.IsType<BadRequestObjectResult>(await controle.NovaSenha(new NovaSenhaRequest("lixo", "Nova@2026")));

        // Assinado com outra chave (de outro sistema) não vale.
        var deFora = LinkDeNovaSenha.Gerar(dona.Id, carimbo, "outra-chave-qualquer-com-muitos-caracteres!!", DateTime.UtcNow);
        Assert.IsType<BadRequestObjectResult>(await controle.NovaSenha(new NovaSenhaRequest(deFora, "Nova@2026")));
        Assert.True(await usuarios.CheckPasswordAsync((await usuarios.FindByIdAsync(dona.Id))!, "Antiga@123"));
    }

    [Theory]
    [InlineData("https://site-falso.com", "https://nexo-gest-o-wheat.vercel.app/nova-senha")]       // endereço de fora: ignorado
    [InlineData("https://nexogestao-app.vercel.app", "https://nexogestao-app.vercel.app/nova-senha")] // endereço do próprio site
    [InlineData(null, "https://nexo-gest-o-wheat.vercel.app/nova-senha")]
    public async Task Link_aponta_so_para_o_proprio_site(string? origem, string esperado)
    {
        var (controle, usuarios, _, email) = Montar(origem);
        await usuarios.CreateAsync(new IdentityUser { UserName = "dona@salao.com", Email = "dona@salao.com" }, "Antiga@123");
        await controle.EsqueciSenha(new EsqueciSenhaRequest("dona@salao.com"));
        await EsperarCodigo(email);
        Assert.Contains(esperado + "?codigo=", email.Enviados[0].Texto);
    }

    [Fact]
    public async Task Sem_email_configurado_avisa_e_nao_envia()
    {
        var (controle, usuarios, _, email) = Montar(emailLigado: false);
        await usuarios.CreateAsync(new IdentityUser { UserName = "dona@salao.com", Email = "dona@salao.com" }, "Antiga@123");
        var r = Assert.IsType<ObjectResult>(await controle.EsqueciSenha(new EsqueciSenhaRequest("dona@salao.com")));
        Assert.Equal(StatusCodes.Status503ServiceUnavailable, r.StatusCode);
        Assert.Empty(email.Enviados);
    }
}
