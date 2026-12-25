using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Deposito;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Vendas;

// Limite de fiado do cliente: o que ele já deve mais o que fica desta venda não passa do limite,
// a não ser que a dona ou a gerente confirme. Cliente sem limite (nulo): passa como sempre.
public static class LimiteDeFiado
{
    // Devolve null quando pode vender; senão, a resposta 409 (com acimaDoLimite e podeAutorizar para a tela perguntar).
    public static async Task<object?> ConferirAsync(AppDbContext context, int clienteId, decimal ficaDevendo, PapelUsuario papel, bool autorizado)
    {
        var limite = await context.Clientes.Where(c => c.Id == clienteId).Select(c => c.LimiteFiado).FirstOrDefaultAsync();
        if (limite is not > 0)
            return null;
        var jaDeve = await context.ContasReceber
            .Where(cr => cr.ClienteId == clienteId && cr.Status == StatusContaReceber.Pendente)
            .SumAsync(cr => (decimal?)cr.ValorPendente) ?? 0;
        var podeLiberar = DepositoController.PodeAutorizar(papel);
        if (jaDeve + ficaDevendo <= limite.Value || (podeLiberar && autorizado))
            return null;
        var texto = $"Passa do limite de fiado: o limite é R$ {Campos.Reais(limite.Value)}, já deve R$ {Campos.Reais(jaDeve)} e ficaria devendo R$ {Campos.Reais(jaDeve + ficaDevendo)}.";
        return new
        {
            mensagem = podeLiberar ? texto + " Para vender mesmo assim, confirme." : texto + " Só a dona ou a gerente pode liberar.",
            acimaDoLimite = true,
            podeAutorizar = podeLiberar,
            limite = limite.Value,
            jaDeve,
        };
    }
}
