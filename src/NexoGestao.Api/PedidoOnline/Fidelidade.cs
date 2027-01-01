using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.PedidoOnline;

// Fidelidade do pedido pelo site: o cliente é reconhecido pelo celular. A cada N pedidos que a loja fechou,
// o próximo pedido ganha o desconto que a dona escolheu. O desconto entra sozinho no pedido e a loja só confirma ao fechar.
public static class Fidelidade
{
    public const int PedidosMinimos = 2;
    public const int PedidosMaximos = 50;
    public const decimal DescontoMaximo = 500;

    public static bool Ligada(ConfiguracaoPedidoOnline c) =>
        c.FidelidadeAtiva && c.FidelidadePedidos >= PedidosMinimos && c.FidelidadeDesconto > 0;

    // Só os números, e só os 11 últimos (tira o 55 do país): "(16) 99123-4567" e "5516991234567" são o mesmo cliente.
    public static string? Chave(string? celular)
    {
        if (string.IsNullOrWhiteSpace(celular)) return null;
        var d = new string(celular.Where(char.IsDigit).ToArray());
        if (d.Length < 10) return null;
        return d.Length > 11 ? d[^11..] : d;
    }

    public record Situacao(int Fechados, int Usados, int Meta)
    {
        // Pedidos que já contam para o próximo desconto.
        public int NoCartao => Math.Max(0, Fechados - Usados * Meta);
        public bool Ganhou => NoCartao >= Meta;
        public int Faltam => Math.Max(0, Meta - NoCartao);
    }

    // Conta os pedidos pelo site deste celular nesta loja: fechados e os que já usaram o desconto.
    // semComanda: o pedido que está sendo mudado não conta como "já usou".
    public static async Task<Situacao?> SituacaoAsync(AppDbContext context, ConfiguracaoPedidoOnline config, string? celular, int? semComanda = null)
    {
        var chave = Chave(celular);
        if (!Ligada(config) || chave is null)
            return null;
        var desde = DateTime.UtcNow.AddYears(-1);
        var comandas = await context.Comandas.IgnoreQueryFilters().AsNoTracking()
            .Where(c => c.EmpresaId == config.EmpresaId && c.Origem == OrigemComanda.Site && c.Celular != null && c.DataAbertura >= desde)
            .Select(c => new { c.Id, c.Celular, c.Status, c.DescontoFidelidade })
            .Take(5000)
            .ToListAsync();
        var doCliente = comandas.Where(c => c.Id != semComanda && Chave(c.Celular) == chave).ToList();
        return new Situacao(
            doCliente.Count(c => c.Status == StatusComanda.Fechada && c.DescontoFidelidade == 0),
            doCliente.Count(c => c.DescontoFidelidade > 0),
            config.FidelidadePedidos);
    }

    // Quanto de desconto este pedido ganha (nunca mais do que os itens).
    public static decimal DescontoPara(ConfiguracaoPedidoOnline config, Situacao? s, decimal valorDosItens) =>
        s is { Ganhou: true } ? Math.Min(config.FidelidadeDesconto, valorDosItens) : 0;
}
