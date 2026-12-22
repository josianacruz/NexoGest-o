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
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Etapas do pedido pelo site (o cliente acompanha), link do motoboy com "Entreguei" e painel de entregas da loja.
public class EntregasTests
{
    private static ControllerContext Contexto(string? usuario = null)
    {
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        var http = new DefaultHttpContext { RequestServices = new ServiceCollection().AddSingleton<IConfiguration>(cfg).BuildServiceProvider() };
        if (usuario is not null)
            http.User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, usuario) }, "teste"));
        return new ControllerContext { HttpContext = http };
    }

    private static async Task<(AppDbContext Db, int Lanche)> Lanchonete()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var empresa = new Empresa { Id = 1, Nome = "Lanchonete da Ana", WhatsApp = "5516999990000" };
        db.Empresas.AddRange(empresa, new Empresa { Id = 2, Nome = "Outra" });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "de-fora", EmpresaId = 2, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, empresa, "Alimentacao");
        var lanche = new Produto { EmpresaId = 1, Nome = "X-bacon", Categoria = "Lanches", Preco = 20, Estoque = 50, Ativo = true };
        db.Produtos.Add(lanche);
        db.ConfiguracoesPedidoOnline.Add(new ConfiguracaoPedidoOnline { EmpresaId = 1, Ativo = true, AceitaNoLocal = true, AceitaRetirar = true, AceitaEntrega = true });
        await db.SaveChangesAsync();
        return (db, lanche.Id);
    }

    private static PedidoOnlinePublicoController Publico(AppDbContext db) => new(db) { ControllerContext = Contexto() };
    private static EntregaPublicaController Motoboy(AppDbContext db) => new(db) { ControllerContext = Contexto() };
    private static EntregasController Loja(AppDbContext db, string usuario = "dona") => new(db) { ControllerContext = Contexto(usuario) };

    private static JsonElement Json(IActionResult r) => JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(r).Value);
    private static string Mensagem(IActionResult r) => JsonSerializer.SerializeToElement(((ObjectResult)r).Value).GetProperty("mensagem").GetString()!;

    private static async Task<(string Codigo, int Id)> PedirEntrega(AppDbContext db, int lanche, ModoPedido modo = ModoPedido.Entrega)
    {
        var req = new PedidoOnlineRequest("Maria Souza", "(16) 99123-4567", modo, modo == ModoPedido.NoLocal ? "4" : null,
            modo == ModoPedido.Entrega ? "Rua das Flores, 10" : null, "sem cebola", false, new List<ItemPedidoOnline> { new(lanche, 2) });
        var codigo = Json(await Publico(db).Pedir(1, req)).GetProperty("codigo").GetString()!;
        var id = await db.Comandas.IgnoreQueryFilters().Where(c => c.CodigoPublico == codigo).Select(c => c.Id).SingleAsync();
        return (codigo, id);
    }

    [Fact]
    public async Task Cliente_ve_as_etapas_que_a_loja_marca()
    {
        var (db, lanche) = await Lanchonete();
        var (codigo, id) = await PedirEntrega(db, lanche);

        Assert.Equal((int)EtapaPedido.Recebido, Json(await Publico(db).Acompanhar(codigo)).GetProperty("etapa").GetInt32());

        Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Preparando)));
        Assert.Equal((int)EtapaPedido.Preparando, Json(await Publico(db).Acompanhar(codigo)).GetProperty("etapa").GetInt32());

        Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "João da Silva")));
        var acompanhar = Json(await Publico(db).Acompanhar(codigo));
        Assert.Equal((int)EtapaPedido.Pronto, acompanhar.GetProperty("etapa").GetInt32());
        Assert.Equal("João", acompanhar.GetProperty("motoboy").GetString()); // só o primeiro nome para o cliente
    }

    [Fact]
    public async Task Saiu_para_entrega_pede_o_motoboy_e_cria_um_link_dificil_de_adivinhar()
    {
        var (db, lanche) = await Lanchonete();
        var (codigoCliente, id) = await PedirEntrega(db, lanche);

        Assert.Contains("quem vai levar", Mensagem(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "   "))));

        var r = Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "  João   da Silva ")));
        var codigo = r.GetProperty("CodigoEntregador").GetString()!;
        Assert.True(PedidoOnlinePublicoController.CodigoValido(codigo));
        Assert.NotEqual(codigoCliente, codigo);
        Assert.Equal("João da Silva", r.GetProperty("Entregador").GetString());

        // Marcar de novo com o mesmo motoboy não troca o link.
        Assert.Equal(codigo, Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "joão da silva"))).GetProperty("CodigoEntregador").GetString());
        // Outro motoboy: link novo, e o antigo para de abrir.
        var novo = Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "Pedro"))).GetProperty("CodigoEntregador").GetString()!;
        Assert.NotEqual(codigo, novo);
        Assert.IsType<NotFoundObjectResult>(await Motoboy(db).Ver(codigo));
        Assert.IsType<OkObjectResult>(await Motoboy(db).Ver(novo));
    }

    [Fact]
    public async Task Link_do_motoboy_mostra_so_o_necessario_e_entreguei_marca_entregue()
    {
        var (db, lanche) = await Lanchonete();
        var (codigoCliente, id) = await PedirEntrega(db, lanche);
        var codigo = Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "João"))).GetProperty("CodigoEntregador").GetString()!;

        var ver = Json(await Motoboy(db).Ver(codigo));
        Assert.Equal("Rua das Flores, 10", ver.GetProperty("Endereco").GetString());
        Assert.Equal("Maria Souza", ver.GetProperty("NomeCliente").GetString());
        Assert.Equal(40m, ver.GetProperty("total").GetDecimal());
        var texto = ver.GetRawText();
        Assert.DoesNotContain(codigoCliente, texto); // o link do cliente (e o Pix dele) não vai para o motoboy
        Assert.DoesNotContain("Custo", texto);
        Assert.DoesNotContain("Estoque", texto);
        Assert.DoesNotContain("EmpresaId", texto);

        Assert.IsType<OkObjectResult>(await Motoboy(db).Entreguei(codigo));
        var c = await db.Comandas.IgnoreQueryFilters().SingleAsync(x => x.Id == id);
        Assert.Equal(EtapaPedido.Entregue, c.Etapa);
        Assert.NotNull(c.EntregueEm);
        Assert.Equal(StatusComanda.Aberta, c.Status); // a loja ainda fecha a comanda com a forma de pagamento

        // Depois de entregue, o link não mostra mais nada do cliente.
        var depois = Json(await Motoboy(db).Ver(codigo)).GetRawText();
        Assert.DoesNotContain("Rua das Flores", depois);
        Assert.DoesNotContain("Maria", depois);
        Assert.DoesNotContain("99123", depois);
        Assert.IsType<OkObjectResult>(await Motoboy(db).Entreguei(codigo)); // tocar de novo não dá erro
        Assert.Equal((int)EtapaPedido.Entregue, Json(await Publico(db).Acompanhar(codigoCliente)).GetProperty("etapa").GetInt32());
    }

    [Fact]
    public async Task Link_do_motoboy_vence_e_some_se_o_pedido_volta_para_a_cozinha()
    {
        var (db, lanche) = await Lanchonete();
        var (_, id) = await PedirEntrega(db, lanche);
        var codigo = Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "João"))).GetProperty("CodigoEntregador").GetString()!;

        var c = await db.Comandas.IgnoreQueryFilters().SingleAsync(x => x.Id == id);
        c.SaiuEm = DateTime.UtcNow - EntregaPublicaController.ValidadeDoLink - TimeSpan.FromMinutes(1);
        await db.SaveChangesAsync();
        Assert.DoesNotContain("Rua das Flores", Json(await Motoboy(db).Ver(codigo)).GetRawText());
        Assert.IsType<NotFoundObjectResult>(await Motoboy(db).Entreguei(codigo));

        Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Preparando)));
        Assert.IsType<NotFoundObjectResult>(await Motoboy(db).Ver(codigo));
        Assert.Null((await db.Comandas.IgnoreQueryFilters().SingleAsync(x => x.Id == id)).CodigoEntregador);
        Assert.IsType<NotFoundObjectResult>(await Motoboy(db).Ver("codigo-que-nao-existe-123"));
        Assert.IsType<NotFoundObjectResult>(await Motoboy(db).Ver("1"));
    }

    [Fact]
    public async Task Na_mesa_ou_retirada_pronto_nao_pede_motoboy_nem_cria_link()
    {
        var (db, lanche) = await Lanchonete();
        var (codigo, id) = await PedirEntrega(db, lanche, ModoPedido.Retirar);
        var r = Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto)));
        Assert.Equal(JsonValueKind.Null, r.GetProperty("CodigoEntregador").ValueKind);
        Assert.Equal(JsonValueKind.Null, Json(await Publico(db).Acompanhar(codigo)).GetProperty("motoboy").ValueKind);
    }

    [Fact]
    public async Task Comanda_do_balcao_nao_tem_etapas_e_outra_loja_nao_mexe()
    {
        var (db, lanche) = await Lanchonete();
        var balcao = new Comanda { EmpresaId = 1, Numero = 99 };
        db.Comandas.Add(balcao);
        await db.SaveChangesAsync();
        Assert.IsType<BadRequestObjectResult>(await Loja(db).MudarEtapa(1, balcao.Id, new(EtapaPedido.Preparando)));
        Assert.IsType<BadRequestObjectResult>(await Loja(db).MudarEtapa(1, balcao.Id, new(null)));

        var (_, id) = await PedirEntrega(db, lanche);
        Assert.IsType<ForbidResult>(await Loja(db, "de-fora").MudarEtapa(1, id, new(EtapaPedido.Entregue)));
        var pelaOutra = await Loja(db, "de-fora").MudarEtapa(2, id, new(EtapaPedido.Entregue));
        Assert.True(pelaOutra is NotFoundObjectResult or ForbidResult);
        Assert.Equal(EtapaPedido.Recebido, (await db.Comandas.IgnoreQueryFilters().SingleAsync(x => x.Id == id)).Etapa);
    }

    [Fact]
    public async Task Painel_separa_cozinha_a_caminho_e_entregues_e_lembra_os_motoboys()
    {
        var (db, lanche) = await Lanchonete();
        var (_, a) = await PedirEntrega(db, lanche);
        var reqB = new PedidoOnlineRequest("Ana", "16988887777", ModoPedido.Entrega, null, "Rua B, 2", null, false, new List<ItemPedidoOnline> { new(lanche, 1) });
        Json(await Publico(db).Pedir(1, reqB));
        var b = await db.Comandas.IgnoreQueryFilters().Where(c => c.NomeCliente == "Ana").Select(c => c.Id).SingleAsync();
        var reqC = new PedidoOnlineRequest("Bia", "16977776666", ModoPedido.Entrega, null, "Rua C, 3", null, false, new List<ItemPedidoOnline> { new(lanche, 3) });
        Json(await Publico(db).Pedir(1, reqC));
        var c = await db.Comandas.IgnoreQueryFilters().Where(x => x.NomeCliente == "Bia").Select(x => x.Id).SingleAsync();
        await PedirEntrega(db, lanche, ModoPedido.NoLocal); // pedido da mesa não entra no painel de entregas

        Json(await Loja(db).MudarEtapa(1, b, new(EtapaPedido.Pronto, "João")));
        var codigoC = Json(await Loja(db).MudarEtapa(1, c, new(EtapaPedido.Pronto, "Pedro"))).GetProperty("CodigoEntregador").GetString()!;
        await Motoboy(db).Entreguei(codigoC);

        var painel = Json(await Loja(db).Painel(1));
        Assert.Equal(new[] { a }, painel.GetProperty("naCozinha").EnumerateArray().Select(p => p.GetProperty("Id").GetInt32()));
        var caminho = painel.GetProperty("aCaminho").EnumerateArray().Single();
        Assert.Equal(b, caminho.GetProperty("Id").GetInt32());
        Assert.Equal("João", caminho.GetProperty("Entregador").GetString());
        Assert.Equal(20m, caminho.GetProperty("total").GetDecimal());
        Assert.Equal(new[] { c }, painel.GetProperty("entregues").EnumerateArray().Select(p => p.GetProperty("Id").GetInt32()));
        Assert.Equal(new[] { "Pedro", "João" }.OrderBy(x => x), painel.GetProperty("motoboys").EnumerateArray().Select(m => m.GetString()).OrderBy(x => x));

        Assert.IsType<ForbidResult>(await Loja(db, "de-fora").Painel(1));
    }

    [Fact]
    public async Task Comandas_mostra_a_etapa_e_o_motoboy_para_a_loja()
    {
        var (db, lanche) = await Lanchonete();
        var (_, id) = await PedirEntrega(db, lanche);
        Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "João")));
        var lista = Json(await new ComandasController(db) { ControllerContext = Contexto("dona") }.Listar(1));
        var c = lista.EnumerateArray().Single();
        Assert.Equal((int)EtapaPedido.Pronto, c.GetProperty("Etapa").GetInt32());
        Assert.Equal("João", c.GetProperty("Entregador").GetString());
        Assert.True(PedidoOnlinePublicoController.CodigoValido(c.GetProperty("CodigoEntregador").GetString()));
    }
}
