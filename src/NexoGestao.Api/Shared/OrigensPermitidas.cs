namespace NexoGestao.Api.Shared;

// Endereços do site que podem conversar com a API (CORS). Os dois endereços de produção ficam fixos aqui, então o
// site funciona mesmo que a variável Cors__AllowedOrigins do Render esteja faltando, errada ou sem reiniciar.
// A variável continua valendo para endereços extras. Aceita vírgula, ponto e vírgula ou espaço entre os endereços,
// e ignora "/" no fim (o navegador manda o endereço sem a barra, e com ela nunca casava).
public static class OrigensPermitidas
{
    public static readonly string[] Producao =
    {
        "https://nexo-gest-o-wheat.vercel.app",
        "https://nexogestao-app.vercel.app",
    };

    public static string[] Montar(string? variavel)
    {
        var extras = string.IsNullOrWhiteSpace(variavel)
            ? new[] { "http://localhost:3000" }
            : variavel.Split(new[] { ',', ';', ' ', '\n', '\r', '\t' }, StringSplitOptions.RemoveEmptyEntries);

        return Producao.Concat(extras)
            .Select(o => o.Trim().TrimEnd('/'))
            .Where(o => o.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();
    }
}
