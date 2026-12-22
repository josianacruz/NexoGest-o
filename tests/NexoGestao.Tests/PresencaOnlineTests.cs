using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using System.Security.Claims;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Empresas;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// "Online agora" na tela Novos clientes: quem deu sinal nos últimos 5 minutos.
public class PresencaOnlineTests
{
    [Fact]
    public void Online_so_ate_5_minutos_depois_do_ultimo_sinal()
    {
        var p = new PresencaOnline();
        var t = new DateTime(2026, 12, 22, 12, 0, 0, DateTimeKind.Utc);
        Assert.False(p.EstaOnline("ana", t));
        p.Marcar("ana", t);
        Assert.True(p.EstaOnline("ana", t.AddMinutes(4)));
        Assert.False(p.EstaOnline("ana", t.AddMinutes(6)));
        p.Marcar("ana", t.AddMinutes(6));
        Assert.True(p.EstaOnline("ana", t.AddMinutes(7)));
    }

    [Fact]
    public async Task Novos_clientes_mostra_quem_esta_online_agora()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Users.Add(new IdentityUser { Id = "joao", UserName = "joao@x.com", Email = "joao@x.com" });
        db.Users.Add(new IdentityUser { Id = "bia", UserName = "bia@x.com", Email = "bia@x.com" });
        await db.SaveChangesAsync();
        var presenca = new PresencaOnline();
        presenca.Marcar("joao", DateTime.UtcNow.AddMinutes(-1));
        presenca.Marcar("bia", DateTime.UtcNow.AddMinutes(-30));

        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Admin:Emails"] = "josiana@x.com" }).Build();
        var u = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, "adm"), new Claim(ClaimTypes.Email, "josiana@x.com"), new Claim(NexoGestao.Api.Shared.AdminMaster.ClaimAutenticador, "1") }, "teste"));
        var admin = new AdminController(db, cfg, presenca) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = u } } };

        var json = System.Text.Json.JsonSerializer.Serialize(Assert.IsType<OkObjectResult>(await admin.NovosClientes()).Value);
        Assert.Contains("\"OnlineAgora\":1,", json);
        Assert.Contains("\"Email\":\"joao@x.com\"", json);
        var joao = json[json.IndexOf("joao@x.com", StringComparison.Ordinal)..];
        Assert.Contains("\"OnlineAgora\":true", joao[..joao.IndexOf("Lojas", StringComparison.Ordinal)]);
        // A Bia deu sinal há 30 minutos: não está online, mas o "último acesso" usa esse sinal.
        var bia = json[json.IndexOf("bia@x.com", StringComparison.Ordinal)..];
        Assert.Contains("\"OnlineAgora\":false", bia[..bia.IndexOf("Lojas", StringComparison.Ordinal)]);
        Assert.DoesNotContain("\"UltimoAcesso\":null", bia[..bia.IndexOf("Lojas", StringComparison.Ordinal)]);
    }
}
