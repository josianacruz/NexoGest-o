using System.Text.RegularExpressions;

namespace NexoGestao.Api.Shared;

// Entende os links de produto do TikTok Shop que a afiliada cola: o link curto do botão Compartilhar
// (https://vt.tiktok.com/ZS...), o endereço do produto (https://www.tiktok.com/view/product/123...) e o da loja
// (https://shop.tiktok.com/view/product/123...). Também aceita o texto inteiro que o app copia ("Olha isso! https://...").
public static partial class LinkTikTok
{
    private static readonly string[] HostsCurtos = { "vt.tiktok.com", "vm.tiktok.com" };

    [GeneratedRegex(@"https?://[^\s<>""']+", RegexOptions.IgnoreCase)]
    private static partial Regex Endereco();

    [GeneratedRegex(@"/product/(\d{8,25})(?:[/?#]|$)")]
    private static partial Regex NumeroNoCaminho();

    [GeneratedRegex(@"(?:^|[?&])(?:product_id|productId)=(\d{8,25})(?:&|$)")]
    private static partial Regex NumeroNaConsulta();

    // Acha o primeiro endereço do TikTok no texto colado. Devolve null se não houver um endereço https do TikTok.
    public static Uri? Extrair(string? texto)
    {
        if (string.IsNullOrWhiteSpace(texto))
            return null;

        foreach (Match m in Endereco().Matches(texto))
        {
            var bruto = m.Value.TrimEnd('.', ',', ';', ')', '!', '?');
            if (!Uri.TryCreate(bruto, UriKind.Absolute, out var uri))
                continue;
            if (EhDoTikTok(uri))
                return new UriBuilder(uri) { Scheme = Uri.UriSchemeHttps, Port = -1 }.Uri;
        }
        return null;
    }

    public static bool EhDoTikTok(Uri uri)
    {
        if (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp)
            return false;
        if (!uri.IsDefaultPort || !string.IsNullOrEmpty(uri.UserInfo))
            return false;
        var host = uri.Host.ToLowerInvariant();
        return host == "tiktok.com" || host.EndsWith(".tiktok.com", StringComparison.Ordinal);
    }

    public static bool EhCurto(Uri uri) => HostsCurtos.Contains(uri.Host.ToLowerInvariant());

    // Número do produto que está no próprio endereço (sem abrir a página). Null quando o endereço não traz o número.
    public static string? NumeroDoProduto(Uri uri)
    {
        if (!EhDoTikTok(uri))
            return null;
        var noCaminho = NumeroNoCaminho().Match(uri.AbsolutePath);
        if (noCaminho.Success)
            return noCaminho.Groups[1].Value;
        var naConsulta = NumeroNaConsulta().Match(uri.Query.TrimStart('?'));
        return naConsulta.Success ? naConsulta.Groups[1].Value : null;
    }
}

// Lê SÓ o primeiro redirecionamento do link curto (vt.tiktok.com) para descobrir o número do produto. Não abre a
// página do produto nem segue outros redirecionamentos, e só chama hosts curtos do TikTok (nada que a pessoa digite
// vira pedido para outro lugar). Se o TikTok não responder, o produto é cadastrado mesmo assim, sem o número.
public class ResolvedorLinkTikTok
{
    private readonly HttpClient _http;

    public ResolvedorLinkTikTok(HttpClient http)
    {
        _http = http;
        if (!_http.DefaultRequestHeaders.UserAgent.Any())
            _http.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (compatible; NexoGestao/1.0)");
    }

    public virtual async Task<string?> NumeroDoProdutoAsync(Uri linkCurto, CancellationToken ct = default)
    {
        if (!LinkTikTok.EhCurto(linkCurto) || linkCurto.Scheme != Uri.UriSchemeHttps)
            return null;
        try
        {
            using var pedido = new HttpRequestMessage(HttpMethod.Get, linkCurto);
            using var resposta = await _http.SendAsync(pedido, HttpCompletionOption.ResponseHeadersRead, ct);
            var destino = resposta.Headers.Location;
            if (destino is null)
                return null;
            if (!destino.IsAbsoluteUri)
                destino = new Uri(linkCurto, destino);
            return LinkTikTok.NumeroDoProduto(destino);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or OperationCanceledException or UriFormatException)
        {
            return null;
        }
    }
}
