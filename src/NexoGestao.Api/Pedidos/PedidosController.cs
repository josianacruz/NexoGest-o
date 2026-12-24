using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Pedidos;

public record CriarPedidoRequest(int? ComandaId, OrigemComanda Origem, ModoPedido Modalidade,
    string? NomeCliente = null, string? Celular = null, string? Mesa = null, string? Endereco = null,
    string? Observacao = null, List<ItemPedidoRequest>? Itens = null);
public record ItemPedidoRequest(int? ProdutoId, string Nome, int Quantidade, decimal PrecoUnitario, string? Observacao = null);
public record TransicaoRequest(StatusProducao? Producao = null, StatusDestino? Destino = null);

// Etapa 1: API do Pedido (sem painel novo). Transições validadas no servidor, histórico
// imutável e isolamento por empresa. Estoque/caixa continuam na comanda/venda.
[ApiController]
[Route("api/empresas/{empresaId:int}/pedidos")]
[Authorize]
public class PedidosController : TenantControllerBase
{
    public PedidosController(AppDbContext context) : base(context) { }

    [HttpGet]
    public async Task<IActionResult> Listar(int empresaId, int? comandaId = null)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas) is null)
            return Forbid();
        var pedidos = await Context.Pedidos.AsNoTracking()
            .Where(p => comandaId == null || p.ComandaId == comandaId)
            .OrderByDescending(p => p.CriadoEm)
            .Take(200)
            .Select(p => new
            {
                p.Id, p.Numero, p.ComandaId, p.Origem, p.Modalidade, p.Producao, p.Destino, p.Pagamento,
                p.NomeCliente, p.Mesa, p.CriadoEm, p.AtualizadoEm,
                Itens = p.Itens.Select(i => new { i.ProdutoId, i.Nome, i.Quantidade, i.PrecoUnitario, i.Observacao }),
            })
            .ToListAsync();
        return Ok(pedidos);
    }

    [HttpGet("{pedidoId:int}")]
    public async Task<IActionResult> Detalhe(int empresaId, int pedidoId)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas) is null)
            return Forbid();
        var pedido = await Context.Pedidos.AsNoTracking()
            .Where(p => p.Id == pedidoId)
            .Select(p => new
            {
                p.Id, p.Numero, p.ComandaId, p.Origem, p.Modalidade, p.Producao, p.Destino, p.Pagamento,
                p.NomeCliente, p.Celular, p.Mesa, p.Endereco, p.Observacao, p.CriadoEm, p.AtualizadoEm,
                Itens = p.Itens.Select(i => new { i.ProdutoId, i.Nome, i.Quantidade, i.PrecoUnitario, i.Observacao }),
                Historico = p.Historico.OrderBy(h => h.CriadoEm).ThenBy(h => h.Id)
                    .Select(h => new { h.Campo, h.De, h.Para, h.UsuarioId, h.CriadoEm }),
            })
            .FirstOrDefaultAsync();
        return pedido is null ? NotFound(new { mensagem = "Pedido não encontrado." }) : Ok(pedido);
    }

    // Vários pedidos podem nascer da mesma comanda (ex.: mesa pedindo de novo pelo QR Code).
    [HttpPost]
    public async Task<IActionResult> Criar(int empresaId, CriarPedidoRequest request)
    {
        var autorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (autorizada is null)
            return Forbid();
        if (!Enum.IsDefined(request.Origem) || !Enum.IsDefined(request.Modalidade))
            return BadRequest(new { mensagem = "Origem ou modalidade inválida." });
        if (request.Modalidade == ModoPedido.Entrega && string.IsNullOrWhiteSpace(request.Endereco))
            return BadRequest(new { mensagem = "Informe o endereço para a entrega." });
        Comanda? comanda = null;
        if (request.ComandaId is { } comandaId)
        {
            comanda = await Context.Comandas.Include(c => c.Itens).FirstOrDefaultAsync(c => c.Id == comandaId);
            if (comanda is null || comanda.Status != StatusComanda.Aberta)
                return NotFound(new { mensagem = "Comanda não encontrada ou já fechada." });
        }
        var itens = request.Itens ?? new();
        if (itens.Any(i => i.Quantidade <= 0 || string.IsNullOrWhiteSpace(i.Nome)))
            return BadRequest(new { mensagem = "Item inválido no pedido." });

        var numero = (await Context.Pedidos.MaxAsync(p => (int?)p.Numero) ?? 0) + 1;
        var pedido = new Pedido
        {
            EmpresaId = autorizada.Value,
            ComandaId = comanda?.Id,
            Numero = numero,
            Origem = request.Origem,
            Modalidade = request.Modalidade,
            NomeCliente = request.NomeCliente,
            Celular = request.Celular,
            Mesa = request.Mesa,
            Endereco = request.Endereco,
            Observacao = request.Observacao,
        };
        foreach (var i in itens)
        {
            // Com comanda, o item entra na conta (total/estoque/fechamento saem dela, uma vez só)
            // e o snapshot usa nome/preço do produto, não o que veio no pedido.
            var produto = i.ProdutoId is { } pid
                ? await Context.Produtos.FirstOrDefaultAsync(x => x.Id == pid && x.Ativo)
                : null;
            if (comanda is not null && produto is null)
                return BadRequest(new { mensagem = "Item do pedido precisa ser um produto ativo da loja." });
            if (comanda is not null && produto is not null)
            {
                var linha = comanda.Itens.FirstOrDefault(x => x.ProdutoId == produto.Id);
                if (linha is null)
                    comanda.Itens.Add(new ItemComanda { ComandaId = comanda.Id, ProdutoId = produto.Id, Quantidade = i.Quantidade });
                else
                    linha.Quantidade += i.Quantidade;
            }
            pedido.Itens.Add(new ItemPedido
            {
                EmpresaId = autorizada.Value, ProdutoId = i.ProdutoId,
                Nome = produto?.Nome ?? i.Nome.Trim(),
                Quantidade = i.Quantidade, PrecoUnitario = produto?.Preco ?? i.PrecoUnitario, Observacao = i.Observacao,
            });
        }
        pedido.Historico.Add(new HistoricoPedido
        {
            EmpresaId = autorizada.Value, Campo = "Criacao",
            Para = $"{pedido.Origem}/{pedido.Modalidade}", UsuarioId = UsuarioId,
        });
        Context.Pedidos.Add(pedido);
        for (var tentativa = 0; ; tentativa++)
        {
            try { await Context.SaveChangesAsync(); break; }
            catch (DbUpdateException) when (tentativa < 2)
            {
                // Número repetiu numa criação simultânea: índice único barrou, tenta o próximo.
                pedido.Numero = (await Context.Pedidos.AsNoTracking().MaxAsync(x => (int?)x.Numero) ?? 0) + 1 + tentativa;
            }
        }
        return Ok(new { pedido.Id, pedido.Numero, pedido.ComandaId, pedido.Producao, pedido.Destino, pedido.Pagamento });
    }

    [HttpPut("{pedidoId:int}/transicao")]
    public async Task<IActionResult> Transicionar(int empresaId, int pedidoId, TransicaoRequest request)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas) is null)
            return Forbid();
        if (request.Producao is null && request.Destino is null)
            return BadRequest(new { mensagem = "Diga a nova produção ou o novo destino." });
        if (request.Producao is { } p && !Enum.IsDefined(p) || request.Destino is { } d && !Enum.IsDefined(d))
            return BadRequest(new { mensagem = "Status inválido." });

        var pedido = await Context.Pedidos.Include(x => x.Comanda).FirstOrDefaultAsync(x => x.Id == pedidoId);
        if (pedido is null)
            return NotFound(new { mensagem = "Pedido não encontrado." });

        if (request.Producao is { } producao && PedidoFluxo.TransicionarProducao(pedido, producao, UsuarioId) is { } erroProducao)
            return BadRequest(new { mensagem = erroProducao });
        if (request.Destino is { } destino && PedidoFluxo.TransicionarDestino(pedido, destino, UsuarioId) is { } erroDestino)
            return BadRequest(new { mensagem = erroDestino });

        // Espelho na Etapa antiga, para Comandas/Entregas/cliente continuarem vendo o mesmo andamento.
        if (pedido.Comanda is not null)
            pedido.Comanda.Etapa = PedidoFluxo.EtapaAntigaEquivalente(pedido);
        await Context.SaveChangesAsync();
        return Ok(new { pedido.Id, pedido.Producao, pedido.Destino, pedido.Pagamento });
    }

    [HttpPut("{pedidoId:int}/cancelar")]
    public async Task<IActionResult> Cancelar(int empresaId, int pedidoId)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas) is null)
            return Forbid();
        var pedido = await Context.Pedidos.FirstOrDefaultAsync(x => x.Id == pedidoId);
        if (pedido is null)
            return NotFound(new { mensagem = "Pedido não encontrado." });
        if (PedidoFluxo.Cancelar(pedido, UsuarioId) is { } erro)
            return BadRequest(new { mensagem = erro });
        await Context.SaveChangesAsync();
        return Ok(new { pedido.Id, pedido.Producao, pedido.Destino, pedido.Pagamento });
    }

    // Loja conferiu o Pix no banco: marca Pago sem mexer em produção/destino.
    [HttpPut("{pedidoId:int}/confirmar-pix")]
    public async Task<IActionResult> ConfirmarPix(int empresaId, int pedidoId)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas) is null)
            return Forbid();
        var pedido = await Context.Pedidos.Include(x => x.Comanda).Include(x => x.Historico).FirstOrDefaultAsync(x => x.Id == pedidoId);
        if (pedido is null)
            return NotFound(new { mensagem = "Pedido não encontrado." });
        if (pedido.Comanda is not { PagarPorPix: true, ClienteAvisouPix: true })
            return BadRequest(new { mensagem = "Esse pedido não tem Pix avisado pelo cliente." });
        PedidoFluxo.SincronizarPix(pedido, clienteAvisou: true, lojaConfirmou: true, UsuarioId);
        await Context.SaveChangesAsync();
        return Ok(new { pedido.Id, pedido.Producao, pedido.Destino, pedido.Pagamento });
    }
}
