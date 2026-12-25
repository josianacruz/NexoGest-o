using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Comandas;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.PedidoOnline;
using NexoGestao.Api.Pix;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Mesa pelo QR Code: a mesa tem uma conta só, o cliente chama o garçom ou pede a conta, e o primeiro pedido espera o "Aceitar".
public class MesaPeloQrCodeTests
{
    private const string ChaveAleatoria = "123e4567-e12b-12d1-a456-426655440000";

    private static ControllerContext Contexto(string? usuario = null)
    {
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        var http = new DefaultHttpContext { RequestServices = new ServiceCollection().AddSingleton<IConfiguration>(cfg).BuildServiceProvider() };
        if (usuario is not null)
            http.User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, usuario) }, "teste"));
        return new ControllerContext { HttpContext = http };
    }

    private static async Task<(AppDbContext Db, int Lanche, int Refri)> Lanchonete(bool confirmar = true)
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var empresa = new Empresa { Id = 1, Nome = "Lanchonete da Ana", WhatsApp = "5516999990000" };
        db.Empresas.AddRange(empresa, new Empresa { Id = 2, Nome = "Outra" });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "de-fora", EmpresaId = 2, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, empresa, "Alimentacao");
        var lanche = new Produto { EmpresaId = 1, Nome = "X-bacon", Categoria = "Lanches", Preco = 20, Estoque = 50, Ativo = true };
        var refri = new Produto { EmpresaId = 1, Nome = "Refrigerante", Categoria = "Bebidas", Preco = 6, Estoque = 50, Ativo = true };
        db.Produtos.AddRange(lanche, refri);
        db.ConfiguracoesPedidoOnline.Add(new ConfiguracaoPedidoOnline
        {
            EmpresaId = 1, Ativo = true, AceitaNoLocal = true, AceitaRetirar = true, AceitaEntrega = true, ConfirmarPrimeiroPedidoDaMesa = confirmar,
        });
        db.ConfiguracoesPix.Add(new ConfiguracaoPix { EmpresaId = 1, TipoChavePix = TipoChavePix.Aleatoria, ChavePix = ChaveAleatoria, NomeRecebedor = "ANA LANCHES", CidadeRecebedor = "RIBEIRAO PRETO" });
        await db.SaveChangesAsync();
        return (db, lanche.Id, refri.Id);
    }

    private static PedidoOnlinePublicoController Publico(AppDbContext db) => new(db) { ControllerContext = Contexto() };
    private static ComandasController Loja(AppDbContext db, string usuario = "dona") => new(db) { ControllerContext = Contexto(usuario) };
    private static JsonElement Json(IActionResult r) => JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(r).Value);
    private static string Mensagem(IActionResult r) => JsonSerializer.SerializeToElement(((ObjectResult)r).Value).GetProperty("mensagem").GetString()!;

    private static PedidoOnlineRequest DaMesa(string nome, string mesa, string? chave, params (int Id, int Qtd)[] itens) =>
        new(nome, null, ModoPedido.NoLocal, mesa, null, null, true, itens.Select(i => new ItemPedidoOnline(i.Id, i.Qtd)).ToList(),
            Chave: chave, MesaDoQrCode: true);

    private static Task<List<Comanda>> Abertas(AppDbContext db) =>
        db.Comandas.IgnoreQueryFilters().Include(c => c.Itens).Where(c => c.Status == StatusComanda.Aberta).ToListAsync();

    [Fact]
    public async Task Dois_pedidos_da_mesma_mesa_viram_uma_conta_so()
    {
        var (db, lanche, refri) = await Lanchonete();
        var a = Json(await Publico(db).Pedir(1, DaMesa("Ana", "3", "chave-ana-0001", (lanche, 1), (refri, 1))));
        var b = Json(await Publico(db).Pedir(1, DaMesa("Bia", "03", "chave-bia-0001", (lanche, 2))));

        Assert.Equal(a.GetProperty("codigo").GetString(), b.GetProperty("codigo").GetString());
        Assert.True(b.GetProperty("juntou").GetBoolean());
        Assert.Equal(40m, b.GetProperty("total").GetDecimal()); // o total do que ela pediu agora

        var c = Assert.Single(await Abertas(db));
        Assert.Equal("3", c.Mesa);
        Assert.Equal(2, c.PedidosNaMesa);
        Assert.Equal(3, c.Itens.Single(i => i.ProdutoId == lanche).Quantidade);
        Assert.Equal(1, c.Itens.Single(i => i.ProdutoId == refri).Quantidade);
        Assert.False(c.PagarPorPix); // a mesa paga no fim, em "Pedir a conta"

        // Outra mesa tem a sua própria conta.
        var outra = Json(await Publico(db).Pedir(1, DaMesa("Caio", "4", "chave-caio-001", (lanche, 1))));
        Assert.NotEqual(a.GetProperty("codigo").GetString(), outra.GetProperty("codigo").GetString());
        Assert.Equal(2, (await Abertas(db)).Count);
    }

    [Fact]
    public async Task Toque_duplo_com_a_mesma_chave_nao_soma_duas_vezes()
    {
        var (db, lanche, _) = await Lanchonete();
        Json(await Publico(db).Pedir(1, DaMesa("Ana", "3", "chave-ana-0001", (lanche, 1))));
        Json(await Publico(db).Pedir(1, DaMesa("Bia", "3", "chave-bia-0001", (lanche, 1))));
        var repetido = Json(await Publico(db).Pedir(1, DaMesa("Bia", "3", "chave-bia-0001", (lanche, 1))));

        Assert.True(repetido.GetProperty("repetido").GetBoolean());
        Assert.Equal(2, Assert.Single(await Abertas(db)).Itens.Single().Quantidade);
    }

    [Fact]
    public async Task Mesa_digitada_sem_o_qr_continua_como_antes()
    {
        var (db, lanche, _) = await Lanchonete();
        var semQr = new PedidoOnlineRequest("Ana", null, ModoPedido.NoLocal, "3", null, null, true, new() { new(lanche, 1) });
        Json(await Publico(db).Pedir(1, semQr));
        Json(await Publico(db).Pedir(1, semQr with { NomeCliente = "Bia" }));

        var abertas = await Abertas(db);
        Assert.Equal(2, abertas.Count);
        Assert.All(abertas, c => Assert.True(c.PagarPorPix));
        Assert.All(abertas, c => Assert.Equal(0, c.PedidosNaMesa));
        Assert.All(abertas, c => Assert.False(c.AguardandoAceite));
    }

    [Fact]
    public async Task Primeiro_pedido_da_mesa_espera_o_aceitar_quando_a_loja_quer()
    {
        var (db, lanche, _) = await Lanchonete();
        var codigo = Json(await Publico(db).Pedir(1, DaMesa("Ana", "3", "chave-ana-0001", (lanche, 1)))).GetProperty("codigo").GetString()!;
        Assert.True(Json(await Publico(db).Acompanhar(codigo)).GetProperty("aguardandoAceite").GetBoolean());

        var id = (await Abertas(db)).Single().Id;
        var lista = Json(await Loja(db).Listar(1)).EnumerateArray().Single();
        Assert.True(lista.GetProperty("AguardandoAceite").GetBoolean());

        Assert.IsType<ForbidResult>(await Loja(db, "de-fora").Aceitar(1, id));
        Json(await Loja(db).Aceitar(1, id));
        Assert.False(Json(await Publico(db).Acompanhar(codigo)).GetProperty("aguardandoAceite").GetBoolean());

        var (db2, lanche2, _) = await Lanchonete(confirmar: false);
        var codigo2 = Json(await Publico(db2).Pedir(1, DaMesa("Ana", "3", "chave-ana-0001", (lanche2, 1)))).GetProperty("codigo").GetString()!;
        Assert.False(Json(await Publico(db2).Acompanhar(codigo2)).GetProperty("aguardandoAceite").GetBoolean());
    }

    [Fact]
    public async Task Pedir_a_conta_acende_na_loja_e_mostra_o_pix_do_total_da_mesa()
    {
        var (db, lanche, refri) = await Lanchonete();
        var codigo = Json(await Publico(db).Pedir(1, DaMesa("Ana", "3", "chave-ana-0001", (lanche, 1)))).GetProperty("codigo").GetString()!;
        Json(await Publico(db).Pedir(1, DaMesa("Bia", "3", "chave-bia-0001", (refri, 2))));

        var antes = Json(await Publico(db).Acompanhar(codigo));
        Assert.True(antes.GetProperty("contaDaMesa").GetBoolean());
        Assert.Equal(JsonValueKind.Null, antes.GetProperty("pix").ValueKind);
        Assert.IsType<NotFoundObjectResult>(await Publico(db).AvisarQuePagou(codigo)); // sem pedir a conta, não tem Pix

        Json(await Publico(db).Chamar(codigo, new ChamarRequest(ChamadoMesa.Conta)));
        var depois = Json(await Publico(db).Acompanhar(codigo));
        Assert.True(depois.GetProperty("contaPedida").GetBoolean());
        Assert.Equal(32m, depois.GetProperty("total").GetDecimal());
        Assert.Contains("540532.00", depois.GetProperty("pix").GetProperty("copiaECola").GetString());
        Json(await Publico(db).AvisarQuePagou(codigo));

        var naLoja = Json(await Loja(db).Listar(1)).EnumerateArray().Single();
        Assert.Equal((int)ChamadoMesa.Conta, naLoja.GetProperty("Chamado").GetInt32());

        var id = (await Abertas(db)).Single().Id;
        Json(await Loja(db).Atendido(1, id));
        Assert.Equal(JsonValueKind.Null, Json(await Loja(db).Listar(1)).EnumerateArray().Single().GetProperty("Chamado").ValueKind);
        Assert.NotEqual(JsonValueKind.Null, Json(await Publico(db).Acompanhar(codigo)).GetProperty("pix").ValueKind); // o Pix continua

        // Pediu mais depois da conta: a conta mudou, então o cliente pede de novo para ver o total novo.
        Json(await Publico(db).Pedir(1, DaMesa("Ana", "3", "chave-ana-0002", (lanche, 1))));
        Assert.False(Json(await Publico(db).Acompanhar(codigo)).GetProperty("contaPedida").GetBoolean());
    }

    [Fact]
    public async Task Chamar_o_garcom_acende_ate_alguem_atender()
    {
        var (db, lanche, _) = await Lanchonete();
        var codigo = Json(await Publico(db).Pedir(1, DaMesa("Ana", "3", "chave-ana-0001", (lanche, 1)))).GetProperty("codigo").GetString()!;
        Json(await Publico(db).Chamar(codigo, new ChamarRequest(ChamadoMesa.Garcom)));

        Assert.True(Json(await Publico(db).Acompanhar(codigo)).GetProperty("garcomChamado").GetBoolean());
        Assert.Equal((int)ChamadoMesa.Garcom, Json(await Loja(db).Listar(1)).EnumerateArray().Single().GetProperty("Chamado").GetInt32());

        Json(await Loja(db).Atendido(1, (await Abertas(db)).Single().Id));
        Assert.False(Json(await Publico(db).Acompanhar(codigo)).GetProperty("garcomChamado").GetBoolean());
    }

    [Fact]
    public async Task So_a_conta_da_mesa_pelo_qr_pode_chamar()
    {
        var (db, lanche, _) = await Lanchonete();
        var retirada = Json(await Publico(db).Pedir(1, new PedidoOnlineRequest("Ana", null, ModoPedido.Retirar, null, null, null, false, new() { new(lanche, 1) })))
            .GetProperty("codigo").GetString()!;
        Assert.IsType<NotFoundObjectResult>(await Publico(db).Chamar(retirada, new ChamarRequest(ChamadoMesa.Garcom)));
        Assert.IsType<NotFoundObjectResult>(await Publico(db).Chamar("codigo-que-nao-existe-123", new ChamarRequest(ChamadoMesa.Conta)));
    }

    [Fact]
    public async Task Ninguem_muda_o_pedido_da_mesa_depois_que_outra_pessoa_pediu_junto()
    {
        var (db, lanche, refri) = await Lanchonete();
        var codigo = Json(await Publico(db).Pedir(1, DaMesa("Ana", "3", "chave-ana-0001", (lanche, 1)))).GetProperty("codigo").GetString()!;
        Assert.True(Json(await Publico(db).Acompanhar(codigo)).GetProperty("podeMudar").GetBoolean());

        Json(await Publico(db).Pedir(1, DaMesa("Bia", "3", "chave-bia-0001", (refri, 1))));
        Assert.False(Json(await Publico(db).Acompanhar(codigo)).GetProperty("podeMudar").GetBoolean());

        var trocar = DaMesa("Ana", "3", "chave-ana-0002", (lanche, 5)) with { TrocarCodigo = codigo };
        var r = await Publico(db).Pedir(1, trocar);
        Assert.IsType<ConflictObjectResult>(r);
        Assert.Contains("Outra pessoa da mesa", Mensagem(r));
        var c = Assert.Single(await Abertas(db));
        Assert.Equal(1, c.Itens.Single(i => i.ProdutoId == refri).Quantidade); // o pedido da Bia continua lá
    }

    [Theory]
    [InlineData(" 3 ", "3")]
    [InlineData("03", "3")]
    [InlineData("Mesa 7", "7")]
    [InlineData("Varanda 2", "Varanda 2")]
    [InlineData("   ", null)]
    public void Numero_da_mesa_e_normalizado(string digitado, string? esperado) =>
        Assert.Equal(esperado, MesaDaComanda.Normalizar(digitado));
}
