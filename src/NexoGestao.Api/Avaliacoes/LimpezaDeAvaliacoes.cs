using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Avaliacoes;

// Faxina da avaliação por foto, uma vez por dia:
//  - orçamento que passou da validade vira Expirada;
//  - fotos com mais de 30 dias (contando da resposta da dona, ou do envio se ela nunca respondeu) são apagadas.
// O pedido em si fica (para o histórico), só as fotos somem. Foto de pessoa é dado pessoal (LGPD) e ocupa espaço no banco.
public static class LimpezaDeAvaliacoes
{
    public static async Task<(int Expiradas, int FotosApagadas)> ExecutarAsync(AppDbContext context, DateTime agora)
    {
        var vencidas = await context.AvaliacoesServico.IgnoreQueryFilters()
            .Where(a => a.Status == StatusAvaliacao.Orcada && a.ValidaAte != null && a.ValidaAte < agora)
            .ToListAsync();
        foreach (var a in vencidas)
            a.Status = StatusAvaliacao.Expirada;

        var limite = agora.AddDays(-AvaliacaoServico.DiasGuardandoFotos);
        var fotosVelhas = await context.FotosAvaliacao.IgnoreQueryFilters()
            .Where(f => (f.Avaliacao.DataResposta ?? f.Avaliacao.DataCriacao) < limite)
            .ToListAsync();
        context.FotosAvaliacao.RemoveRange(fotosVelhas);

        await context.SaveChangesAsync();
        return (vencidas.Count, fotosVelhas.Count);
    }
}

public class LimpezaDeAvaliacoesService : BackgroundService
{
    private readonly IServiceScopeFactory _escopos;
    private readonly ILogger<LimpezaDeAvaliacoesService> _log;

    public LimpezaDeAvaliacoesService(IServiceScopeFactory escopos, ILogger<LimpezaDeAvaliacoesService> log)
    {
        _escopos = escopos;
        _log = log;
    }

    protected override async Task ExecuteAsync(CancellationToken parar)
    {
        try
        {
            await Task.Delay(TimeSpan.FromMinutes(5), parar); // deixa o servidor terminar de subir
            using var relogio = new PeriodicTimer(TimeSpan.FromHours(24));
            do
            {
                try
                {
                    using var escopo = _escopos.CreateScope();
                    var (expiradas, fotos) = await LimpezaDeAvaliacoes.ExecutarAsync(escopo.ServiceProvider.GetRequiredService<AppDbContext>(), DateTime.UtcNow);
                    if (expiradas + fotos > 0)
                        _log.LogInformation("Limpeza de avaliações: {Expiradas} orçamento(s) expirado(s), {Fotos} foto(s) apagada(s).", expiradas, fotos);
                }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    _log.LogWarning(e, "Falha na limpeza de avaliações; tenta de novo amanhã.");
                }
            } while (await relogio.WaitForNextTickAsync(parar));
        }
        catch (OperationCanceledException)
        {
            /* servidor desligando */
        }
    }
}
