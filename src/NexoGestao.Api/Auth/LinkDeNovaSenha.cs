using System.Security.Cryptography;
using System.Text;

namespace NexoGestao.Api.Auth;

// Link de "Esqueci minha senha", sem tabela nova no banco: o código leva o id da conta e a validade, assinados com uma
// chave derivada da Jwt:Key. A assinatura também usa o "carimbo de segurança" da conta, que muda quando a senha é
// trocada: por isso o link vale UMA vez só e morre sozinho depois de usado. Vale 30 minutos.
public static class LinkDeNovaSenha
{
    public static readonly TimeSpan Validade = TimeSpan.FromMinutes(30);

    public static string Gerar(string usuarioId, string? carimbo, string chaveJwt, DateTime agora)
    {
        var expira = new DateTimeOffset(agora).Add(Validade).ToUnixTimeSeconds();
        var dados = $"{usuarioId}.{expira}";
        return Base64Url(Encoding.UTF8.GetBytes(dados)) + "." + Base64Url(Assinar(dados, carimbo, chaveJwt));
    }

    // Devolve o id da conta se o código estiver certo e dentro do prazo; senão, nulo.
    // carimboDe: busca o carimbo de segurança ATUAL da conta (nulo se a conta não existe).
    public static async Task<string?> ValidarAsync(string? codigo, string chaveJwt, DateTime agora, Func<string, Task<string?>> carimboDe)
    {
        if (string.IsNullOrWhiteSpace(codigo) || codigo.Length > 600)
            return null;
        var partes = codigo.Trim().Split('.');
        if (partes.Length != 2)
            return null;
        string dados;
        byte[] assinatura;
        try
        {
            dados = Encoding.UTF8.GetString(DeBase64Url(partes[0]));
            assinatura = DeBase64Url(partes[1]);
        }
        catch (FormatException)
        {
            return null;
        }

        var ponto = dados.LastIndexOf('.');
        if (ponto <= 0 || !long.TryParse(dados[(ponto + 1)..], out var expira))
            return null;
        if (DateTimeOffset.FromUnixTimeSeconds(expira) < new DateTimeOffset(agora))
            return null;

        var usuarioId = dados[..ponto];
        var carimbo = await carimboDe(usuarioId);
        if (carimbo is null)
            return null;
        return CryptographicOperations.FixedTimeEquals(assinatura, Assinar(dados, carimbo, chaveJwt)) ? usuarioId : null;
    }

    private static byte[] Assinar(string dados, string? carimbo, string chaveJwt)
    {
        // Chave própria para este uso (não é a mesma do login), derivada da Jwt:Key.
        var chave = HMACSHA256.HashData(Encoding.UTF8.GetBytes(chaveJwt), Encoding.UTF8.GetBytes("nexo:nova-senha:v1"));
        return HMACSHA256.HashData(chave, Encoding.UTF8.GetBytes($"{dados}.{carimbo}"));
    }

    private static string Base64Url(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[] DeBase64Url(string s)
    {
        var t = s.Replace('-', '+').Replace('_', '/');
        return Convert.FromBase64String(t.PadRight(t.Length + (4 - t.Length % 4) % 4, '='));
    }
}
