using System.Globalization;
using System.Text;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.PedidoOnline;

// Gera o "Pix copia e cola" (o mesmo texto que vira o QR Code) com a chave da loja e o valor do pedido.
// É o Pix estático do Banco Central (padrão EMV "BR Code"): não precisa de conta em empresa de pagamento nem tem taxa.
// O dinheiro vai direto para a chave da loja; o sistema NÃO fica sabendo sozinho que caiu, a loja confere no banco.
public static class PixCopiaECola
{
    public static string Gerar(TipoChavePix tipo, string chave, string nomeRecebedor, string cidade, decimal valor, string identificador)
    {
        var chaveNormal = NormalizarChave(tipo, chave) ?? throw new ArgumentException("Chave Pix inválida.");
        if (valor <= 0) throw new ArgumentException("Valor precisa ser maior que zero.");

        var conta = Campo("00", "br.gov.bcb.pix") + Campo("01", chaveNormal);
        var txid = SoLetrasENumeros(identificador).ToUpperInvariant();
        if (txid.Length == 0) txid = "***";
        if (txid.Length > 25) txid = txid[..25];

        var sb = new StringBuilder()
            .Append(Campo("00", "01"))
            .Append(Campo("26", conta))
            .Append(Campo("52", "0000"))
            .Append(Campo("53", "986"))
            .Append(Campo("54", valor.ToString("0.00", CultureInfo.InvariantCulture)))
            .Append(Campo("58", "BR"))
            .Append(Campo("59", Limpar(nomeRecebedor, 25)))
            .Append(Campo("60", Limpar(cidade, 15)))
            .Append(Campo("62", Campo("05", txid)))
            .Append("6304");
        return sb + Crc16(sb.ToString());
    }

    // Devolve a chave no formato que o Pix espera, ou nulo se não serve.
    public static string? NormalizarChave(TipoChavePix tipo, string? chave)
    {
        var bruto = (chave ?? "").Trim();
        var digitos = new string(bruto.Where(char.IsDigit).ToArray());
        switch (tipo)
        {
            case TipoChavePix.Cpf:
                return CpfValido(digitos) ? digitos : null;
            case TipoChavePix.Cnpj:
                return CnpjValido(digitos) ? digitos : null;
            case TipoChavePix.Celular:
                if (digitos.StartsWith("55") && digitos.Length is 12 or 13) digitos = digitos[2..];
                return digitos.Length is 10 or 11 && digitos[0] != '0' ? "+55" + digitos : null;
            case TipoChavePix.Email:
                var email = bruto.ToLowerInvariant();
                var arroba = email.IndexOf('@');
                return arroba > 0 && arroba < email.Length - 3 && email.IndexOf('.', arroba) > arroba + 1 && email.Length <= 77 && !email.Contains(' ') ? email : null;
            case TipoChavePix.Aleatoria:
                return Guid.TryParse(bruto, out var g) ? g.ToString("D") : null;
            default:
                return null;
        }
    }

    // Nome e cidade no QR: sem acento, em maiúsculas e no tamanho máximo do padrão.
    public static string Limpar(string texto, int maximo)
    {
        var semAcento = new string(texto.Normalize(NormalizationForm.FormD)
            .Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark).ToArray());
        var limpo = new string(semAcento.ToUpperInvariant().Where(c => (c >= 'A' && c <= 'Z') || char.IsAsciiDigit(c) || c == ' ').ToArray());
        limpo = string.Join(' ', limpo.Split(' ', StringSplitOptions.RemoveEmptyEntries));
        return limpo.Length > maximo ? limpo[..maximo].TrimEnd() : limpo;
    }

    private static string SoLetrasENumeros(string s) => new(s.Where(char.IsAsciiLetterOrDigit).ToArray());

    private static string Campo(string id, string valor)
    {
        if (valor.Length > 99) throw new ArgumentException("Campo do Pix grande demais.");
        return id + valor.Length.ToString("00", CultureInfo.InvariantCulture) + valor;
    }

    // CRC16-CCITT (polinômio 0x1021, início 0xFFFF), como pede o padrão do Pix.
    public static string Crc16(string dados)
    {
        ushort crc = 0xFFFF;
        foreach (var b in Encoding.UTF8.GetBytes(dados))
        {
            crc ^= (ushort)(b << 8);
            for (var i = 0; i < 8; i++)
                crc = (crc & 0x8000) != 0 ? (ushort)((crc << 1) ^ 0x1021) : (ushort)(crc << 1);
        }
        return crc.ToString("X4", CultureInfo.InvariantCulture);
    }

    private static bool CpfValido(string d)
    {
        if (d.Length != 11 || d.Distinct().Count() == 1) return false;
        int Digito(int n)
        {
            var soma = 0;
            for (var i = 0; i < n; i++) soma += (d[i] - '0') * (n + 1 - i);
            var resto = soma % 11;
            return resto < 2 ? 0 : 11 - resto;
        }
        return Digito(9) == d[9] - '0' && Digito(10) == d[10] - '0';
    }

    private static bool CnpjValido(string d)
    {
        if (d.Length != 14 || d.Distinct().Count() == 1) return false;
        int Digito(int n)
        {
            int[] pesos = n == 12 ? new[] { 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2 } : new[] { 6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2 };
            var soma = 0;
            for (var i = 0; i < n; i++) soma += (d[i] - '0') * pesos[i];
            var resto = soma % 11;
            return resto < 2 ? 0 : 11 - resto;
        }
        return Digito(12) == d[12] - '0' && Digito(13) == d[13] - '0';
    }
}
