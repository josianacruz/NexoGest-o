using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;

namespace NexoGestao.Api.PedidoOnline;

public record LocalDoMotoboyRequest(double? Latitude, double? Longitude);

// Página do motoboy: abre pelo link que a loja mandou, sem login. Mostra só o necessário para entregar
// (nome do cliente, celular, endereço, itens, valor e como paga) e tem o botão "Entreguei".
// LGPD: depois de entregue, ou passadas algumas horas da saída, o link não mostra mais nada do cliente.
[ApiController]
[Route("api/publico/entrega")]
[Microsoft.AspNetCore.Authorization.AllowAnonymous]
public class EntregaPublicaController : ControllerBase
{
    public static readonly TimeSpan ValidadeDoLink = TimeSpan.FromHours(12);

    private readonly AppDbContext Context;

    public EntregaPublicaController(AppDbContext context)
    {
        Context = context;
    }

    public static bool LinkAindaVale(Comanda c, DateTime agora) =>
        c.Etapa == EtapaPedido.Pronto && c.SaiuEm is { } saiu && agora - saiu <= ValidadeDoLink;

    [HttpGet("{codigo}")]
    [EnableRateLimiting("publico-leitura")]
    public async Task<IActionResult> Ver(string codigo)
    {
        var comanda = await BuscarAsync(codigo, comItens: true);
        if (comanda is null)
            return NotFound(new { mensagem = "Este link de entrega não vale mais. Peça um novo para a loja." });

        var loja = await Context.Empresas.AsNoTracking().Where(e => e.Id == comanda.EmpresaId).Select(e => new { e.Nome, e.WhatsApp }).FirstAsync();
        Response.Headers.CacheControl = "no-store";

        if (!LinkAindaVale(comanda, DateTime.UtcNow))
            return Ok(new { loja, comanda.Numero, entregue = comanda.Etapa == EtapaPedido.Entregue, encerrado = true });

        var itens = comanda.Itens.Select(i => new
        {
            Nome = BebidaGelada.NomeComEscolha(i.Produto.Nome, i.Gelada),
            i.Quantidade,
            subtotal = PrecoPorQuantidade.Total(i.Produto.Preco, PrecoPorQuantidade.Ler(i.Produto.FaixasPrecoJson), i.Quantidade),
        }).ToList();

        return Ok(new
        {
            loja,
            comanda.Numero,
            entregue = false,
            encerrado = false,
            comanda.Entregador,
            comanda.NomeCliente,
            comanda.Celular,
            comanda.Endereco,
            comanda.Bairro,
            comanda.Observacao,
            itens = itens.Select(i => new { i.Nome, i.Quantidade }),
            taxaEntrega = comanda.TaxaEntrega,
            descontoFidelidade = comanda.DescontoFidelidade,
            total = itens.Sum(i => i.subtotal) + comanda.TaxaEntrega - comanda.DescontoFidelidade,
            comanda.PagarPorPix,
            comanda.ClienteAvisouPix,
            jaPago = comanda.Status == StatusComanda.Fechada,
            comanda.SaiuEm,
            mostrandoLocal = comanda.LocalizacaoEm is { } em && DateTime.UtcNow - em <= TempoDoPontoValer,
        });
    }

    [HttpPost("{codigo}/entreguei")]
    [EnableRateLimiting("publico")]
    public async Task<IActionResult> Entreguei(string codigo)
    {
        var comanda = await BuscarAsync(codigo, comItens: false, rastrear: true);
        if (comanda is null)
            return NotFound(new { mensagem = "Este link de entrega não vale mais. Peça um novo para a loja." });
        if (comanda.Etapa == EtapaPedido.Entregue)
            return Ok(new { entregue = true });
        if (!LinkAindaVale(comanda, DateTime.UtcNow))
            return NotFound(new { mensagem = "Este link de entrega não vale mais. Peça um novo para a loja." });

        comanda.Etapa = EtapaPedido.Entregue;
        comanda.EntregueEm = DateTime.UtcNow;
        comanda.ApagarLocalizacao();
        await Context.SaveChangesAsync();
        return Ok(new { entregue = true });
    }

    // Ponto mais velho que isso não aparece mais no mapa da loja (o celular do motoboy parou de mandar).
    public static readonly TimeSpan TempoDoPontoValer = TimeSpan.FromMinutes(10);

    // O motoboy tocou em "Mostrar onde estou": a página manda o ponto do GPS de tempos em tempos enquanto está aberta.
    // Vale só com o pedido a caminho; guarda só o último ponto.
    [HttpPost("{codigo}/local")]
    [EnableRateLimiting("publico-leitura")]
    public async Task<IActionResult> MandarLocal(string codigo, LocalDoMotoboyRequest request)
    {
        if (request.Latitude is not { } lat || request.Longitude is not { } lng
            || double.IsNaN(lat) || double.IsNaN(lng) || lat is < -90 or > 90 || lng is < -180 or > 180)
            return BadRequest(new { mensagem = "Não deu para ler a localização. Tente de novo." });
        var comanda = await BuscarAsync(codigo, comItens: false, rastrear: true);
        if (comanda is null || !LinkAindaVale(comanda, DateTime.UtcNow))
            return NotFound(new { mensagem = "Este link de entrega não vale mais. Peça um novo para a loja." });

        comanda.LatitudeMotoboy = Math.Round(lat, 5); // ~1 metro: basta para o mapa
        comanda.LongitudeMotoboy = Math.Round(lng, 5);
        comanda.LocalizacaoEm = DateTime.UtcNow;
        await Context.SaveChangesAsync();
        return Ok(new { mostrandoLocal = true });
    }

    [HttpPost("{codigo}/parar-local")]
    [EnableRateLimiting("publico")]
    public async Task<IActionResult> PararLocal(string codigo)
    {
        var comanda = await BuscarAsync(codigo, comItens: false, rastrear: true);
        if (comanda is null)
            return NotFound(new { mensagem = "Este link de entrega não vale mais. Peça um novo para a loja." });
        comanda.ApagarLocalizacao();
        await Context.SaveChangesAsync();
        return Ok(new { mostrandoLocal = false });
    }

    private async Task<Comanda?> BuscarAsync(string codigo, bool comItens, bool rastrear = false)
    {
        if (!PedidoOnlinePublicoController.CodigoValido(codigo))
            return null;
        IQueryable<Comanda> q = Context.Comandas.IgnoreQueryFilters();
        if (!rastrear) q = q.AsNoTracking();
        if (comItens) q = q.Include(c => c.Itens).ThenInclude(i => i.Produto);
        return await q.FirstOrDefaultAsync(c => c.CodigoEntregador == codigo && c.Modo == ModoPedido.Entrega);
    }
}
