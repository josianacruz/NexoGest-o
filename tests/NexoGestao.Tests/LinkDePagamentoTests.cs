using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Clientes;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Pix;
using Xunit;

namespace NexoGestao.Tests;

// Link de pagamento por Pix mandado no WhatsApp do cliente: a loja escolhe o valor, o cliente abre o link,
// vê o QR Code e o copia e cola com aquele valor. Ninguém troca o valor nem a loja do link.
public class LinkDePagamentoTests
{
    private const string Chave = "chave-de-teste-com-mais-de-trinta-e-dois-caracteres!!";

    private static IConfiguration Config() =>
        new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Jwt:Key"] = Chave }).Build();

    private static ControllerContext Contexto(string? usuario)
    {
        var http = new DefaultHttpContext { RequestServices = new ServiceCollection().AddSingleton(Config()).BuildServiceProvider() };
        if (usuario is not null)
            http.User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, usuario) }, "teste"));
        return new ControllerContext { HttpContext = http };
    }

    private static async Task<AppDbContext> Lojas(bool comPix = true)
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Lojinha da Jô", TipoNegocio = TipoNegocio.Comercio }, new Empresa { Id = 2, Nome = "Outra" });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "atendente", EmpresaId = 1, Papel = PapelUsuario.Atendente },
            new MembroEmpresa { UsuarioId = "dona2", EmpresaId = 2, Papel = PapelUsuario.Dono });
        if (comPix)
            db.ConfiguracoesPix.Add(new ConfiguracaoPix { EmpresaId = 1, TipoChavePix = TipoChavePix.Celular, ChavePix = "+5516991234567", NomeRecebedor = "BIA SOUZA", CidadeRecebedor = "RIBEIRAO PRETO" });
        db.Clientes.AddRange(
            new Cliente { Id = 10, EmpresaId = 1, Nome = "José", Telefone = null },
            new Cliente { Id = 20, EmpresaId = 2, Nome = "Cliente da outra", Telefone = null });
        await db.SaveChangesAsync();
        return db;
    }

    private static LinkDePagamentoController Loja(AppDbContext db, string usuario) => new(db, Config()) { ControllerContext = Contexto(usuario) };
    private static PagarPublicoController Publico(AppDbContext db) => new(db, Config()) { ControllerContext = Contexto(null) };
    private static ClientesController Clientes(AppDbContext db, string usuario) => new(db) { ControllerContext = Contexto(usuario) };
    private static JsonElement Json(IActionResult r) => JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(r).Value);

    [Fact]
    public void Codigo_volta_com_a_loja_o_valor_e_a_referencia()
    {
        var agora = new DateTime(2026, 12, 24, 10, 0, 0, DateTimeKind.Utc);
        var codigo = LinkDePagamento.Gerar(1, 15m, "VENDA-123", Chave, agora);
        var dados = LinkDePagamento.Ler(codigo, Chave);
        Assert.NotNull(dados);
        Assert.Equal(1, dados!.EmpresaId);
        Assert.Equal(15m, dados.Valor);
        Assert.Equal("VENDA123", dados.Referencia);
        Assert.Equal(agora + LinkDePagamento.Validade, dados.ExpiraEm);
        Assert.True(codigo.Length < 80); // cabe bem na mensagem do WhatsApp
    }

    [Fact]
    public void Mexer_no_valor_ou_na_loja_quebra_o_link()
    {
        var codigo = LinkDePagamento.Gerar(1, 15m, "VENDA1", Chave, DateTime.UtcNow);
        var partes = codigo.Split('.');
        static string B64(string t) => Convert.ToBase64String(System.Text.Encoding.ASCII.GetBytes(t)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        var campos = System.Text.Encoding.ASCII.GetString(Convert.FromBase64String(partes[0].Replace('-', '+').Replace('_', '/').PadRight((partes[0].Length + 3) / 4 * 4, '='))).Split('.');
        Assert.Equal("1500", campos[1]);
        // Valor trocado (R$ 1,00) e loja trocada, com a mesma assinatura: o link não vale.
        Assert.Null(LinkDePagamento.Ler(B64(string.Join('.', campos[0], "100", campos[2], campos[3])) + "." + partes[1], Chave));
        var falso = B64(string.Join('.', "2", campos[1], campos[2], campos[3])) + "." + partes[1];
        Assert.Null(LinkDePagamento.Ler(falso, Chave));
        Assert.Null(LinkDePagamento.Ler(codigo, "outra-chave-qualquer-com-mais-de-trinta-e-dois!!")); // chave do servidor diferente
        Assert.Null(LinkDePagamento.Ler("lixo", Chave));
        Assert.Null(LinkDePagamento.Ler("", Chave));
    }

    [Fact]
    public async Task Atendente_cria_o_link_e_o_cliente_ve_o_pix_com_o_valor_certo()
    {
        var db = await Lojas();
        var criado = Json(await Loja(db, "atendente").Criar(1, new LinkDePagamentoRequest(15m, "VENDA77")));
        var codigo = criado.GetProperty("codigo").GetString()!;

        var pagina = Json(await Publico(db).Ver(codigo));
        Assert.False(pagina.GetProperty("vencido").GetBoolean());
        Assert.Equal(15m, pagina.GetProperty("valor").GetDecimal());
        Assert.Equal("Lojinha da Jô", pagina.GetProperty("loja").GetProperty("Nome").GetString());
        var pix = pagina.GetProperty("pix");
        Assert.Equal("BIA SOUZA", pix.GetProperty("recebedor").GetString());
        var copiaECola = pix.GetProperty("copiaECola").GetString()!;
        Assert.Contains("540515.00", copiaECola); // campo 54 = valor
        Assert.Contains("VENDA77", copiaECola);

        // A página não leva nada do cliente nem da venda.
        var texto = pagina.GetRawText();
        Assert.DoesNotContain("José", texto);
        Assert.DoesNotContain("cliente", texto, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Link_vencido_nao_mostra_o_pix()
    {
        var db = await Lojas();
        var codigo = LinkDePagamento.Gerar(1, 15m, "VENDA1", Chave, DateTime.UtcNow - LinkDePagamento.Validade - TimeSpan.FromMinutes(1));
        var pagina = Json(await Publico(db).Ver(codigo));
        Assert.True(pagina.GetProperty("vencido").GetBoolean());
        Assert.False(pagina.TryGetProperty("pix", out _));
    }

    [Fact]
    public async Task Outra_loja_nao_cria_link_e_sem_pix_ou_valor_zero_e_recusado()
    {
        var db = await Lojas();
        Assert.IsType<ForbidResult>(await Loja(db, "dona2").Criar(1, new LinkDePagamentoRequest(15m, "X")));
        Assert.IsType<BadRequestObjectResult>(await Loja(db, "dona").Criar(1, new LinkDePagamentoRequest(0m, "X")));
        Assert.IsType<BadRequestObjectResult>(await Loja(db, "dona").Criar(1, new LinkDePagamentoRequest(-5m, "X")));
        Assert.IsType<BadRequestObjectResult>(await Loja(db, "dona2").Criar(2, new LinkDePagamentoRequest(15m, "X"))); // loja 2 sem chave Pix
        Assert.IsType<NotFoundObjectResult>(await Publico(db).Ver("abc.def"));
    }

    [Fact]
    public async Task Salva_o_whatsapp_do_cliente_so_na_propria_loja()
    {
        var db = await Lojas();
        db.EmpresaAtualId = null;
        var ok = Json(await Clientes(db, "atendente").AtualizarTelefone(1, 10, new TelefoneDoClienteRequest("(16) 99123-4567")));
        Assert.Equal("(16) 99123-4567", ok.GetProperty("Telefone").GetString());

        Assert.IsType<BadRequestObjectResult>(await Clientes(db, "dona").AtualizarTelefone(1, 10, new TelefoneDoClienteRequest("123")));
        Assert.IsType<BadRequestObjectResult>(await Clientes(db, "dona").AtualizarTelefone(1, 10, new TelefoneDoClienteRequest("")));
        // Cliente de outra loja: não acha (nem pelo id).
        Assert.IsType<NotFoundObjectResult>(await Clientes(db, "dona").AtualizarTelefone(1, 20, new TelefoneDoClienteRequest("(16) 99123-4567")));
        Assert.IsType<ForbidResult>(await Clientes(db, "dona2").AtualizarTelefone(1, 10, new TelefoneDoClienteRequest("(16) 99123-4567")));

        db.EmpresaAtualId = null;
        Assert.Null(await db.Clientes.IgnoreQueryFilters().Where(c => c.Id == 20).Select(c => c.Telefone).SingleAsync());
    }
}
