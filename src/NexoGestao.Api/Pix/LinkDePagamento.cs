using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace NexoGestao.Api.Pix;

// Link de pagamento por Pix que a loja manda no WhatsApp do cliente (venda, comanda, conta do salão, atendimento, fiado).
// Sem tabela nova no banco: o código leva a loja, o valor em centavos, a referência e a validade, assinados com uma
// chave própria derivada da Jwt:Key. Ninguém consegue trocar o valor nem a loja sem quebrar a assinatura.
// O link não leva nada do cliente: quem abre vê só o nome da loja, o valor e o Pix (QR Code e copia e cola).
public static class LinkDePagamento
{
    public static readonly TimeSpan Validade = TimeSpan.FromDays(7);
    public const decimal ValorMaximo = 1_000_000m;

    public record Dados(int EmpresaId, decimal Valor, string Referencia, DateTime ExpiraEm);

    // Referência do Pix: só letras e números, até 25 (o tamanho do identificador no padrão do Banco Central).
    public static string LimparReferencia(string? referencia)
    {
        var limpa = new string((referencia ?? "").Where(char.IsAsciiLetterOrDigit).ToArray()).ToUpperInvariant();
        return limpa.Length > 25 ? limpa[..25] : limpa;
    }

    public static string Gerar(int empresaId, decimal valor, string? referencia, string chaveJwt, DateTime agora)
    {
        if (valor <= 0 || valor > ValorMaximo) throw new ArgumentOutOfRangeException(nameof(valor));
        var centavos = (long)Math.Round(valor * 100m, MidpointRounding.AwayFromZero);
        var expira = new DateTimeOffset(DateTime.SpecifyKind(agora, DateTimeKind.Utc)).Add(Validade).ToUnixTimeSeconds();
        var dados = string.Join('.', empresaId.ToString(CultureInfo.InvariantCulture), centavos.ToString(CultureInfo.InvariantCulture), LimparReferencia(referencia), expira.ToString(CultureInfo.InvariantCulture));
        return Base64Url(Encoding.ASCII.GetBytes(dados)) + "." + Base64Url(Assinar(dados, chaveJwt));
    }

    // Os dados do link se a assinatura confere; nulo se o código foi mexido ou não é um link nosso.
    // O prazo NÃO é conferido aqui: quem chama decide (a página diz "este link venceu").
    public static Dados? Ler(string? codigo, string chaveJwt)
    {
        if (string.IsNullOrWhiteSpace(codigo) || codigo.Length > 200)
            return null;
        var partes = codigo.Trim().Split('.');
        if (partes.Length != 2)
            return null;
        string dados;
        byte[] assinatura;
        try
        {
            dados = Encoding.ASCII.GetString(DeBase64Url(partes[0]));
            assinatura = DeBase64Url(partes[1]);
        }
        catch (FormatException)
        {
            return null;
        }
        if (!CryptographicOperations.FixedTimeEquals(assinatura, Assinar(dados, chaveJwt)))
            return null;

        var campos = dados.Split('.');
        if (campos.Length != 4
            || !int.TryParse(campos[0], NumberStyles.None, CultureInfo.InvariantCulture, out var empresaId)
            || !long.TryParse(campos[1], NumberStyles.None, CultureInfo.InvariantCulture, out var centavos)
            || !long.TryParse(campos[3], NumberStyles.None, CultureInfo.InvariantCulture, out var expira))
            return null;
        if (centavos <= 0)
            return null;
        return new Dados(empresaId, centavos / 100m, campos[2], DateTimeOffset.FromUnixTimeSeconds(expira).UtcDateTime);
    }

    private static byte[] Assinar(string dados, string chaveJwt)
    {
        // Chave só deste uso (não serve para login nem para trocar senha), e assinatura curta para o link caber bem no WhatsApp.
        var chave = HMACSHA256.HashData(Encoding.UTF8.GetBytes(chaveJwt), Encoding.UTF8.GetBytes("nexo:link-de-pagamento:v1"));
        return HMACSHA256.HashData(chave, Encoding.ASCII.GetBytes(dados))[..16];
    }

    private static string Base64Url(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[] DeBase64Url(string s)
    {
        var t = s.Replace('-', '+').Replace('_', '/');
        return Convert.FromBase64String(t.PadRight(t.Length + (4 - t.Length % 4) % 4, '='));
    }
}
