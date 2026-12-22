using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Vendas;

// Regras que valem igual para a venda do balcão e para o fechamento da comanda.
public static class RegrasDaVenda
{
    public static readonly string[] FormasAceitas = { "PIX", "Dinheiro", "Débito", "Crédito", "Fiado", "Outros" };

    public static string? ValidarForma(string? forma) =>
        forma is not null && FormasAceitas.Contains(forma) ? null : "Escolha a forma de pagamento: PIX, Dinheiro, Débito, Crédito ou Fiado.";

    // O cliente tem que ser desta loja (o filtro por empresa já está ligado no contexto) e não pode ter sido excluído.
    // Sem isso, uma venda podia ficar presa a um cliente de outra loja, ou dar erro 500 com um número que não existe.
    public static async Task<string?> ValidarClienteAsync(AppDbContext context, int? clienteId)
    {
        if (clienteId is null)
            return null;
        var ativo = await context.Clientes.AsNoTracking().Where(c => c.Id == clienteId).Select(c => (bool?)c.Ativo).FirstOrDefaultAsync();
        return ativo switch
        {
            null => "Cliente não encontrado. Escolha o cliente de novo.",
            false => "Esse cliente foi excluído. Escolha outro cliente.",
            _ => null,
        };
    }

    // Dinheiro a menos que o total: o resto vira fiado e precisa aparecer em Cobranças, como o fiado normal.
    // Sem data informada, vence em 7 dias (o mesmo prazo do resto que fica na agenda do salão).
    public static DateTime VencimentoDoResto(DateTime? informado) =>
        informado is { } d
            ? DateTime.SpecifyKind(d, DateTimeKind.Utc)
            : DateTime.SpecifyKind(DateTime.UtcNow.AddHours(-3).Date.AddDays(7), DateTimeKind.Utc);

    // Trava a linha da venda na transação: dois cliques em "Cancelar" ao mesmo tempo não devolvem o estoque duas vezes.
    public static async Task<bool?> TravarECanceladaAsync(AppDbContext context, int vendaId)
    {
        var linhas = await context.Database
            .SqlQuery<bool>($"SELECT \"Cancelada\" AS \"Value\" FROM \"Vendas\" WHERE \"Id\" = {vendaId} FOR UPDATE")
            .ToListAsync();
        return linhas.Count > 0 ? linhas[0] : null;
    }

    // Trava a comanda: dois cliques em "Fechar" ao mesmo tempo viram uma venda só.
    public static async Task<StatusComanda?> TravarStatusDaComandaAsync(AppDbContext context, int comandaId)
    {
        var linhas = await context.Database
            .SqlQuery<int>($"SELECT \"Status\" AS \"Value\" FROM \"Comandas\" WHERE \"Id\" = {comandaId} FOR UPDATE")
            .ToListAsync();
        return linhas.Count > 0 ? (StatusComanda)linhas[0] : null;
    }
}
