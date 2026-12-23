using System.Collections.Concurrent;
using System.Net;
using System.Net.Sockets;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;

namespace NexoGestao.Api.Shared;

// De onde veio cada entrada (tela Administração > Novos clientes > Acessos): IP, aparelho e cidade/estado aproximados.
//
// IP: o Render passa o endereço real no cabeçalho X-Forwarded-For; o Program.cs já confia só no último valor dessa lista
// (o que o próprio Render escreveu), então RemoteIpAddress é o IP de quem entrou.
// Aparelho: um resumo curto do navegador ("iPhone · Safari"), nunca o texto inteiro do navegador.
// Cidade e estado: o IP é consultado no ipgeolocation.io (plano grátis, 1.000 consultas por dia, uso comercial permitido)
// só se existir a variável Geo__IpGeolocationChave. Sem ela, a cidade fica em branco e nada sai do servidor.
// A cidade é aproximada: em internet de celular, costuma aparecer a cidade da operadora, não a da pessoa.
// Guardado 180 dias (RegistroDeAcessos.DiasGuardados), dentro dos 6 meses que o Marco Civil da Internet pede.
public static class LocalDoAcesso
{
    public static string? IpDe(HttpContext? contexto)
    {
        var ip = contexto?.Connection.RemoteIpAddress;
        if (ip is null)
            return null;
        if (ip.IsIPv4MappedToIPv6)
            ip = ip.MapToIPv4();
        return ip.ToString();
    }

    public static string? AparelhoDe(HttpContext? contexto) => DescreverAparelho(contexto?.Request.Headers.UserAgent.ToString());

    public static string? DescreverAparelho(string? navegador)
    {
        if (string.IsNullOrWhiteSpace(navegador))
            return null;
        var n = navegador;
        string sistema =
            n.Contains("iPhone") ? "iPhone" :
            n.Contains("iPad") ? "iPad" :
            n.Contains("Android") ? "Android" :
            n.Contains("Windows") ? "Windows" :
            n.Contains("Mac OS X") || n.Contains("Macintosh") ? "Mac" :
            n.Contains("CrOS") ? "Chromebook" :
            n.Contains("Linux") ? "Linux" : "Outro";
        string programa =
            n.Contains("Edg/") || n.Contains("EdgA/") || n.Contains("EdgiOS/") ? "Edge" :
            n.Contains("SamsungBrowser") ? "Samsung Internet" :
            n.Contains("OPR/") || n.Contains("Opera") ? "Opera" :
            n.Contains("Firefox/") || n.Contains("FxiOS/") ? "Firefox" :
            n.Contains("CriOS/") || n.Contains("Chrome/") ? "Chrome" :
            n.Contains("Safari/") ? "Safari" :
            n.Contains("curl/") || n.Contains("python") || n.Contains("node") ? "Programa (não é navegador)" : "Outro";
        return $"{sistema} · {programa}";
    }

    public static bool EhIpPublico(string? texto)
    {
        if (!IPAddress.TryParse(texto, out var ip) || IPAddress.IsLoopback(ip))
            return false;
        if (ip.AddressFamily == AddressFamily.InterNetworkV6)
            return !(ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal || ip.IsIPv6UniqueLocal);
        var b = ip.GetAddressBytes();
        return !(b[0] == 10 || (b[0] == 172 && b[1] is >= 16 and <= 31) || (b[0] == 192 && b[1] == 168) || (b[0] == 100 && b[1] is >= 64 and <= 127) || b[0] == 0 || (b[0] == 169 && b[1] == 254));
    }

    // Depois de gravar a linha do acesso, busca a cidade em segundo plano (a entrada não espera por isso).
    public static void CompletarLocalEmSegundoPlano(HttpContext? contexto, long registroId, string? ip)
    {
        var escopos = contexto?.RequestServices?.GetService<IServiceScopeFactory>();
        if (escopos is null || registroId <= 0 || !EhIpPublico(ip))
            return;
        _ = Task.Run(async () =>
        {
            try
            {
                using var escopo = escopos.CreateScope();
                var geo = escopo.ServiceProvider.GetService<GeoLocalizacao>();
                if (geo is null || !geo.Configurado)
                    return;
                var local = await geo.BuscarAsync(ip!);
                if (local is null)
                    return;
                var db = escopo.ServiceProvider.GetRequiredService<AppDbContext>();
                var linha = await db.RegistrosAcesso.FirstOrDefaultAsync(r => r.Id == registroId);
                if (linha is null)
                    return;
                linha.Cidade = RegistroDeAcessos.Cortar(local.Value.Cidade, 80);
                linha.Estado = RegistroDeAcessos.Cortar(local.Value.Estado, 80);
                linha.Pais = RegistroDeAcessos.Cortar(local.Value.Pais, 60);
                await db.SaveChangesAsync();
            }
            catch
            {
                // Cidade é só informação: se a consulta falhar, a linha fica sem ela.
            }
        });
    }
}

// Consulta de cidade/estado pelo IP (ipgeolocation.io). Guarda a resposta de cada IP por 24 h na memória, para gastar
// poucas consultas do plano grátis.
public class GeoLocalizacao
{
    private readonly HttpClient _http;
    private readonly IConfiguration _configuracao;
    private static readonly ConcurrentDictionary<string, ((string? Cidade, string? Estado, string? Pais) Local, DateTime Ate)> Cache = new();

    public GeoLocalizacao(HttpClient http, IConfiguration configuracao)
    {
        _http = http;
        _configuracao = configuracao;
    }

    private string? Chave => _configuracao["Geo:IpGeolocationChave"]?.Trim() is { Length: > 0 } c ? c : null;
    public bool Configurado => Chave is not null;

    public async Task<(string? Cidade, string? Estado, string? Pais)?> BuscarAsync(string ip, CancellationToken ct = default)
    {
        if (Chave is null || !LocalDoAcesso.EhIpPublico(ip))
            return null;
        var agora = DateTime.UtcNow;
        if (Cache.TryGetValue(ip, out var guardado) && guardado.Ate > agora)
            return guardado.Local;
        if (Cache.Count > 5000)
            Cache.Clear();

        var endereco = $"https://api.ipgeolocation.io/v3/ipgeo?apiKey={Uri.EscapeDataString(Chave)}&ip={Uri.EscapeDataString(ip)}&fields=location.city,location.state_prov,location.country_name";
        using var resposta = await _http.GetAsync(endereco, ct);
        if (!resposta.IsSuccessStatusCode)
            return null;
        using var json = JsonDocument.Parse(await resposta.Content.ReadAsStringAsync(ct));
        if (!json.RootElement.TryGetProperty("location", out var local))
            return null;
        string? Ler(string nome) => local.TryGetProperty(nome, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
        var resultado = (Ler("city"), Ler("state_prov"), Ler("country_name"));
        Cache[ip] = (resultado, agora.AddHours(24));
        return resultado;
    }
}
