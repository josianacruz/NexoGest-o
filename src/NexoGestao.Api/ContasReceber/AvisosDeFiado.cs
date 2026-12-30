using System.Globalization;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.ContasReceber;

// Aviso de fiado no sininho de cada loja: o fiado que vence hoje e o que já venceu e não foi pago.
//  - Uma checagem por dia, de manhã (AvisosDeFiadoService), numa consulta só para todas as lojas.
//  - No máximo um aviso por conta por dia. O aviso novo da mesma conta substitui o de ontem (o antigo fica como lido),
//    então o sininho mostra só um aviso por cliente, não uma pilha.
//  - Enquanto não for pago, avisa de novo no dia seguinte. Prorrogar muda o vencimento e o aviso volta na nova data.
//  - Pagou: os avisos daquela conta ficam como lidos (PagamentoUtil).
// O sistema nunca manda nada para a cliente sozinho: o botão Enviar cobrança só abre o WhatsApp da dona com o texto pronto.
// Só para lojas com o módulo Cobrancas ligado (trava por ramo) e com acesso liberado (teste grátis).
public static class AvisosDeFiado
{
    // Dia de hoje no horário de Brasília (UTC-3), como a loja vê. O vencimento é gravado como a data à meia-noite.
    public static DateTime HojeNaLoja(DateTime agoraUtc) => DateTime.SpecifyKind(agoraUtc.AddHours(-3).Date, DateTimeKind.Utc);

    // Precisa avisar hoje? Sim, se nunca avisou ou se o último aviso foi num dia anterior.
    public static bool PrecisaAvisar(DateTime? avisoEm, DateTime hojeNaLoja) =>
        avisoEm is null || HojeNaLoja(avisoEm.Value) < hojeNaLoja;

    public static (string Titulo, string Texto) Textos(string cliente, decimal valor, DateTime vencimento, DateTime hojeNaLoja)
    {
        var dias = (int)(hojeNaLoja - vencimento.Date).TotalDays;
        var reais = Reais(valor);
        if (dias <= 0)
            return ($"Fiado de {cliente} vence hoje",
                $"{reais} para receber hoje ({Dia(vencimento)}). Você pode mandar a cobrança pelo WhatsApp ou prorrogar se combinaram outro dia.");
        var ha = dias == 1 ? "ontem" : $"há {dias} dias";
        return ($"Fiado de {cliente} venceu",
            $"{reais} venceu em {Dia(vencimento)} ({ha}) e ainda não foi pago. Você pode mandar a cobrança pelo WhatsApp ou prorrogar.");
    }

    // A checagem do dia. Retorna quantos avisos novos foram criados.
    public static async Task<int> AvisarAsync(AppDbContext context, DateTime agoraUtc, CancellationToken ct = default)
    {
        var hoje = HojeNaLoja(agoraUtc);
        var amanha = hoje.AddDays(1);

        // Uma consulta só: as contas abertas que vencem até hoje, de todas as lojas.
        var contas = await context.ContasReceber.IgnoreQueryFilters()
            .Where(c => c.Status == StatusContaReceber.Pendente && c.ValorPendente > 0 && c.DataVencimento < amanha)
            .ToListAsync(ct);
        contas = contas.Where(c => PrecisaAvisar(c.AvisoVencimentoEm, hoje)).ToList();
        if (contas.Count == 0) return 0;

        var empresaIds = contas.Select(c => c.EmpresaId).Distinct().ToList();
        var liberadas = (await context.Empresas.IgnoreQueryFilters()
                .Where(e => empresaIds.Contains(e.Id))
                .Select(e => new { e.Id, e.TesteAte, e.Bloqueada })
                .ToListAsync(ct))
            .Where(e => !TesteGratis.Bloqueia(TesteGratis.Situacao(e.TesteAte, e.Bloqueada, agoraUtc)))
            .Select(e => e.Id)
            .ToList();
        var comCobrancas = await AvisosDeEstoque.EmpresasComModuloAsync(context, liberadas, Modulo.Cobrancas, ct);
        contas = contas.Where(c => comCobrancas.Contains(c.EmpresaId)).ToList();
        if (contas.Count == 0) return 0;

        var clienteIds = contas.Select(c => c.ClienteId).Distinct().ToList();
        var nomes = await context.Clientes.IgnoreQueryFilters()
            .Where(c => clienteIds.Contains(c.Id))
            .ToDictionaryAsync(c => c.Id, c => c.Nome, ct);

        // O aviso de ontem da mesma conta sai da lista de não lidos: fica só o de hoje.
        var contaIds = contas.Select(c => c.Id).ToList();
        var antigos = await context.Notificacoes.IgnoreQueryFilters()
            .Where(n => n.Tipo == TiposNotificacao.Fiado && !n.Lida && n.ContaReceberId != null && contaIds.Contains(n.ContaReceberId.Value))
            .ToListAsync(ct);
        foreach (var n in antigos) n.Lida = true;

        foreach (var c in contas)
        {
            var nome = nomes.GetValueOrDefault(c.ClienteId) ?? "cliente";
            var (titulo, texto) = Textos(nome, c.ValorPendente, c.DataVencimento, hoje);
            context.Notificacoes.Add(new Notificacao
            {
                EmpresaId = c.EmpresaId,
                Tipo = TiposNotificacao.Fiado,
                ContaReceberId = c.Id,
                Titulo = titulo,
                ClienteNome = nome,
                Texto = texto,
                DataHoraAgendamento = c.DataVencimento,
            });
            c.AvisoVencimentoEm = agoraUtc;
        }
        await context.SaveChangesAsync(ct);
        return contas.Count;
    }

    // Tira do sininho os avisos ainda não lidos de uma conta (quando foi paga ou prorrogada).
    public static async Task MarcarAvisosComoLidosAsync(AppDbContext context, int empresaId, int contaId, CancellationToken ct = default)
    {
        var avisos = await context.Notificacoes.IgnoreQueryFilters()
            .Where(n => n.EmpresaId == empresaId && n.Tipo == TiposNotificacao.Fiado && n.ContaReceberId == contaId && !n.Lida)
            .ToListAsync(ct);
        foreach (var n in avisos) n.Lida = true;
    }

    private static string Reais(decimal valor) => "R$ " + valor.ToString("0.00", CultureInfo.InvariantCulture).Replace('.', ',');

    private static string Dia(DateTime data) => data.ToString("dd/MM", CultureInfo.InvariantCulture);
}

// Roda a checagem do fiado uma vez por dia, de manhã (horário de Brasília). Acorda de hora em hora só para ver o
// relógio, sem tocar no banco; o banco Neon só é consultado na checagem do dia (e de novo depois de um deploy,
// sem repetir aviso, porque cada conta guarda o dia do último aviso).
public class AvisosDeFiadoService : BackgroundService
{
    private readonly IServiceScopeFactory _escopos;
    private readonly ILogger<AvisosDeFiadoService> _log;
    private DateOnly? _ultimoDia;

    public AvisosDeFiadoService(IServiceScopeFactory escopos, ILogger<AvisosDeFiadoService> log)
    {
        _escopos = escopos;
        _log = log;
    }

    protected override async Task ExecuteAsync(CancellationToken parar)
    {
        try
        {
            await Task.Delay(TimeSpan.FromMinutes(4), parar);
            using var relogio = new PeriodicTimer(TimeSpan.FromHours(1));
            do
            {
                var agora = DateTime.UtcNow;
                if (!AvisosDeEstoqueService.HoraDeChecar(agora, _ultimoDia)) continue;
                _ultimoDia = DateOnly.FromDateTime(agora.AddHours(-3));
                try
                {
                    using var escopo = _escopos.CreateScope();
                    var n = await AvisosDeFiado.AvisarAsync(escopo.ServiceProvider.GetRequiredService<AppDbContext>(), agora, parar);
                    if (n > 0)
                        _log.LogInformation("Fiado: {Avisos} aviso(s) de vencimento no sininho.", n);
                }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    _log.LogWarning(e, "Falha na checagem do fiado; tenta de novo amanhã.");
                }
            } while (await relogio.WaitForNextTickAsync(parar));
        }
        catch (OperationCanceledException) { }
    }
}
