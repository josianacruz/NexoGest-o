namespace NexoGestao.Api.Shared;

// Mantém a API acordada no Render grátis SÓ DE DIA, das 8h às 18h de Brasília: o plano grátis desliga o
// servidor depois de ~15 minutos sem visita, mas dá só 750 horas por mês para a conta inteira. Acordada 24 h,
// a API sozinha gastaria umas 744 horas num mês de 31 dias e não sobraria nada para a Evolution (WhatsApp)
// quando ela entrar no mesmo Render. De dia, a cada 5 minutos a própria API visita o seu endereço público
// (/health). O pedido sai pela internet e volta pela porta da frente do Render, então conta como visita de
// verdade. /health não toca o banco: o Neon continua dormindo quando ninguém usa. De noite ela não se visita,
// dorme, e quem abrir de noite espera ela acordar. Só liga no Render (variável RENDER_EXTERNAL_URL, que o
// próprio Render cria); nos testes e no computador não faz nada. O robô .github/workflows/manter-acordado.yml
// é a reserva no mesmo horário: se o servidor cair de dia, ele acorda de novo.
public static class ManterAcordado
{
    public static readonly TimeSpan Intervalo = TimeSpan.FromMinutes(5);

    private static readonly TimeZoneInfo Brasilia =
        TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo");

    // Acordada só das 8h às 18h de Brasília; fora disso, deixa o Render dormir e economiza as horas grátis.
    public static bool DentroDoHorario(DateTimeOffset agora)
    {
        var hora = TimeZoneInfo.ConvertTime(agora, Brasilia).Hour;
        return hora >= 8 && hora < 18;
    }

    public static Uri? EnderecoDaVisita(string? enderecoPublico)
    {
        if (string.IsNullOrWhiteSpace(enderecoPublico))
            return null;
        if (!Uri.TryCreate(enderecoPublico.Trim().TrimEnd('/') + "/health", UriKind.Absolute, out var uri))
            return null;
        return uri.Scheme == Uri.UriSchemeHttps ? uri : null;
    }
}

public class ManterAcordadoService : BackgroundService
{
    private readonly HttpClient _http;
    private readonly Uri? _endereco;
    private readonly ILogger<ManterAcordadoService> _log;

    public ManterAcordadoService(HttpClient http, IConfiguration configuracao, ILogger<ManterAcordadoService> log)
    {
        _http = http;
        _endereco = ManterAcordado.EnderecoDaVisita(configuracao["RENDER_EXTERNAL_URL"]);
        _log = log;
    }

    protected override async Task ExecuteAsync(CancellationToken parar)
    {
        if (_endereco is null)
            return;
        try
        {
            await Task.Delay(TimeSpan.FromMinutes(1), parar);
            using var relogio = new PeriodicTimer(ManterAcordado.Intervalo);
            do
            {
                if (!ManterAcordado.DentroDoHorario(DateTimeOffset.UtcNow))
                    continue;
                try
                {
                    using var resposta = await _http.GetAsync(_endereco, parar);
                    if (!resposta.IsSuccessStatusCode)
                        _log.LogWarning("Manter acordado: /health respondeu {Status}.", (int)resposta.StatusCode);
                }
                catch (Exception e) when (e is not OperationCanceledException || !parar.IsCancellationRequested)
                {
                    _log.LogWarning("Manter acordado: não consegui visitar /health ({Erro}).", e.GetType().Name);
                }
            } while (await relogio.WaitForNextTickAsync(parar));
        }
        catch (OperationCanceledException) { }
    }
}
