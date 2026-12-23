using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Clientes;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Empresas;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Teste grátis de 15 dias: boas-vindas, aviso de último dia, bloqueio sem apagar nada e os botões da administradora.
public class TesteGratisTests
{
    private sealed class Correio : IEnvioDeEmail
    {
        public List<(string Para, string Assunto, string Texto)> Enviados { get; } = new();
        public bool Configurado => true;
        public Task EnviarAsync(string para, string assunto, string texto, string html)
        {
            lock (Enviados) Enviados.Add((para, assunto, texto));
            return Task.CompletedTask;
        }
    }

    private static AppDbContext Banco() => new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static IConfiguration Config() => new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Admin:Emails"] = "josiana@x.com" }).Build();

    private static ClaimsPrincipal Pessoa(string id, string email) =>
        new(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, id), new Claim(ClaimTypes.Email, email), new Claim(NexoGestao.Api.Shared.AdminMaster.ClaimAutenticador, "1") }, "teste"));

    private static HttpContext Http(ClaimsPrincipal u, IEnvioDeEmail? email = null)
    {
        var s = new ServiceCollection().AddSingleton(Config());
        if (email is not null) s.AddSingleton(email);
        return new DefaultHttpContext { User = u, RequestServices = s.BuildServiceProvider() };
    }

    private static async Task<AppDbContext> ComPessoa(string id, string email, string? nome = null)
    {
        var db = Banco();
        db.Users.Add(new IdentityUser { Id = id, UserName = email, Email = email, PhoneNumber = "5516999998888" });
        if (nome is not null)
            db.UserClaims.Add(new IdentityUserClaim<string> { UserId = id, ClaimType = NexoGestao.Api.Auth.AuthController.ClaimNome, ClaimValue = nome });
        await db.SaveChangesAsync();
        return db;
    }

    [Fact]
    public async Task Loja_nova_ganha_15_dias_e_a_dona_recebe_boas_vindas_com_o_whatsapp()
    {
        var db = await ComPessoa("ana", "ana@loja.com", "Ana Paula");
        var correio = new Correio();
        var c = new EmpresasController(db) { ControllerContext = new ControllerContext { HttpContext = Http(Pessoa("ana", "ana@loja.com"), correio) } };
        Assert.IsType<OkObjectResult>(await c.Criar(new CriarEmpresaRequest("Doces da Ana", null, true, TipoNegocio.Comercio)));
        await Task.Delay(150);

        var loja = await db.Empresas.SingleAsync();
        Assert.NotNull(loja.TesteAte);
        Assert.InRange((loja.TesteAte!.Value - DateTime.UtcNow).TotalDays, 14.9, 15.1);
        var boasVindas = Assert.Single(correio.Enviados, e => e.Para == "ana@loja.com");
        Assert.Contains("Doces da Ana", boasVindas.Assunto);
        Assert.Contains("Olá, Ana!", boasVindas.Texto);
        Assert.Contains("15 dias", boasVindas.Texto);
        Assert.Contains("(16) 99309-0151", boasVindas.Texto);
        Assert.Contains("produtos", boasVindas.Texto);

        // Segunda loja da mesma pessoa: mesmo prazo, sem novas boas-vindas.
        correio.Enviados.Clear();
        Assert.IsType<OkObjectResult>(await c.Criar(new CriarEmpresaRequest("Doces 2", null, true, TipoNegocio.Comercio)));
        await Task.Delay(150);
        var lojas = await db.Empresas.OrderBy(e => e.Id).ToListAsync();
        Assert.Equal(lojas[0].TesteAte, lojas[1].TesteAte);
        Assert.DoesNotContain(correio.Enviados, e => e.Para == "ana@loja.com");
    }

    [Fact]
    public async Task Loja_da_administradora_nao_entra_no_teste_e_conta_de_teste_nao_recebe_email()
    {
        var db = await ComPessoa("adm", "josiana@x.com");
        var correio = new Correio();
        var c = new EmpresasController(db) { ControllerContext = new ControllerContext { HttpContext = Http(Pessoa("adm", "josiana@x.com"), correio) } };
        await c.Criar(new CriarEmpresaRequest("Teste da Josi", null, true, TipoNegocio.Beleza));
        Assert.Null((await db.Empresas.SingleAsync()).TesteAte);

        var db2 = await ComPessoa("qa", "qa1@teste.dev");
        var c2 = new EmpresasController(db2) { ControllerContext = new ControllerContext { HttpContext = Http(Pessoa("qa", "qa1@teste.dev"), correio) } };
        await c2.Criar(new CriarEmpresaRequest("Loja QA", null, true, TipoNegocio.Comercio));
        await Task.Delay(150);
        Assert.DoesNotContain(correio.Enviados, e => e.Para == "qa1@teste.dev");
    }

    private static async Task<(AppDbContext Db, Empresa Loja)> LojaDaBia(DateTime? testeAte, bool bloqueada = false)
    {
        var db = await ComPessoa("bia", "bia@loja.com", "Bia");
        var loja = new Empresa { Id = 7, Nome = "Salão da Bia", TesteAte = testeAte, Bloqueada = bloqueada, TipoNegocio = TipoNegocio.Beleza };
        db.Empresas.Add(loja);
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "bia", EmpresaId = 7, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();
        return (db, loja);
    }

    [Theory]
    [InlineData(-1.0, false, true)]   // teste acabou ontem
    [InlineData(3.0, false, false)]   // ainda em teste
    [InlineData(null, false, false)]  // loja antiga / paga
    [InlineData(null, true, true)]    // bloqueada pela administradora
    public async Task Teste_acabado_ou_bloqueio_tranca_a_loja_sem_apagar_nada(double? dias, bool bloqueada, bool trancada)
    {
        var (db, _) = await LojaDaBia(dias is null ? null : DateTime.UtcNow.AddDays(dias.Value), bloqueada);
        db.Clientes.Add(new Cliente { EmpresaId = 7, Nome = "Carla" });
        await db.SaveChangesAsync();
        var http = Http(Pessoa("bia", "bia@loja.com"));
        var c = new ClientesController(db) { ControllerContext = new ControllerContext { HttpContext = http } };
        var r = await c.Listar(7);
        Assert.Equal(trancada, r is ForbidResult);
        Assert.Equal(trancada, http.Items.ContainsKey(TesteGratis.ChaveBloqueio));
        db.EmpresaAtualId = 7;
        Assert.Equal(1, await db.Clientes.CountAsync()); // nada apagado
    }

    [Fact]
    public async Task Falta_um_dia_avisa_a_dona_e_a_administradora_uma_vez_so()
    {
        var (db, loja) = await LojaDaBia(DateTime.UtcNow.AddHours(20));
        db.Empresas.Add(new Empresa { Id = 8, Nome = "Longe do fim", TesteAte = DateTime.UtcNow.AddDays(5) });
        await db.SaveChangesAsync();
        var correio = new Correio();
        Assert.Equal(1, await TesteGratis.EnviarAvisosAsync(db, correio, Config(), DateTime.UtcNow));
        Assert.Contains(correio.Enviados, e => e.Para == "bia@loja.com" && e.Assunto.Contains("acaba amanhã") && e.Texto.Contains("nada do que você cadastrou é apagado"));
        Assert.Contains(correio.Enviados, e => e.Para == "josiana@x.com" && e.Texto.Contains("Salão da Bia") && e.Texto.Contains("novos-clientes"));
        Assert.Equal(2, correio.Enviados.Count);

        correio.Enviados.Clear();
        Assert.Equal(0, await TesteGratis.EnviarAvisosAsync(db, correio, Config(), DateTime.UtcNow.AddHours(1)));
        Assert.Empty(correio.Enviados);
    }

    [Fact]
    public async Task Administradora_prorroga_bloqueia_e_libera()
    {
        var (db, loja) = await LojaDaBia(DateTime.UtcNow.AddDays(-2));
        var admin = new AdminController(db, Config()) { ControllerContext = new ControllerContext { HttpContext = Http(Pessoa("adm", "josiana@x.com")) } };

        Assert.IsType<OkObjectResult>(await admin.AlterarAcesso(7, new AdminController.AcessoDaEmpresaRequest("prorrogar", 7)));
        Assert.InRange((loja.TesteAte!.Value - DateTime.UtcNow).TotalDays, 6.9, 7.1); // acabou: conta a partir de hoje
        Assert.Null(loja.AvisoFimTesteEm);

        Assert.IsType<OkObjectResult>(await admin.AlterarAcesso(7, new AdminController.AcessoDaEmpresaRequest("bloquear")));
        Assert.True(loja.Bloqueada);

        Assert.IsType<OkObjectResult>(await admin.AlterarAcesso(7, new AdminController.AcessoDaEmpresaRequest("liberar")));
        Assert.False(loja.Bloqueada);
        Assert.Null(loja.TesteAte);

        Assert.IsType<BadRequestObjectResult>(await admin.AlterarAcesso(7, new AdminController.AcessoDaEmpresaRequest("prorrogar", 0)));
        var dona = new AdminController(db, Config()) { ControllerContext = new ControllerContext { HttpContext = Http(Pessoa("bia", "bia@loja.com")) } };
        Assert.IsType<ForbidResult>(await dona.AlterarAcesso(7, new AdminController.AcessoDaEmpresaRequest("liberar")));
    }

    [Theory]
    [InlineData(14.2, 15)]
    [InlineData(0.5, 1)]
    [InlineData(-3, 0)]
    public void Dias_que_faltam(double dias, int esperado)
    {
        var agora = new DateTime(2026, 12, 22, 12, 0, 0, DateTimeKind.Utc);
        Assert.Equal(esperado, TesteGratis.DiasRestantes(agora.AddDays(dias), agora));
    }
}
