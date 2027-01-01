using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Fiscal.Reforma;

// Baixa a tabela oficial do NCM do Portal Único Siscomex (atualizada pelo governo toda noite) e troca a que está
// no banco. Roda sozinho uma vez por semana (e logo que a tabela estiver vazia) e pelo botão da administradora.
// Se o arquivo vier estranho (poucos códigos), não apaga a tabela boa que já estava guardada.
public class AtualizadorNcm
{
    public const string Endereco = "https://portalunico.siscomex.gov.br/classif/api/publico/nomenclatura/download/json?perfil=PUBLICO";
    public const int MinimoDeCodigos = 5000; // a tabela tem uns 10 mil códigos de 8 números

    private readonly HttpClient _http;
    private readonly IServiceScopeFactory _escopos;
    private readonly CatalogoNcm _catalogo;
    private readonly ILogger<AtualizadorNcm> _log;

    public AtualizadorNcm(HttpClient http, IServiceScopeFactory escopos, CatalogoNcm catalogo, ILogger<AtualizadorNcm> log)
    {
        _http = http;
        _escopos = escopos;
        _catalogo = catalogo;
        _log = log;
    }

    public async Task<(bool Ok, string Mensagem)> AtualizarAsync(CancellationToken ct)
    {
        try
        {
            using var resposta = await _http.GetAsync(Endereco, HttpCompletionOption.ResponseHeadersRead, ct);
            if (!resposta.IsSuccessStatusCode)
                return await Registrar($"O site do governo respondeu {(int)resposta.StatusCode}.", ct);
            await using var corpo = await resposta.Content.ReadAsStreamAsync(ct);
            using var doc = await JsonDocument.ParseAsync(corpo, cancellationToken: ct);
            return await GravarAsync(LeitorNcm.Ler(doc), ct);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException)
        {
            _log.LogWarning(e, "Não consegui baixar a tabela do NCM");
            return await Registrar("Não consegui baixar a tabela do NCM do site do governo.", ct);
        }
    }

    public async Task<(bool Ok, string Mensagem)> GravarAsync(ArquivoNcm arquivo, CancellationToken ct, int minimo = MinimoDeCodigos)
    {
        if (arquivo.Itens.Count < minimo)
            return await Registrar($"O arquivo veio com só {arquivo.Itens.Count} códigos; mantive a tabela que já estava.", ct);

        using var escopo = _escopos.CreateScope();
        var db = escopo.ServiceProvider.GetRequiredService<AppDbContext>();
        var relacional = db.Database.IsRelational();
        await using var transacao = relacional ? await db.Database.BeginTransactionAsync(ct) : null;
        if (relacional)
            await db.NcmsOficiais.ExecuteDeleteAsync(ct);
        else
            db.NcmsOficiais.RemoveRange(await db.NcmsOficiais.ToListAsync(ct));
        db.NcmsOficiais.AddRange(arquivo.Itens);
        var versao = await db.TabelasNcmVersao.FirstOrDefaultAsync(ct);
        if (versao is null)
        {
            versao = new TabelaNcmVersao();
            db.TabelasNcmVersao.Add(versao);
        }
        versao.Vigencia = Cortar(arquivo.Vigencia, 60);
        versao.Ato = Cortar(arquivo.Ato, 120);
        versao.Quantidade = arquivo.Itens.Count;
        versao.ImportadoEm = DateTime.UtcNow;
        versao.UltimaTentativa = DateTime.UtcNow;
        versao.UltimoErro = null;
        await db.SaveChangesAsync(ct);
        if (transacao is not null)
            await transacao.CommitAsync(ct);
        _catalogo.Esquecer();
        return (true, $"Tabela do NCM atualizada: {arquivo.Itens.Count} códigos ({arquivo.Vigencia}).");
    }

    private async Task<(bool, string)> Registrar(string erro, CancellationToken ct)
    {
        try
        {
            using var escopo = _escopos.CreateScope();
            var db = escopo.ServiceProvider.GetRequiredService<AppDbContext>();
            var versao = await db.TabelasNcmVersao.FirstOrDefaultAsync(ct);
            if (versao is null)
            {
                versao = new TabelaNcmVersao();
                db.TabelasNcmVersao.Add(versao);
            }
            versao.UltimaTentativa = DateTime.UtcNow;
            versao.UltimoErro = Cortar(erro, 300);
            await db.SaveChangesAsync(ct);
        }
        catch (Exception e) when (e is DbUpdateException or InvalidOperationException)
        {
            _log.LogWarning(e, "Não consegui registrar a tentativa da tabela do NCM");
        }
        return (false, erro);
    }

    private static string? Cortar(string? t, int max) => t is null ? null : t.Length > max ? t[..max] : t;
}

// Confere uma vez por dia se a tabela tem mais de 7 dias (ou está vazia) e atualiza. Espera uns minutos depois de
// ligar o servidor, para não pesar na hora em que ele acorda.
public class AtualizadorNcmService : BackgroundService
{
    private readonly AtualizadorNcm _atualizador;
    private readonly IServiceScopeFactory _escopos;
    private readonly ILogger<AtualizadorNcmService> _log;

    public AtualizadorNcmService(AtualizadorNcm atualizador, IServiceScopeFactory escopos, ILogger<AtualizadorNcmService> log)
    {
        _atualizador = atualizador;
        _escopos = escopos;
        _log = log;
    }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        try
        {
            await Task.Delay(TimeSpan.FromMinutes(3), ct);
            while (!ct.IsCancellationRequested)
            {
                try
                {
                    DateTime? ultima;
                    using (var escopo = _escopos.CreateScope())
                    {
                        var db = escopo.ServiceProvider.GetRequiredService<AppDbContext>();
                        var versao = await db.TabelasNcmVersao.AsNoTracking().FirstOrDefaultAsync(ct);
                        ultima = versao?.Quantidade > 0 ? versao.ImportadoEm : null;
                    }
                    if (ultima is null || ultima < DateTime.UtcNow.AddDays(-7))
                    {
                        var (ok, msg) = await _atualizador.AtualizarAsync(ct);
                        _log.LogInformation("Tabela do NCM: {Mensagem}", msg);
                    }
                }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    _log.LogWarning(e, "Falha ao conferir a tabela do NCM");
                }
                await Task.Delay(TimeSpan.FromHours(24), ct);
            }
        }
        catch (OperationCanceledException)
        {
            // servidor desligando
        }
    }
}
