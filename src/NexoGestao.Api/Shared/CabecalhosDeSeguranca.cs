namespace NexoGestao.Api.Shared;

// Proteções do navegador em toda resposta da API (auditoria de segurança, achado B2).
//  - nosniff: o navegador não "adivinha" o tipo (uma foto nunca vira página com script);
//  - a API não abre dentro de moldura de outro site e não carrega nada (ela só responde JSON e fotos);
//  - o endereço da API não vai como "origem" para outros sites;
//  - resposta de quem está logado (dados de clientes, vendas, CPF) não fica guardada no cache do aparelho nem de
//    servidores no caminho. Respostas públicas e fotos continuam com o cache que cada rota escolher.
public static class CabecalhosDeSeguranca
{
    public const string PoliticaDaApi = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

    public static void Aplicar(HttpContext contexto)
    {
        var h = contexto.Response.Headers;
        h["X-Content-Type-Options"] = "nosniff";
        h["X-Frame-Options"] = "DENY";
        h["Referrer-Policy"] = "no-referrer";
        h["Content-Security-Policy"] = PoliticaDaApi;
        h["Cross-Origin-Opener-Policy"] = "same-origin";

        var logado = contexto.Request.Headers.Authorization.Count > 0 || contexto.Request.Headers.ContainsKey("X-Worker-Token");
        if (logado)
        {
            contexto.Response.OnStarting(() =>
            {
                if (!contexto.Response.Headers.ContainsKey("Cache-Control"))
                {
                    contexto.Response.Headers.CacheControl = "no-store";
                    contexto.Response.Headers.Pragma = "no-cache";
                }
                return Task.CompletedTask;
            });
        }
    }
}
