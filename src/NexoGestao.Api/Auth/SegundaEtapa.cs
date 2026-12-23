using System.Security.Cryptography;
using System.Text;

namespace NexoGestao.Api.Auth;

// Segunda etapa do login (auditoria de segurança, etapa 2). Sem tabela nova: tudo é assinado com chaves derivadas da
// Jwt:Key, cada uma com o seu propósito, e preso ao "carimbo de segurança" da conta (que muda quando a senha é trocada
// ou a verificação em duas etapas é ligada/desligada). Os códigos ficam só como hash.
//
//  - Desafio: prova de que a senha já foi conferida, válido por 10 minutos, para a tela pedir o código.
//  - Aparelho confiável: depois do código, o aparelho guarda um selo; com ele, só a senha basta (inclusive para quem
//    usa o app autenticador). O selo vale 1 ano e é renovado a cada entrada, então na prática só pede código em
//    aparelho novo. Deixa de valer quando a senha muda ou em "Esquecer meus aparelhos" (carimbo de segurança novo).
//  - Código por e-mail: 6 números, 10 minutos, até 5 tentativas, uma vez só.
//  - App autenticador (TOTP, RFC 6238): 6 números que mudam a cada 30 segundos.
//  - Códigos de recuperação: 10 códigos de uso único para quando o celular sumir.
public static class SegundaEtapa
{
    public const string Provedor = "NexoGestao";
    public const string NomeCodigoEmail = "CodigoDeEntrada";
    public const string NomeChaveApp = "ChaveDoAutenticador";
    public const string NomeChaveAppPendente = "ChaveDoAutenticadorNova";
    public const string NomeUltimoPasso = "UltimoPassoDoAutenticador";
    public const string NomeRecuperacao = "CodigosDeRecuperacao";

    public static readonly TimeSpan ValidadeDesafio = TimeSpan.FromMinutes(10);
    public static readonly TimeSpan ValidadeCodigoEmail = TimeSpan.FromMinutes(10);
    public static readonly TimeSpan ValidadeAparelho = TimeSpan.FromDays(365);
    public const int TentativasDoCodigo = 5;
    public const int QuantidadeDeCodigosDeRecuperacao = 10;

    public const string TipoEmail = "email";
    public const string TipoApp = "app";

    // ---------- assinatura genérica: dados.validade.assinatura ----------

    private static byte[] Chave(string chaveJwt, string proposito) =>
        HMACSHA256.HashData(Encoding.UTF8.GetBytes(chaveJwt), Encoding.UTF8.GetBytes("nexo:" + proposito + ":v1"));

    private static string Assinar(string dados, DateTime expira, string? carimbo, string chaveJwt, string proposito)
    {
        var corpo = $"{dados}|{new DateTimeOffset(DateTime.SpecifyKind(expira, DateTimeKind.Utc)).ToUnixTimeSeconds()}";
        var assinatura = HMACSHA256.HashData(Chave(chaveJwt, proposito), Encoding.UTF8.GetBytes($"{corpo}|{carimbo}"));
        return Base64Url(Encoding.UTF8.GetBytes(corpo)) + "." + Base64Url(assinatura);
    }

    // Devolve os dados se a assinatura bate e não venceu. carimboDe recebe os dados e devolve o carimbo atual da conta.
    private static async Task<string?> ConferirAsync(string? texto, string chaveJwt, string proposito, DateTime agora, Func<string, Task<string?>> carimboDe)
    {
        if (string.IsNullOrWhiteSpace(texto) || texto.Length > 1000)
            return null;
        var partes = texto.Trim().Split('.');
        if (partes.Length != 2)
            return null;
        string corpo;
        byte[] assinatura;
        try
        {
            corpo = Encoding.UTF8.GetString(DeBase64Url(partes[0]));
            assinatura = DeBase64Url(partes[1]);
        }
        catch (FormatException)
        {
            return null;
        }
        var corte = corpo.LastIndexOf('|');
        if (corte <= 0 || !long.TryParse(corpo[(corte + 1)..], out var expira))
            return null;
        if (DateTimeOffset.FromUnixTimeSeconds(expira) < new DateTimeOffset(DateTime.SpecifyKind(agora, DateTimeKind.Utc)))
            return null;
        var dados = corpo[..corte];
        var carimbo = await carimboDe(dados);
        if (carimbo is null)
            return null;
        var esperada = HMACSHA256.HashData(Chave(chaveJwt, proposito), Encoding.UTF8.GetBytes($"{corpo}|{carimbo}"));
        return CryptographicOperations.FixedTimeEquals(assinatura, esperada) ? dados : null;
    }

    // ---------- desafio (senha já conferida) ----------

    public static string GerarDesafio(string usuarioId, string tipo, bool aparelhoNovo, string? carimbo, string chaveJwt, DateTime agora) =>
        Assinar($"{usuarioId}|{tipo}|{(aparelhoNovo ? 1 : 0)}", agora + ValidadeDesafio, carimbo, chaveJwt, "desafio");

    public sealed record Desafio(string UsuarioId, string Tipo, bool AparelhoNovo);

    public static async Task<Desafio?> ConferirDesafioAsync(string? texto, string chaveJwt, DateTime agora, Func<string, Task<string?>> carimboDoUsuario)
    {
        var dados = await ConferirAsync(texto, chaveJwt, "desafio", agora, d => carimboDoUsuario(d.Split('|')[0]));
        if (dados is null)
            return null;
        var p = dados.Split('|');
        return p.Length == 3 && p[1] is TipoEmail or TipoApp ? new Desafio(p[0], p[1], p[2] == "1") : null;
    }

    // ---------- aparelho confiável ----------

    public static string GerarSeloDoAparelho(string usuarioId, string? carimbo, string chaveJwt, DateTime agora) =>
        Assinar($"{usuarioId}|{Base64Url(RandomNumberGenerator.GetBytes(9))}", agora + ValidadeAparelho, carimbo, chaveJwt, "aparelho");

    public static async Task<bool> AparelhoConfiavelAsync(string? selo, string usuarioId, string? carimboAtual, string chaveJwt, DateTime agora)
    {
        var dados = await ConferirAsync(selo, chaveJwt, "aparelho", agora, d => Task.FromResult<string?>(d.Split('|')[0] == usuarioId ? carimboAtual ?? "" : null));
        return dados is not null;
    }

    // ---------- código por e-mail ----------

    public static string NovoCodigoDeSeisNumeros() => RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");

    public static string SoNumeros(string? texto) => new((texto ?? "").Where(char.IsAsciiDigit).ToArray());

    private static string HashDoCodigo(string usuarioId, string codigo, string chaveJwt) =>
        Convert.ToHexString(HMACSHA256.HashData(Chave(chaveJwt, "codigo-email"), Encoding.UTF8.GetBytes($"{usuarioId}|{codigo}")));

    // Guardado: hash|vence(unix)|tentativas
    public static string GuardarCodigo(string usuarioId, string codigo, string chaveJwt, DateTime agora) =>
        $"{HashDoCodigo(usuarioId, codigo, chaveJwt)}|{new DateTimeOffset(DateTime.SpecifyKind(agora + ValidadeCodigoEmail, DateTimeKind.Utc)).ToUnixTimeSeconds()}|0";

    public enum ResultadoDoCodigo { Certo, Errado, VencidoOuEsgotado }

    // Confere e devolve o que guardar de novo (null = apagar).
    public static (ResultadoDoCodigo Resultado, string? Guardar) ConferirCodigo(string? guardado, string usuarioId, string? digitado, string chaveJwt, DateTime agora)
    {
        var partes = (guardado ?? "").Split('|');
        if (partes.Length != 3 || !long.TryParse(partes[1], out var vence) || !int.TryParse(partes[2], out var tentativas))
            return (ResultadoDoCodigo.VencidoOuEsgotado, null);
        if (DateTimeOffset.FromUnixTimeSeconds(vence) < new DateTimeOffset(DateTime.SpecifyKind(agora, DateTimeKind.Utc)) || tentativas >= TentativasDoCodigo)
            return (ResultadoDoCodigo.VencidoOuEsgotado, null);

        var codigo = SoNumeros(digitado);
        var certo = codigo.Length == 6 && CryptographicOperations.FixedTimeEquals(
            Encoding.ASCII.GetBytes(HashDoCodigo(usuarioId, codigo, chaveJwt)), Encoding.ASCII.GetBytes(partes[0]));
        if (certo)
            return (ResultadoDoCodigo.Certo, null);
        tentativas++;
        return tentativas >= TentativasDoCodigo
            ? (ResultadoDoCodigo.VencidoOuEsgotado, null)
            : (ResultadoDoCodigo.Errado, $"{partes[0]}|{partes[1]}|{tentativas}");
    }

    public static string MascararEmail(string? email)
    {
        if (string.IsNullOrWhiteSpace(email) || !email.Contains('@'))
            return "seu e-mail";
        var (usuario, dominio) = (email[..email.IndexOf('@')], email[(email.IndexOf('@') + 1)..]);
        var visivel = usuario.Length <= 2 ? usuario[..1] : usuario[..2];
        return $"{visivel}{new string('•', Math.Max(3, usuario.Length - visivel.Length))}@{dominio}";
    }

    // ---------- app autenticador (TOTP) ----------

    private const string Base32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    public static string NovaChaveDoApp() => ParaBase32(RandomNumberGenerator.GetBytes(20));

    public static string ParaBase32(byte[] dados)
    {
        var sb = new StringBuilder();
        int buffer = 0, bits = 0;
        foreach (var b in dados)
        {
            buffer = (buffer << 8) | b;
            bits += 8;
            while (bits >= 5)
            {
                sb.Append(Base32[(buffer >> (bits - 5)) & 31]);
                bits -= 5;
            }
        }
        if (bits > 0)
            sb.Append(Base32[(buffer << (5 - bits)) & 31]);
        return sb.ToString();
    }

    public static byte[] DeBase32(string texto)
    {
        var limpo = texto.Replace(" ", "").TrimEnd('=').ToUpperInvariant();
        var saida = new List<byte>();
        int buffer = 0, bits = 0;
        foreach (var c in limpo)
        {
            var v = Base32.IndexOf(c);
            if (v < 0)
                throw new FormatException("Chave inválida.");
            buffer = (buffer << 5) | v;
            bits += 5;
            if (bits >= 8)
            {
                saida.Add((byte)((buffer >> (bits - 8)) & 0xFF));
                bits -= 8;
            }
        }
        return saida.ToArray();
    }

    public static long PassoDe(DateTime agora) => new DateTimeOffset(DateTime.SpecifyKind(agora, DateTimeKind.Utc)).ToUnixTimeSeconds() / 30;

    public static string CodigoDoApp(string chaveBase32, long passo)
    {
        var contador = BitConverter.GetBytes(passo);
        if (BitConverter.IsLittleEndian)
            Array.Reverse(contador);
        var hash = HMACSHA1.HashData(DeBase32(chaveBase32), contador);
        var deslocamento = hash[^1] & 0x0F;
        var numero = ((hash[deslocamento] & 0x7F) << 24) | (hash[deslocamento + 1] << 16) | (hash[deslocamento + 2] << 8) | hash[deslocamento + 3];
        return (numero % 1_000_000).ToString("D6");
    }

    // Aceita o código de agora, o de 30 s antes e o de 30 s depois (relógio do celular um pouco fora). Nunca aceita de
    // novo um passo já usado (quem viu o código por cima do ombro não entra com ele). Devolve o passo aceito.
    public static long? ConferirCodigoDoApp(string? chaveBase32, string? digitado, DateTime agora, long ultimoPassoUsado)
    {
        var codigo = SoNumeros(digitado);
        if (string.IsNullOrEmpty(chaveBase32) || codigo.Length != 6)
            return null;
        var atual = PassoDe(agora);
        for (var d = -1; d <= 1; d++)
        {
            var passo = atual + d;
            if (passo <= ultimoPassoUsado)
                continue;
            if (CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(CodigoDoApp(chaveBase32, passo)), Encoding.ASCII.GetBytes(codigo)))
                return passo;
        }
        return null;
    }

    public static string EnderecoParaOApp(string chaveBase32, string email) =>
        $"otpauth://totp/{Uri.EscapeDataString("NexoGestão:" + email)}?secret={chaveBase32}&issuer={Uri.EscapeDataString("NexoGestão")}&algorithm=SHA1&digits=6&period=30";

    public static string ChaveEmGrupos(string chaveBase32) =>
        string.Join(" ", Enumerable.Range(0, (chaveBase32.Length + 3) / 4).Select(i => chaveBase32.Substring(i * 4, Math.Min(4, chaveBase32.Length - i * 4))));

    // ---------- códigos de recuperação ----------

    private const string LetrasDeRecuperacao = "abcdefghjkmnpqrstuvwxyz23456789"; // sem 0/o, 1/l/i para não confundir

    public static List<string> NovosCodigosDeRecuperacao()
    {
        var lista = new List<string>();
        for (var i = 0; i < QuantidadeDeCodigosDeRecuperacao; i++)
        {
            var c = new string(Enumerable.Range(0, 8).Select(i => i == 0
                ? LetrasDeRecuperacao[RandomNumberGenerator.GetInt32(23)]   // começa com letra: nunca é confundido com o código do app
                : LetrasDeRecuperacao[RandomNumberGenerator.GetInt32(LetrasDeRecuperacao.Length)]).ToArray());
            lista.Add($"{c[..4]}-{c[4..]}");
        }
        return lista;
    }

    private static string NormalizarRecuperacao(string? codigo) =>
        new string((codigo ?? "").ToLowerInvariant().Where(char.IsAsciiLetterOrDigit).ToArray());

    private static string HashDaRecuperacao(string codigo) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes("nexo:recuperacao:" + NormalizarRecuperacao(codigo))));

    public static string GuardarRecuperacao(IEnumerable<string> codigos) => string.Join(";", codigos.Select(HashDaRecuperacao));

    public static int QuantosRestam(string? guardado) => string.IsNullOrEmpty(guardado) ? 0 : guardado.Split(';', StringSplitOptions.RemoveEmptyEntries).Length;

    public static bool PareceCodigoDeRecuperacao(string? digitado) => NormalizarRecuperacao(digitado) is { Length: 8 } n && n.Any(char.IsAsciiLetter);

    // Usa um código (uma vez só). Devolve o que guardar de novo, ou null se o código não serve.
    public static string? UsarRecuperacao(string? guardado, string? digitado)
    {
        if (string.IsNullOrEmpty(guardado) || !PareceCodigoDeRecuperacao(digitado))
            return null;
        var hash = HashDaRecuperacao(digitado!);
        var lista = guardado.Split(';', StringSplitOptions.RemoveEmptyEntries).ToList();
        var achado = lista.FirstOrDefault(h => CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(h), Encoding.ASCII.GetBytes(hash)));
        if (achado is null)
            return null;
        lista.Remove(achado);
        return string.Join(";", lista);
    }

    // ---------- apoio ----------

    private static string Base64Url(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[] DeBase64Url(string s)
    {
        var t = s.Replace('-', '+').Replace('_', '/');
        return Convert.FromBase64String(t.PadRight(t.Length + (4 - t.Length % 4) % 4, '='));
    }
}
