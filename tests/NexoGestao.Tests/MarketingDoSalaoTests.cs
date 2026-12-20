using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Clientes;
using NexoGestao.Api.Data;
using NexoGestao.Api.Empresas;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Marketing do salão: "Chamar de volta" é um módulo ligado por empresa (desligado por padrão) e os aniversariantes
// do mês saem do dia/mês guardado na cliente.
public class MarketingDoSalaoTests
{
    private static string Json(object? v) => System.Text.Json.JsonSerializer.Serialize(v, new System.Text.Json.JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });

    private static ClientesController Como(AppDbContext db, string usuario) => new(db)
    {
        ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, usuario) }, "teste")) },
        },
    };

    private static async Task<AppDbContext> Salao(params Modulo[] ligados)
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.Add(new Empresa { Id = 1, Nome = "Salão", TipoNegocio = TipoNegocio.Beleza });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        foreach (var m in ligados)
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = 1, Modulo = m, Habilitado = true });
        await db.SaveChangesAsync();
        return db;
    }

    [Fact]
    public async Task Chamar_de_volta_fica_desligado_ate_ser_ligado_de_proposito()
    {
        // Salão com perfil Beleza (como o da Joh): não tem a lista.
        var comPerfil = await Salao(PerfisDeAcesso.Modulos["Salao"]);
        Assert.IsType<ForbidResult>(await Como(comPerfil, "dona").Sumidos(1, 30));
        // Empresa antiga sem configuração de módulos também não ganha sozinha.
        Assert.IsType<ForbidResult>(await Como(await Salao(), "dona").Sumidos(1, 30));
        // Ligado de propósito: abre.
        Assert.IsType<OkObjectResult>(await Como(await Salao(Modulo.Clientes, Modulo.ChamarDeVolta), "dona").Sumidos(1, 30));
    }

    [Fact]
    public async Task Aplicar_perfil_nao_desliga_nem_liga_o_chamar_de_volta()
    {
        Assert.DoesNotContain(Modulo.ChamarDeVolta, PerfisDeAcesso.Modulos["Completo"]);
        Assert.DoesNotContain(Modulo.ChamarDeVolta, PerfisDeAcesso.Modulos["Salao"]);

        var db = await Salao(Modulo.ChamarDeVolta);
        await AplicadorDePerfil.AplicarAsync(db, await db.Empresas.FirstAsync(), "Salao");
        Assert.True(await db.ModulosEmpresa.AnyAsync(m => m.Modulo == Modulo.ChamarDeVolta && m.Habilitado));
        var ligados = await db.ModulosEmpresa.Where(m => m.Habilitado).Select(m => m.Modulo).ToListAsync();
        Assert.Equal("Salao", PerfisDeAcesso.Inferir(ligados)); // o extra não vira "Personalizado"
    }

    [Theory]
    [InlineData("25/03", 25, 3)]
    [InlineData("1/1", 1, 1)]
    [InlineData("29/02", 29, 2)]
    [InlineData("31-12", 31, 12)]
    public void Le_aniversario_dia_e_mes(string texto, int dia, int mes)
    {
        Assert.True(Aniversario.TentarLer(texto, out var d, out var m));
        Assert.Equal(dia, d);
        Assert.Equal(mes, m);
    }

    [Theory]
    [InlineData("31/04")]
    [InlineData("10/13")]
    [InlineData("abc")]
    [InlineData("0/5")]
    public void Recusa_aniversario_invalido(string texto) => Assert.False(Aniversario.TentarLer(texto, out _, out _));

    [Fact]
    public async Task Aniversariantes_do_mes_em_ordem_de_dia_e_so_da_propria_empresa()
    {
        var db = await Salao(Modulo.Clientes);
        db.Empresas.Add(new Empresa { Id = 2, Nome = "Outro" });
        db.Clientes.AddRange(
            new Cliente { EmpresaId = 1, Nome = "Bia", Telefone = "11999990001", AniversarioDia = 20, AniversarioMes = 5 },
            new Cliente { EmpresaId = 1, Nome = "Ana", Telefone = "11999990002", AniversarioDia = 3, AniversarioMes = 5 },
            new Cliente { EmpresaId = 1, Nome = "Outro Mes", AniversarioDia = 3, AniversarioMes = 6 },
            new Cliente { EmpresaId = 1, Nome = "Sem Data" },
            new Cliente { EmpresaId = 2, Nome = "De Outra", AniversarioDia = 4, AniversarioMes = 5 });
        await db.SaveChangesAsync();

        var j = Json(Assert.IsType<OkObjectResult>(await Como(db, "dona").Aniversariantes(1, 5)).Value);
        Assert.True(j.IndexOf("Ana") < j.IndexOf("Bia"));
        foreach (var fora in new[] { "Outro Mes", "Sem Data", "De Outra" })
            Assert.DoesNotContain(fora, j);
        Assert.IsType<ForbidResult>(await Como(db, "intrusa").Aniversariantes(1, 5));
    }

    [Fact]
    public async Task Cadastro_guarda_o_aniversario_e_formulario_antigo_nao_apaga()
    {
        var db = await Salao(Modulo.Clientes);
        var c = Como(db, "dona");
        Assert.IsType<BadRequestObjectResult>(await c.Criar(1, new CriarClienteRequest("Carla", null, null, "32/01")));
        Assert.IsType<OkObjectResult>(await c.Criar(1, new CriarClienteRequest("Carla", "11999990003", null, "07/09")));
        var cli = await db.Clientes.FirstAsync(x => x.Nome == "Carla");
        Assert.Equal((7, 9), (cli.AniversarioDia, cli.AniversarioMes));

        await c.Atualizar(1, cli.Id, new AtualizarClienteRequest("Carla S.", "11999990003", null));
        Assert.Equal((7, 9), (cli.AniversarioDia, cli.AniversarioMes));
        await c.Atualizar(1, cli.Id, new AtualizarClienteRequest("Carla S.", "11999990003", null, ""));
        Assert.Null(cli.AniversarioDia);
    }

    [Fact]
    public async Task Ligar_so_o_chamar_de_volta_em_empresa_antiga_nao_apaga_os_outros_modulos()
    {
        var db = await Salao(); // sem configuração: tudo liberado
        var empresas = new EmpresasController(db)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, "dona") }, "teste")) },
            },
        };
        Assert.IsType<OkObjectResult>(await empresas.AtualizarModulos(1, new AtualizarModulosRequest(new List<ModuloConfigDto> { new("ChamarDeVolta", true) })));

        var ligados = await db.ModulosEmpresa.Where(m => m.Habilitado).Select(m => m.Modulo).ToListAsync();
        Assert.Contains(Modulo.ChamarDeVolta, ligados);
        Assert.Contains(Modulo.Agenda, ligados);
        Assert.Contains(Modulo.Clientes, ligados);
        Assert.DoesNotContain(Modulo.Afiliados, ligados);
    }
}
