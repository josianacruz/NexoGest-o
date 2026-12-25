namespace NexoGestao.Api.Produtos;

// Reforma tributária (IBS e CBS, a partir de 2027): a nota pede em cada produto o CST-IBS/CBS (3 números, ex.: 000)
// e o cClassTrib (6 números, ex.: 000001). Quem escolhe os códigos é o contador da loja; o sistema só guarda.
// Vazio apaga; com outro tamanho, a API recusa com uma mensagem simples.
public static class CodigosReforma
{
    public const int TamanhoCst = 3;
    public const int TamanhoClassTrib = 6;

    public const string ErroCst = "O CST do IBS/CBS tem 3 números (ex.: 000). Confira com o contador.";
    public const string ErroClassTrib = "O cClassTrib tem 6 números (ex.: 000001). Confira com o contador.";

    /// <summary>Só os números, se tiver o tamanho certo; null quando vazio ou inválido.</summary>
    public static string? Normalizar(string? texto, int tamanho)
    {
        var digitos = new string((texto ?? "").Where(char.IsAsciiDigit).ToArray());
        return digitos.Length == tamanho ? digitos : null;
    }

    /// <summary>Veio preenchido, mas com tamanho errado.</summary>
    public static bool Invalido(string? texto, int tamanho) =>
        texto is not null && texto.Trim().Length > 0 && Normalizar(texto, tamanho) is null;
}
