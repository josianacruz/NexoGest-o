using System.Net;
using Microsoft.Extensions.Primitives;

namespace NexoGestao.Api.Shared;

// Descobre o IP de verdade de quem está usando o sistema.
//
// No Render o pedido passa por mais de um proxy antes de chegar ao servidor (a borda da Cloudflare e a rede interna do
// Render). Cada um acrescenta um endereço no fim do cabeçalho X-Forwarded-For. Confiar só no último endereço gravava o
// endereço interno do Render (10.x) para todo mundo: o Monitor > Acessos ficava sem cidade, a checagem de "outra
// cidade" não funcionava e os limites por IP valiam para todas as clientes juntas.
//
// A regra: só olha o cabeçalho quando o pedido chegou por um proxy (conexão de rede interna). Aí lê a lista da direita
// para a esquerda e pula os endereços internos e os da Cloudflare; o primeiro que sobra é o da pessoa. O que alguém
// inventar no começo da lista fica à esquerda do endereço verdadeiro e é ignorado.
public static class IpDoVisitante
{
    // Faixas publicadas pela Cloudflare (https://www.cloudflare.com/ips/).
    private static readonly IPNetwork[] Cloudflare = new[]
    {
        "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18",
        "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
        "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
        "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
    }.Select(IPNetwork.Parse).ToArray();

    public static bool EhDaCloudflare(IPAddress ip) => Cloudflare.Any(r => r.Contains(ip));

    private static IPAddress Normalizar(IPAddress ip) => ip.IsIPv4MappedToIPv6 ? ip.MapToIPv4() : ip;

    private static bool EhProxy(IPAddress ip) => !LocalDoAcesso.EhIpPublico(ip.ToString()) || EhDaCloudflare(ip);

    // Devolve o IP da pessoa, ou null quando não dá para saber melhor do que a própria conexão.
    public static IPAddress? Descobrir(IPAddress? conexao, StringValues encaminhado)
    {
        if (conexao is null || StringValues.IsNullOrEmpty(encaminhado))
            return null;
        conexao = Normalizar(conexao);
        // Conexão direta de um endereço público (sem proxy no meio): o cabeçalho pode ter sido inventado.
        if (!EhProxy(conexao))
            return null;

        var lista = string.Join(",", encaminhado.ToArray()).Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        for (var i = lista.Length - 1; i >= 0; i--)
        {
            if (!TentarLer(lista[i], out var ip))
                return null;
            if (!EhProxy(ip))
                return ip;
        }
        return null;
    }

    private static bool TentarLer(string texto, out IPAddress ip)
    {
        ip = IPAddress.None;
        if (IPEndPoint.TryParse(texto, out var ponto))
        {
            ip = Normalizar(ponto.Address);
            return true;
        }
        if (IPAddress.TryParse(texto.Trim('[', ']'), out var so))
        {
            ip = Normalizar(so);
            return true;
        }
        return false;
    }

    public static void Usar(IApplicationBuilder app) => app.Use(async (contexto, proximo) =>
    {
        var ip = Descobrir(contexto.Connection.RemoteIpAddress, contexto.Request.Headers["X-Forwarded-For"]);
        if (ip is not null)
            contexto.Connection.RemoteIpAddress = ip;
        await proximo();
    });
}
