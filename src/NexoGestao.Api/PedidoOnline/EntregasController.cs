using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.PedidoOnline;

public record MudarEtapaRequest(EtapaPedido? Etapa, string? Entregador = null);

// Etapas do pedido pelo site e entregas com motoboy.
// - A loja muda a etapa (Recebido, Preparando, Pronto/Saiu para entrega, Entregue) e o cliente vê na página do pedido.
// - Na entrega, a loja diz quem levou: o sistema cria um link só daquele motoboy, sem login, com o mínimo para entregar.
// - O painel mostra o que está na cozinha, o que está a caminho (quem levou e há quanto tempo) e o que já foi entregue hoje.
[ApiController]
[Route("api/empresas/{empresaId:int}/entregas")]
[Authorize]
public class EntregasController : TenantControllerBase
{
    public const int MaximoNomeEntregador = 60;

    public EntregasController(AppDbContext context) : base(context) { }

    [HttpGet]
    public async Task<IActionResult> Painel(int empresaId)
    {
        var autorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (autorizada is null)
            return Forbid();

        var inicioDoDia = DateTime.SpecifyKind(DateTime.UtcNow.AddHours(-3).Date.AddHours(3), DateTimeKind.Utc); // 00:00 de Brasília
        var lidas = await Context.Comandas.AsNoTracking()
            .Where(c => c.Origem == OrigemComanda.Site && c.Modo == ModoPedido.Entrega
                        && ((c.Status == StatusComanda.Aberta && c.Etapa != EtapaPedido.Entregue)
                            || (c.Etapa == EtapaPedido.Pronto && c.SaiuEm >= inicioDoDia.AddDays(-1))
                            || (c.Etapa == EtapaPedido.Entregue && c.EntregueEm >= inicioDoDia)))
            .OrderBy(c => c.Numero)
            .Select(c => new
            {
                c.Id,
                c.Numero,
                c.NomeCliente,
                c.Endereco,
                c.Etapa,
                c.Status,
                c.Entregador,
                c.CodigoEntregador,
                c.DataAbertura,
                c.SaiuEm,
                c.EntregueEm,
                c.PagarPorPix,
                c.ClienteAvisouPix,
                Itens = c.Itens.Select(i => new { i.Quantidade, i.Produto.Preco, i.Produto.FaixasPrecoJson }).ToList(),
            })
            .Take(200)
            .ToListAsync();

        var pedidos = lidas.Select(c => new
        {
            c.Id,
            c.Numero,
            c.NomeCliente,
            c.Endereco,
            c.Etapa,
            fechada = c.Status == StatusComanda.Fechada,
            c.Entregador,
            c.CodigoEntregador,
            c.DataAbertura,
            c.SaiuEm,
            c.EntregueEm,
            c.PagarPorPix,
            c.ClienteAvisouPix,
            total = c.Itens.Sum(i => PrecoPorQuantidade.Total(i.Preco, PrecoPorQuantidade.Ler(i.FaixasPrecoJson), i.Quantidade)),
        }).ToList();

        // Nomes já usados nos últimos 30 dias, para a loja escolher o motoboy com um toque.
        var desde = DateTime.UtcNow.AddDays(-30);
        var motoboys = (await Context.Comandas.AsNoTracking()
                .Where(c => c.Entregador != null && c.SaiuEm >= desde)
                .OrderByDescending(c => c.SaiuEm)
                .Select(c => c.Entregador!)
                .Take(200)
                .ToListAsync())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(10)
            .ToList();

        return Ok(new
        {
            naCozinha = pedidos.Where(p => p.Etapa is EtapaPedido.Recebido or EtapaPedido.Preparando),
            aCaminho = pedidos.Where(p => p.Etapa == EtapaPedido.Pronto),
            entregues = pedidos.Where(p => p.Etapa == EtapaPedido.Entregue).OrderByDescending(p => p.EntregueEm),
            motoboys,
        });
    }

    [HttpPut("{comandaId:int}/etapa")]
    public async Task<IActionResult> MudarEtapa(int empresaId, int comandaId, MudarEtapaRequest request)
    {
        var autorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (autorizada is null)
            return Forbid();
        if (request.Etapa is null || !Enum.IsDefined(request.Etapa.Value))
            return BadRequest(new { mensagem = "Escolha a etapa do pedido." });

        var comanda = await Context.Comandas.FirstOrDefaultAsync(c => c.Id == comandaId);
        if (comanda is null)
            return NotFound(new { mensagem = "Pedido não encontrado." });
        if (comanda.Origem != OrigemComanda.Site)
            return BadRequest(new { mensagem = "Só os pedidos feitos pelo site têm etapas para o cliente acompanhar." });

        var etapa = request.Etapa.Value;
        var agora = DateTime.UtcNow;
        var ehEntrega = comanda.Modo == ModoPedido.Entrega;

        if (etapa == EtapaPedido.Pronto && ehEntrega)
        {
            var nome = Limpar(request.Entregador);
            if (nome is null)
                return BadRequest(new { mensagem = "Diga quem vai levar o pedido." });
            if (nome.Length > MaximoNomeEntregador)
                return BadRequest(new { mensagem = $"Use até {MaximoNomeEntregador} letras no nome do motoboy." });
            // Outro motoboy (ou o pedido voltou e saiu de novo): link novo, e o antigo para de abrir.
            if (comanda.CodigoEntregador is null || comanda.Etapa != EtapaPedido.Pronto
                || !string.Equals(comanda.Entregador, nome, StringComparison.OrdinalIgnoreCase))
            {
                comanda.CodigoEntregador = PedidoOnlinePublicoController.NovoCodigo();
                comanda.SaiuEm = agora;
            }
            comanda.Entregador = nome;
            comanda.EntregueEm = null;
        }
        else if (etapa == EtapaPedido.Pronto)
        {
            comanda.SaiuEm ??= agora;
            comanda.EntregueEm = null;
        }
        else if (etapa == EtapaPedido.Entregue)
        {
            comanda.SaiuEm ??= agora;
            comanda.EntregueEm ??= agora;
        }
        else
        {
            // Voltou para a cozinha: o link do motoboy deixa de valer.
            comanda.CodigoEntregador = null;
            comanda.Entregador = null;
            comanda.SaiuEm = null;
            comanda.EntregueEm = null;
        }
        if (etapa >= EtapaPedido.Preparando)
            comanda.PreparandoEm ??= agora;
        else
            comanda.PreparandoEm = null;

        comanda.Etapa = etapa;
        await Context.SaveChangesAsync();

        return Ok(new { comanda.Id, comanda.Etapa, comanda.Entregador, comanda.CodigoEntregador, comanda.SaiuEm, comanda.EntregueEm });
    }

    private static string? Limpar(string? texto)
    {
        var t = string.Join(' ', (texto ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));
        t = new string(t.Where(c => !char.IsControl(c)).ToArray());
        return t.Length == 0 ? null : t;
    }
}
