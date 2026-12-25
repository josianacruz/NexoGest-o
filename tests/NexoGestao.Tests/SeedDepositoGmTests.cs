using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using Xunit;

namespace NexoGestao.Tests;

// Loja de demonstração Depósito GM: nasce uma vez, completa, sem duplicar e sem mexer nas outras lojas.
public class SeedDepositoGmTests
{
    private static IConfiguration Config() => new ConfigurationBuilder()
        .AddInMemoryCollection(new Dictionary<string, string?> { ["Admin:Emails"] = "dona@nexo.com" }).Build();

    private static async Task<AppDbContext> Banco()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Users.Add(new IdentityUser { Id = "admin", Email = "dona@nexo.com", UserName = "dona@nexo.com" });
        db.Empresas.Add(new Empresa { Nome = "Outra loja" });
        await db.SaveChangesAsync();
        return db;
    }

    [Fact]
    public async Task Cria_loja_completa_uma_vez_so()
    {
        var db = await Banco();
        await SeedDepositoGm.GarantirAsync(db, Config());
        await SeedDepositoGm.GarantirAsync(db, Config()); // segunda vez não duplica

        var gm = await db.Empresas.SingleAsync(e => e.Nome == SeedDepositoGm.NomeDaLoja);
        Assert.Equal(TipoNegocio.Comercio, gm.TipoNegocio);
        Assert.True(await db.MembrosEmpresa.AnyAsync(m => m.EmpresaId == gm.Id && m.Papel == PapelUsuario.Dono));
        Assert.Equal(18, await db.Produtos.IgnoreQueryFilters().CountAsync(p => p.EmpresaId == gm.Id));
        Assert.Equal(8, await db.Vendas.IgnoreQueryFilters().CountAsync(v => v.EmpresaId == gm.Id));
        Assert.Equal(2, await db.Comandas.IgnoreQueryFilters().CountAsync(c => c.EmpresaId == gm.Id && c.Status == StatusComanda.Aberta));
        Assert.Equal(1, await db.Caixas.IgnoreQueryFilters().CountAsync(c => c.EmpresaId == gm.Id && c.FechadoEm == null));
        Assert.Equal(2, await db.Empresas.CountAsync()); // a outra loja continua lá
    }

    [Fact]
    public async Task Sem_administradora_nao_cria_nada()
    {
        var db = await Banco();
        var semAdmin = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        await SeedDepositoGm.GarantirAsync(db, semAdmin);
        Assert.False(await db.Empresas.AnyAsync(e => e.Nome == SeedDepositoGm.NomeDaLoja));
    }
}
