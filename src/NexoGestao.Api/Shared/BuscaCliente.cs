using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Shared;

// Acha a cliente pelo celular (mesmos dígitos, qualquer formatação) sem trazer TODAS as clientes da empresa.
// Antes cada agendamento pelo link lia as 500 clientes do salão e conferia uma por uma: no servidor grátis
// (0,1 CPU) isso deixava o "Confirmar horário" com 3 a 10 segundos de espera (teste de carga).
// Agora o banco já filtra pelos 4 últimos dígitos e só os poucos parecidos são conferidos aqui.
public static class BuscaCliente
{
    public static async Task<int?> IdPorCelularAsync(AppDbContext context, string telefoneNormalizado)
    {
        var finais = telefoneNormalizado[^4..];
        var candidatos = await context.Clientes.AsNoTracking()
            .Where(c => c.Telefone != null && c.Telefone.Contains(finais))
            .Select(c => new { c.Id, c.Telefone })
            .ToListAsync();
        return candidatos.FirstOrDefault(c => TelefoneUtil.Normalizar(c.Telefone) == telefoneNormalizado)?.Id;
    }

    public static async Task<Cliente?> PorCelularAsync(AppDbContext context, string telefoneNormalizado)
    {
        var id = await IdPorCelularAsync(context, telefoneNormalizado);
        if (id is null) return null;
        var cliente = await context.Clientes.FirstAsync(c => c.Id == id);
        // Cliente que a loja tinha excluído e voltou pelo link: reaparece na lista (o chamador salva junto).
        cliente.Ativo = true;
        return cliente;
    }
}
