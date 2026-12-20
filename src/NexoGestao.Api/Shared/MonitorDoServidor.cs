using System.Diagnostics;
using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.AspNetCore.Routing;

namespace NexoGestao.Api.Shared;

// Monitor da administradora máster: guarda NA MEMÓRIA do servidor o tempo de resposta dos últimos pedidos e os últimos
// erros (500). Nada vai para o banco e nada de dado pessoal é guardado: do pedido fica só o método, o MODELO da rota
// (ex.: "api/publico/avaliacao/{token}", nunca o endereço real com o token) e o tipo do erro. Quando o Render dorme ou
// reinicia, a lista começa vazia de novo: "desde que o servidor ligou".
public class MonitorDoServidor
{
    public const int MaxErros = 30;
    public const int MaxTempos = 300;

    public record ErroRegistrado(DateTime Quando, string Metodo, string Rota, int Status, string Tipo);

    private readonly object _trava = new();
    private readonly LinkedList<ErroRegistrado> _erros = new();
    private readonly Queue<long> _tempos = new();
    private long _totalPedidos;
    private long _totalErros;

    public DateTime LigadoDesde { get; } = DateTime.UtcNow;

    public void Registrar(string metodo, string rota, int status, long ms, string? tipoDoErro = null)
    {
        lock (_trava)
        {
            _totalPedidos++;
            _tempos.Enqueue(ms);
            while (_tempos.Count > MaxTempos)
                _tempos.Dequeue();

            if (status >= 500 || tipoDoErro is not null)
            {
                _totalErros++;
                _erros.AddFirst(new ErroRegistrado(DateTime.UtcNow, metodo, rota, status, tipoDoErro ?? "Resposta " + status));
                while (_erros.Count > MaxErros)
                    _erros.RemoveLast();
            }
        }
    }

    public object Resumo()
    {
        lock (_trava)
        {
            var ordenados = _tempos.OrderBy(t => t).ToArray();
            long? p95 = ordenados.Length == 0 ? null : ordenados[Math.Min(ordenados.Length - 1, (int)Math.Ceiling(ordenados.Length * 0.95) - 1)];
            var limite24h = DateTime.UtcNow.AddHours(-24);
            return new
            {
                LigadoDesde,
                TotalPedidos = _totalPedidos,
                TotalErros = _totalErros,
                ErrosUltimas24h = _erros.Count(e => e.Quando >= limite24h),
                TempoMedioMs = ordenados.Length == 0 ? (long?)null : (long)ordenados.Average(),
                TempoP95Ms = p95,
                PedidosMedidos = ordenados.Length,
                Erros = _erros.ToList(),
            };
        }
    }

    // Só o modelo da rota (com {id}, {token}...), nunca o caminho real: links públicos levam token secreto no endereço.
    public static string RotaSegura(Endpoint? endpoint) =>
        endpoint is RouteEndpoint r && !string.IsNullOrWhiteSpace(r.RoutePattern.RawText) ? r.RoutePattern.RawText! : "(rota desconhecida)";

    // Mede cada pedido. Fica por fora de tudo, então também vê o 503 do banco e os erros que escapam.
    public static void Usar(WebApplication app)
    {
        var monitor = app.Services.GetRequiredService<MonitorDoServidor>();
        app.Use(async (contexto, proximo) =>
        {
            var caminho = contexto.Request.Path.Value ?? "";
            if (caminho.StartsWith("/health", StringComparison.OrdinalIgnoreCase))
            {
                await proximo();
                return;
            }

            var relogio = Stopwatch.StartNew();
            try
            {
                await proximo();
                monitor.Registrar(contexto.Request.Method, RotaSegura(contexto.GetEndpoint()), contexto.Response.StatusCode, relogio.ElapsedMilliseconds);
            }
            catch (Exception ex)
            {
                monitor.Registrar(contexto.Request.Method, RotaSegura(contexto.GetEndpoint()), 500, relogio.ElapsedMilliseconds, ex.GetType().Name);
                throw;
            }
        });
    }
}

// Quanto do plano grátis do Neon já foi usado no mês. Só funciona se existirem as variáveis Neon__ApiKey (uma chave
// de API do Neon, de preferência só deste projeto) e Neon__ProjetoId. Sem elas, o monitor mostra "não configurado".
// A resposta fica guardada 5 minutos para não chamar o Neon a cada atualização da tela.
public class ConsumoNeon
{
    public record Consumo(double CuHorasUsadas, double CuHorasLimite, double HorasAcordado, long TransferenciaBytes, long TransferenciaLimiteBytes, long? ArmazenamentoLimiteBytes, DateTime? FimDoPeriodo, string Plano);

    private static Consumo? _guardado;
    private static DateTime _guardadoEm;
    private static readonly SemaphoreSlim _trava = new(1, 1);

    private readonly HttpClient _http;
    private readonly IConfiguration _configuracao;

    public ConsumoNeon(HttpClient http, IConfiguration configuracao)
    {
        _http = http;
        _configuracao = configuracao;
    }

    public bool Configurado => !string.IsNullOrWhiteSpace(_configuracao["Neon:ApiKey"]) && !string.IsNullOrWhiteSpace(_configuracao["Neon:ProjetoId"]);

    public static double CuHorasLimite(IConfiguration? c) => double.TryParse(c?["Limites:NeonCuHoras"], System.Globalization.CultureInfo.InvariantCulture, out var v) && v > 0 ? v : 100;
    public static long TransferenciaLimiteBytes(IConfiguration? c) => long.TryParse(c?["Limites:NeonTransferenciaBytes"], out var v) && v > 0 ? v : 5L * 1024 * 1024 * 1024;

    public async Task<Consumo?> ObterAsync(CancellationToken ct = default)
    {
        if (!Configurado)
            return null;
        if (_guardado is not null && DateTime.UtcNow - _guardadoEm < TimeSpan.FromMinutes(5))
            return _guardado;

        await _trava.WaitAsync(ct);
        try
        {
            if (_guardado is not null && DateTime.UtcNow - _guardadoEm < TimeSpan.FromMinutes(5))
                return _guardado;

            var projeto = Uri.EscapeDataString(_configuracao["Neon:ProjetoId"]!.Trim());
            using var pedido = new HttpRequestMessage(HttpMethod.Get, $"https://console.neon.tech/api/v2/projects/{projeto}");
            pedido.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _configuracao["Neon:ApiKey"]!.Trim());
            pedido.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
            using var resposta = await _http.SendAsync(pedido, ct);
            if (!resposta.IsSuccessStatusCode)
                return null;

            using var json = await JsonDocument.ParseAsync(await resposta.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            _guardado = Ler(json.RootElement, _configuracao);
            _guardadoEm = DateTime.UtcNow;
            return _guardado;
        }
        catch
        {
            return null;
        }
        finally
        {
            _trava.Release();
        }
    }

    // Lê a resposta de GET /projects/{id} do Neon. compute_time_seconds conta "CU-segundos" (tamanho do computador x tempo).
    public static Consumo? Ler(JsonElement raiz, IConfiguration? configuracao)
    {
        var p = raiz.TryGetProperty("project", out var dentro) ? dentro : raiz;
        if (p.ValueKind != JsonValueKind.Object)
            return null;

        long Numero(string nome) => p.TryGetProperty(nome, out var v) && v.TryGetInt64(out var n) ? n : 0;
        DateTime? Data(string nome) => p.TryGetProperty(nome, out var v) && v.ValueKind == JsonValueKind.String && DateTime.TryParse(v.GetString(), null, System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal, out var d) ? d : null;
        var plano = p.TryGetProperty("owner", out var dono) && dono.TryGetProperty("subscription_type", out var s) ? s.GetString() ?? "" : "";
        long? armazenamento = p.TryGetProperty("branch_logical_size_limit_bytes", out var a) && a.TryGetInt64(out var bytes) && bytes > 0 ? bytes : null;

        return new Consumo(
            CuHorasUsadas: Math.Round(Numero("compute_time_seconds") / 3600.0, 1),
            CuHorasLimite: CuHorasLimite(configuracao),
            HorasAcordado: Math.Round(Numero("active_time_seconds") / 3600.0, 1),
            TransferenciaBytes: Numero("data_transfer_bytes"),
            TransferenciaLimiteBytes: TransferenciaLimiteBytes(configuracao),
            ArmazenamentoLimiteBytes: armazenamento,
            FimDoPeriodo: Data("consumption_period_end"),
            Plano: plano);
    }
}

// Quanto o servidor do Render já enviou de dados no mês (o plano grátis inclui 5 GB; sem cartão cadastrado, ao passar
// disso o Render desliga o serviço até o mês seguinte). Só funciona com Render__ApiKey e Render__ServicoId (srv-...).
// As horas do plano grátis (750 por mês) o Render não mostra pela API: com 1 servidor grátis elas não acabam, porque o
// mês tem no máximo 744 horas.
public class ConsumoRender
{
    public record Consumo(long BandaBytes, long BandaLimiteBytes);

    private static Consumo? _guardado;
    private static DateTime _guardadoEm;
    private static readonly SemaphoreSlim _trava = new(1, 1);

    private readonly HttpClient _http;
    private readonly IConfiguration _configuracao;

    public ConsumoRender(HttpClient http, IConfiguration configuracao)
    {
        _http = http;
        _configuracao = configuracao;
    }

    public bool Configurado => !string.IsNullOrWhiteSpace(_configuracao["Render:ApiKey"]) && !string.IsNullOrWhiteSpace(_configuracao["Render:ServicoId"]);

    public static long BandaLimiteBytes(IConfiguration? c) => long.TryParse(c?["Limites:RenderBandaBytes"], out var v) && v > 0 ? v : 5L * 1024 * 1024 * 1024;

    public async Task<Consumo?> ObterAsync(CancellationToken ct = default)
    {
        if (!Configurado)
            return null;
        if (_guardado is not null && DateTime.UtcNow - _guardadoEm < TimeSpan.FromMinutes(5))
            return _guardado;

        await _trava.WaitAsync(ct);
        try
        {
            if (_guardado is not null && DateTime.UtcNow - _guardadoEm < TimeSpan.FromMinutes(5))
                return _guardado;

            var agora = DateTime.UtcNow;
            var inicio = new DateTime(agora.Year, agora.Month, 1, 0, 0, 0, DateTimeKind.Utc);
            var servico = Uri.EscapeDataString(_configuracao["Render:ServicoId"]!.Trim());
            var url = $"https://api.render.com/v1/metrics/bandwidth?resource={servico}&startTime={Uri.EscapeDataString(inicio.ToString("yyyy-MM-ddTHH:mm:ssZ"))}&endTime={Uri.EscapeDataString(agora.ToString("yyyy-MM-ddTHH:mm:ssZ"))}";
            using var pedido = new HttpRequestMessage(HttpMethod.Get, url);
            pedido.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _configuracao["Render:ApiKey"]!.Trim());
            pedido.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
            using var resposta = await _http.SendAsync(pedido, ct);
            if (!resposta.IsSuccessStatusCode)
                return null;

            using var json = await JsonDocument.ParseAsync(await resposta.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            var bytes = SomarBytes(json.RootElement);
            if (bytes is null)
                return null;
            _guardado = new Consumo(bytes.Value, BandaLimiteBytes(_configuracao));
            _guardadoEm = DateTime.UtcNow;
            return _guardado;
        }
        catch
        {
            return null;
        }
        finally
        {
            _trava.Release();
        }
    }

    // A resposta do Render é uma lista de séries: [{ "labels": [...], "values": [{ "timestamp", "value" }], "unit": "MB" }].
    // Soma todos os pontos e converte pela unidade (MB quando não vier unidade).
    public static long? SomarBytes(JsonElement raiz)
    {
        if (raiz.ValueKind != JsonValueKind.Array)
            return null;
        double total = 0;
        foreach (var serie in raiz.EnumerateArray())
        {
            var unidade = serie.TryGetProperty("unit", out var u) && u.ValueKind == JsonValueKind.String ? u.GetString()!.Trim().ToLowerInvariant() : "mb";
            double fator = unidade switch
            {
                "b" or "byte" or "bytes" => 1,
                "kb" => 1024,
                "gb" => 1024d * 1024 * 1024,
                _ => 1024d * 1024,
            };
            if (!serie.TryGetProperty("values", out var valores) || valores.ValueKind != JsonValueKind.Array)
                continue;
            foreach (var ponto in valores.EnumerateArray())
                if (ponto.TryGetProperty("value", out var v) && v.TryGetDouble(out var n) && n > 0)
                    total += n * fator;
        }
        return (long)total;
    }
}
