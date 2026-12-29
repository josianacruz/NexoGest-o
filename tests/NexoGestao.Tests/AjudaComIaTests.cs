using System.Net;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using NexoGestao.Api.Ajuda;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using Xunit;

namespace NexoGestao.Tests;

// Tirar dúvida com IA (DeepSeek): só liga com a chave, nunca manda dados de clientes, respeita o limite por loja
// e só aceita respostas que apontem para o manual e as consultas que o site mandou.
public class AjudaComIaTests
{
    private sealed class FalsaDeepSeek : HttpMessageHandler
    {
        public List<(HttpRequestMessage Pedido, string Corpo)> Pedidos { get; } = new();
        public string Conteudo { get; set; } = "{\"texto\": \"Em Produtos, toque em Novo produto.\", \"ids\": [\"cadastrar-produto\", \"inventado\"], \"consulta\": null}";
        public HttpStatusCode Status { get; set; } = HttpStatusCode.OK;

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Pedidos.Add((request, request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken)));
            var corpo = JsonSerializer.Serialize(new { choices = new[] { new { message = new { role = "assistant", content = Conteudo } } } });
            return new HttpResponseMessage(Status) { Content = new StringContent(corpo) };
        }
    }

    private static IConfiguration Config(params (string, string)[] itens) =>
        new ConfigurationBuilder().AddInMemoryCollection(itens.ToDictionary(i => i.Item1, i => (string?)i.Item2)).Build();

    private static ControllerContext Usuario(string id) => new()
    {
        HttpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, id), new Claim(ClaimTypes.Email, id + "@x.com") }, "teste")),
            RequestServices = new ServiceCollection().AddSingleton(Config()).BuildServiceProvider(),
        },
    };

    private static async Task<AppDbContext> Cenario()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Loja" }, new Empresa { Id = 2, Nome = "Outra" });
        db.MembrosEmpresa.AddRange(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono }, new MembroEmpresa { UsuarioId = "outra", EmpresaId = 2, Papel = PapelUsuario.Dono });
        db.Clientes.AddRange(new Cliente { Id = 10, EmpresaId = 1, Nome = "Mariazinha Souza" }, new Cliente { Id = 20, EmpresaId = 2, Nome = "Gertrudes" });
        await db.SaveChangesAsync();
        return db;
    }

    private static (AjudaController Ajuda, FalsaDeepSeek Rede) Montar(AppDbContext db, string usuario, bool comChave = true, int limite = 30)
    {
        var itens = new List<(string, string)> { ("DeepSeek:LimitePorLojaPorDia", limite.ToString()) };
        if (comChave)
            itens.Add(("DeepSeek:ApiKey", "sk-teste"));
        var cfg = Config(itens.ToArray());
        var rede = new FalsaDeepSeek();
        var assistente = new AssistenteDeDuvidas(new HttpClient(rede), cfg, NullLogger<AssistenteDeDuvidas>.Instance);
        return (new AjudaController(db, assistente, new LimiteDaAjudaIa(cfg)) { ControllerContext = Usuario(usuario) }, rede);
    }

    private static PerguntaIaRequest Pedido(string pergunta) => new(
        pergunta,
        new List<TrechoDoManual> { new("cadastrar-produto", "Como cadastro um produto?", "Em Produtos, toque em Novo produto.", "Menu > Produtos > Novo produto") },
        new List<string> { "vendas-hoje", "quem-me-deve", "apagar-tudo" },
        null);

    private static JsonElement Json(IActionResult r) => JsonSerializer.SerializeToElement(Assert.IsAssignableFrom<ObjectResult>(r).Value);

    [Fact]
    public async Task Sem_chave_nao_chama_ninguem_e_o_site_fica_com_a_busca_gratis()
    {
        var (ajuda, rede) = Montar(await Cenario(), "dona", comChave: false);
        var r = Json(await ajuda.Perguntar(1, Pedido("como cadastro produto"), default));
        Assert.False(r.GetProperty("ligada").GetBoolean());
        Assert.Empty(rede.Pedidos);
    }

    [Fact]
    public async Task So_quem_e_da_loja_pergunta()
    {
        var (ajuda, rede) = Montar(await Cenario(), "outra");
        Assert.IsType<ForbidResult>(await ajuda.Perguntar(1, Pedido("como cadastro produto"), default));
        Assert.Empty(rede.Pedidos);
    }

    [Fact]
    public async Task Com_chave_responde_e_so_aceita_ids_do_manual()
    {
        var (ajuda, rede) = Montar(await Cenario(), "dona");
        var r = Json(await ajuda.Perguntar(1, Pedido("cmo cadastra produto?"), default));
        Assert.True(r.GetProperty("ligada").GetBoolean());
        Assert.Equal("Em Produtos, toque em Novo produto.", r.GetProperty("texto").GetString());
        Assert.Equal(new[] { "cadastrar-produto" }, r.GetProperty("ids").EnumerateArray().Select(x => x.GetString()).ToArray());
        var (pedido, corpo) = Assert.Single(rede.Pedidos);
        Assert.Equal(AssistenteDeDuvidas.Endereco, pedido.RequestUri!.ToString());
        Assert.Equal("Bearer sk-teste", pedido.Headers.Authorization!.ToString());
        using var json = JsonDocument.Parse(corpo);
        Assert.Equal("deepseek-flash", json.RootElement.GetProperty("model").GetString());
        Assert.DoesNotContain("apagar-tudo", corpo);
    }

    [Fact]
    public async Task Nunca_manda_cpf_telefone_email_nem_nome_de_cliente()
    {
        var (ajuda, rede) = Montar(await Cenario(), "dona");
        await ajuda.Perguntar(1, Pedido("a mariazinha (cpf 123.456.789-09, tel (16) 99999-1234, maria@gmail.com) me deve?"), default);
        var (_, corpo) = Assert.Single(rede.Pedidos);
        Assert.DoesNotContain("123.456", corpo);
        Assert.DoesNotContain("99999", corpo);
        Assert.DoesNotContain("maria@gmail.com", corpo);
        Assert.DoesNotContain("mariazinha", corpo, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("[cliente]", corpo);
    }

    [Fact]
    public async Task Limite_por_loja_por_dia_para_de_chamar_a_ia()
    {
        var (ajuda, rede) = Montar(await Cenario(), "dona", limite: 2);
        await ajuda.Perguntar(1, Pedido("um"), default);
        await ajuda.Perguntar(1, Pedido("dois"), default);
        var r = Json(await ajuda.Perguntar(1, Pedido("três"), default));
        Assert.True(r.GetProperty("limite").GetBoolean());
        Assert.Equal(2, rede.Pedidos.Count);
    }

    [Fact]
    public async Task Ia_fora_do_ar_avisa_erro_sem_quebrar()
    {
        var (ajuda, rede) = Montar(await Cenario(), "dona");
        rede.Status = HttpStatusCode.PaymentRequired;
        var r = Json(await ajuda.Perguntar(1, Pedido("como vendo"), default));
        Assert.True(r.GetProperty("erro").GetBoolean());
    }

    [Fact]
    public void Resposta_da_ia_so_escolhe_consulta_conhecida()
    {
        var ids = new HashSet<string> { "a" };
        var consultas = new HashSet<string> { "vendas-hoje" };
        Assert.Equal("vendas-hoje", AssistenteDeDuvidas.LerResposta("{\"texto\":\"Toque em Consultar.\",\"ids\":[],\"consulta\":\"vendas-hoje\"}", ids, consultas)!.Consulta);
        Assert.Null(AssistenteDeDuvidas.LerResposta("{\"texto\":\"x\",\"consulta\":\"apagar-tudo\"}", ids, consultas)!.Consulta);
        Assert.Null(AssistenteDeDuvidas.LerResposta("não é json", ids, consultas));
        Assert.True(AssistenteDeDuvidas.LerResposta("{\"texto\":\"Essa eu não sei.\",\"naoSei\":true}", ids, consultas)!.NaoSei);
        Assert.False(AssistenteDeDuvidas.LerResposta("{\"texto\":\"Claro!\",\"naoSei\":false}", ids, consultas)!.NaoSei);
        Assert.Null(AssistenteDeDuvidas.LerResposta("{\"texto\":\"\"}", ids, consultas));
    }

    [Fact]
    public void Instrucoes_pedem_tom_humano_sem_fingir_ser_pessoa_e_sem_inventar()
    {
        Assert.Contains("nunca diga que é uma pessoa", AssistenteDeDuvidas.Instrucoes);
        Assert.Contains("nunca invente", AssistenteDeDuvidas.Instrucoes);
        Assert.Contains("só consegue ajudar com o NexoGestão", AssistenteDeDuvidas.Instrucoes);
    }

    [Fact]
    public void Limite_vira_o_dia_no_horario_de_brasilia()
    {
        var limite = new LimiteDaAjudaIa(Config(("DeepSeek:LimitePorLojaPorDia", "1")));
        var dia1 = LimiteDaAjudaIa.HojeEmBrasilia(new DateTime(2026, 12, 30, 2, 0, 0, DateTimeKind.Utc)); // 23h do dia 29 em Brasília
        Assert.Equal(new DateOnly(2026, 12, 29), dia1);
        Assert.True(limite.TentarUsar(1, dia1, out var restam));
        Assert.Equal(0, restam);
        Assert.False(limite.TentarUsar(1, dia1, out _));
        Assert.True(limite.TentarUsar(2, dia1, out _));
        Assert.True(limite.TentarUsar(1, dia1.AddDays(1), out _));
    }
}
