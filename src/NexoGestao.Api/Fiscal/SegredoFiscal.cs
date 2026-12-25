using System.Security.Cryptography;
using System.Text;

namespace NexoGestao.Api.Fiscal;

// Cofre dos segredos fiscais (CSC, certificado A1 e token do provedor): AES-GCM com uma chave
// que mora só no servidor, na variável Fiscal__ChaveCriptografia (32 bytes em base64).
// Sem essa chave, a API recusa guardar segredo — melhor não guardar do que guardar aberto no banco.
// A chave nunca vai para o GitHub, para a tela nem para o chat.
public class SegredoFiscal
{
    private readonly byte[]? _chave;

    public SegredoFiscal(IConfiguration config)
    {
        var texto = config["Fiscal:ChaveCriptografia"];
        if (string.IsNullOrWhiteSpace(texto))
            return;
        try
        {
            var bytes = Convert.FromBase64String(texto.Trim());
            if (bytes.Length == 32)
                _chave = bytes;
        }
        catch (FormatException)
        {
            // Chave no formato errado = cofre fechado; a tela avisa que falta configurar o servidor.
        }
    }

    public bool Pronto => _chave is not null;

    public string Proteger(string texto)
    {
        if (_chave is null)
            throw new InvalidOperationException("Cofre fiscal não configurado no servidor.");
        var nonce = RandomNumberGenerator.GetBytes(12);
        var claro = Encoding.UTF8.GetBytes(texto);
        var cifrado = new byte[claro.Length];
        var tag = new byte[16];
        using var aes = new AesGcm(_chave, tag.Length);
        aes.Encrypt(nonce, claro, cifrado, tag);
        return Convert.ToBase64String(nonce.Concat(tag).Concat(cifrado).ToArray());
    }

    public string? Revelar(string? guardado)
    {
        if (_chave is null || string.IsNullOrWhiteSpace(guardado))
            return null;
        try
        {
            var tudo = Convert.FromBase64String(guardado);
            if (tudo.Length < 28)
                return null;
            var nonce = tudo[..12];
            var tag = tudo[12..28];
            var cifrado = tudo[28..];
            var claro = new byte[cifrado.Length];
            using var aes = new AesGcm(_chave, tag.Length);
            aes.Decrypt(nonce, cifrado, tag, claro);
            return Encoding.UTF8.GetString(claro);
        }
        catch (Exception e) when (e is FormatException or CryptographicException)
        {
            return null;
        }
    }
}
