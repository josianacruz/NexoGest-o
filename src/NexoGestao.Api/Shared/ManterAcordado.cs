namespace NexoGestao.Api.Shared;

// Mantém a API acordada no Render grátis, que desliga o servidor depois de ~15 minutos sem visita.
// A cada 10 minutos a própria API visita o seu endereço público (/health). O pedido sai pela internet e volta pela
// porta da frente do Render, então conta como visita de verdade. /health não toca o banco: o Neon continua
// dormindo quando ninguém usa. Só liga no Render (variável RENDER_EXTERNAL_URL, que o próprio Render cria);
// nos testes e no computador não faz nada. O robô .github/workflows/manter-acordado.yml é a reserva: se o servidor
// cair por algum motivo, ele acorda de novo.
public static class ManterAcordado
{
    public static readonly TimeSpan Intervalo = TimeSpan.FromMinutes(10);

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
