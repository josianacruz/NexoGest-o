using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Routing.Patterns;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Empresas;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Monitor da administradora máster: só ela vê, os números de uma empresa não se misturam com os de outra e nenhum
// dado de cliente final aparece.
public class MonitorDoMasterTests
{
    private const string Master = "josiana@x.com";

    private static string Json(object? v) => JsonSerializer.Serialize(v, new JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });

    private static IConfiguration Config(params (string, string)[] itens) =>
        new ConfigurationBuilder().AddInMemoryCollection(itens.ToDictionary(i => i.Item1, i => (string?)i.Item2)).Build();

    private static AppDbContext Banco() =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static MonitorController Monitor(AppDbContext db, string? email, MonitorDoServidor? monitor = null)
    {
        var claims = new List<Claim> { new(ClaimTypes.NameIdentifier, "u-teste") };
        if (email is not null)
            { claims.Add(new Claim(ClaimTypes.Email, email)); claims.Add(new Claim(NexoGestao.Api.Shared.AdminMaster.ClaimAutenticador, "1")); }
        var user = new ClaimsPrincipal(new ClaimsIdentity(claims, "teste"));
        return new MonitorController(db, Config(("Admin:Emails", Master)), monitor ?? new MonitorDoServidor())
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = user } },
        };
    }

    [Theory]
    [InlineData("dona@salao.com")]       // dona de empresa, logada
    [InlineData("cliente@x.com")]
    [InlineData("josiana@x.com.br")]     // parecido não basta
    [InlineData(null)]                   // sem e-mail no login
    public async Task Ninguem_alem_da_master_ve_o_monitor(string? email)
    {
        var db = Banco();
        db.Empresas.Add(new Empresa { Id = 1, Nome = "Studio Um" });
        db.MembrosEmpresa.Add(new MembroEmpresa { EmpresaId = 1, UsuarioId = "u-teste", Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();

        Assert.IsType<ForbidResult>(await Monitor(db, email).Ver(default));
    }

    [Fact]
    public async Task Master_ve_o_monitor()
    {
        var ok = Assert.IsType<OkObjectResult>(await Monitor(Banco(), Master).Ver(default));
        var j = Json(ok.Value);
        Assert.Contains("\"Ok\":true", j);
        Assert.Contains("\"Configurado\":false", j);   // sem chaves do Neon e do Render: mostra "não configurado", sem quebrar
    }

    [Fact]
    public async Task Numeros_de_cada_empresa_nao_se_misturam_e_nao_expoem_clientes()
    {
        var db = Banco();
        var hoje = DateTime.UtcNow.AddHours(-3).Date;
        var outroDiaDoMes = hoje.Day == 1 ? hoje.AddDays(1) : hoje.AddDays(-1);
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Studio Um" }, new Empresa { Id = 2, Nome = "Salão Dois" });
        var maria = new Cliente { EmpresaId = 1, Nome = "Maria Segredo", Telefone = "11999990001" };
        var bia = new Cliente { EmpresaId = 2, Nome = "Bia Segredo", Telefone = "11999990003" };
        db.Clientes.AddRange(maria, bia, new Cliente { EmpresaId = 1, Nome = "Ana Segredo", Telefone = "11999990002" });
        await db.SaveChangesAsync();

        db.Agendamentos.AddRange(
            new Agendamento { EmpresaId = 1, ClienteId = maria.Id, ServicoNome = "Corte", DataHora = hoje.AddHours(10), DuracaoMinutos = 60, Observacao = "Obs secreta" },
            new Agendamento { EmpresaId = 1, ClienteId = maria.Id, ServicoNome = "Corte", DataHora = hoje.AddHours(15), DuracaoMinutos = 60 },
            new Agendamento { EmpresaId = 1, ClienteId = maria.Id, ServicoNome = "Corte", DataHora = hoje.AddHours(16), DuracaoMinutos = 60, Status = StatusAgendamento.Cancelado },
            new Agendamento { EmpresaId = 1, ClienteId = maria.Id, ServicoNome = "Corte", DataHora = outroDiaDoMes.AddHours(9), DuracaoMinutos = 60 },
            new Agendamento { EmpresaId = 1, ClienteId = maria.Id, ServicoNome = "Corte", DataHora = hoje.AddMonths(-2), DuracaoMinutos = 60 },
            new Agendamento { EmpresaId = 2, ClienteId = bia.Id, ServicoNome = "Escova", DataHora = outroDiaDoMes.AddHours(11), DuracaoMinutos = 60 });
        db.MidiasLoja.Add(new MidiaLoja { EmpresaId = 2, Nome = "f", Dados = new byte[1000], Miniatura = "x", Hash = "h1" });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { EmpresaId = 1, UsuarioId = "dona1", Papel = PapelUsuario.Dono },
            new MembroEmpresa { EmpresaId = 2, UsuarioId = "dona2", Papel = PapelUsuario.Dono });
        var acessoDona1 = DateTime.UtcNow.AddHours(-2);
        db.RefreshTokens.AddRange(
            new RefreshToken { UsuarioId = "dona1", TokenHash = "a", CriadoEm = acessoDona1.AddDays(-3), ExpiraEm = DateTime.UtcNow.AddDays(20) },
            new RefreshToken { UsuarioId = "dona1", TokenHash = "b", CriadoEm = acessoDona1, ExpiraEm = DateTime.UtcNow.AddDays(30) });
        await db.SaveChangesAsync();

        var ok = Assert.IsType<OkObjectResult>(await Monitor(db, Master).Ver(default));
        var j = Json(ok.Value);
        using var doc = JsonDocument.Parse(j);
        var empresas = doc.RootElement.GetProperty("Empresas").EnumerateArray().ToDictionary(e => e.GetProperty("Id").GetInt32());

        Assert.Equal(2, empresas[1].GetProperty("AgendamentosHoje").GetInt32());   // cancelado não conta
        Assert.Equal(3, empresas[1].GetProperty("AgendamentosMes").GetInt32());    // de 2 meses atrás não conta
        Assert.Equal(2, empresas[1].GetProperty("Clientes").GetInt32());
        Assert.Equal(0, empresas[1].GetProperty("FotosBytes").GetInt64());
        Assert.Equal(acessoDona1, empresas[1].GetProperty("UltimoAcesso").GetDateTime());

        Assert.Equal(0, empresas[2].GetProperty("AgendamentosHoje").GetInt32());
        Assert.Equal(1, empresas[2].GetProperty("AgendamentosMes").GetInt32());
        Assert.Equal(1, empresas[2].GetProperty("Clientes").GetInt32());
        Assert.Equal(1000, empresas[2].GetProperty("FotosBytes").GetInt64());
        Assert.Equal(JsonValueKind.Null, empresas[2].GetProperty("UltimoAcesso").ValueKind);   // dona 2 nunca entrou

        Assert.DoesNotContain("Segredo", j);
        Assert.DoesNotContain("1199999000", j);
        Assert.DoesNotContain("Obs secreta", j);
        Assert.DoesNotContain("dona1", j);
    }

    [Fact]
    public void Erro_guarda_so_o_modelo_da_rota_nunca_o_token_do_link()
    {
        var rota = new RouteEndpoint(_ => Task.CompletedTask, RoutePatternFactory.Parse("api/publico/avaliacao/{token}"), 0, EndpointMetadataCollection.Empty, "x");
        Assert.Equal("api/publico/avaliacao/{token}", MonitorDoServidor.RotaSegura(rota));
        Assert.Equal("(rota desconhecida)", MonitorDoServidor.RotaSegura(null));
    }

    [Fact]
    public void Monitor_conta_so_erros_de_servidor_e_guarda_os_ultimos_30()
    {
        var m = new MonitorDoServidor();
        m.Registrar("GET", "api/clientes", 200, 100);
        m.Registrar("GET", "api/clientes", 404, 50);       // 404 e 403 não são erro do sistema
        m.Registrar("POST", "api/agendamentos", 403, 30);
        for (var i = 0; i < 40; i++)
            m.Registrar("POST", "api/agendamentos", 500, 200, i % 2 == 0 ? "NullReferenceException" : null);

        using var doc = JsonDocument.Parse(Json(m.Resumo()));
        var r = doc.RootElement;
        Assert.Equal(43, r.GetProperty("TotalPedidos").GetInt64());
        Assert.Equal(40, r.GetProperty("TotalErros").GetInt64());
        Assert.Equal(MonitorDoServidor.MaxErros, r.GetProperty("Erros").GetArrayLength());
        Assert.Equal(200, r.GetProperty("TempoP95Ms").GetInt64());
    }

    [Fact]
    public void Consumo_do_neon_le_horas_transferencia_e_limite_do_banco()
    {
        using var doc = JsonDocument.Parse("""
            {"project":{"compute_time_seconds":36000,"active_time_seconds":144000,"data_transfer_bytes":108227719,
            "branch_logical_size_limit_bytes":1073741824,"consumption_period_end":"2027-01-01T00:00:00Z",
            "owner":{"subscription_type":"free_v3"}}}
            """);
        var c = ConsumoNeon.Ler(doc.RootElement, Config())!;
        Assert.Equal(10, c.CuHorasUsadas);
        Assert.Equal(100, c.CuHorasLimite);
        Assert.Equal(40, c.HorasAcordado);
        Assert.Equal(108227719, c.TransferenciaBytes);
        Assert.Equal(1073741824, c.ArmazenamentoLimiteBytes);
        Assert.Equal("free_v3", c.Plano);
        Assert.Equal(50, ConsumoNeon.Ler(doc.RootElement, Config(("Limites:NeonCuHoras", "50")))!.CuHorasLimite);
    }

    [Fact]
    public void Consumo_do_render_soma_os_dados_enviados_no_mes()
    {
        using var doc = JsonDocument.Parse("""
            [{"labels":[{"field":"resource","value":"srv-1"}],"unit":"MB","values":[{"timestamp":"2026-12-01T00:00:00Z","value":100},{"timestamp":"2026-12-02T00:00:00Z","value":50.5}]},
             {"labels":[],"unit":"MB","values":[{"timestamp":"2026-12-02T00:00:00Z","value":-3}]}]
            """);
        Assert.Equal((long)(150.5 * 1024 * 1024), ConsumoRender.SomarBytes(doc.RootElement));
        Assert.Null(ConsumoRender.SomarBytes(JsonDocument.Parse("{}").RootElement));
        Assert.Equal(5L * 1024 * 1024 * 1024, ConsumoRender.BandaLimiteBytes(Config()));
    }

    [Fact]
    public async Task Sem_chave_do_render_nao_chama_nada()
    {
        var render = new ConsumoRender(new HttpClient(new FalhaSeChamar()), Config());
        Assert.False(render.Configurado);
        Assert.Null(await render.ObterAsync());
    }

    [Fact]
    public async Task Sem_chave_do_neon_nao_chama_nada()
    {
        var neon = new ConsumoNeon(new HttpClient(new FalhaSeChamar()), Config());
        Assert.False(neon.Configurado);
        Assert.Null(await neon.ObterAsync());
    }

    private sealed class FalhaSeChamar : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            throw new InvalidOperationException("não devia chamar o Neon sem chave");
    }
}
