using System.Text.RegularExpressions;

namespace NexoGestao.Api.Produtos;

// Regras do código de barras do produto, iguais para o leitor da câmera, o leitor USB e quem digita.
public static partial class CodigoDeBarras
{
    // Letras, números, ponto e hífen: cobre EAN-8/13, UPC, Code 128 e códigos internos da loja.
    [GeneratedRegex(@"^[A-Za-z0-9.\-]+$")]
    private static partial Regex FormatoValido();

    /// <summary>
    /// Tira espaços (o leitor às vezes manda espaço ou quebra de linha no fim) e põe em maiúsculas.
    /// Devolve null para vazio. Não muda os dígitos: zero à esquerda faz parte do código.
    /// </summary>
    public static string? Normalizar(string? codigo)
    {
        if (codigo is null) return null;
        var limpo = string.Concat(codigo.Where(c => !char.IsWhiteSpace(c))).ToUpperInvariant();
        return limpo.Length == 0 ? null : limpo;
    }

    /// <summary>Mensagem de erro para mostrar à pessoa, ou null quando o código serve.</summary>
    public static string? Validar(string? codigoNormalizado)
    {
        if (codigoNormalizado is null) return null;
        if (codigoNormalizado.Length > Domain.Produto.MaxCodigoBarras)
            return $"O código de barras pode ter no máximo {Domain.Produto.MaxCodigoBarras} caracteres.";
        if (!FormatoValido().IsMatch(codigoNormalizado))
            return "O código de barras só pode ter letras, números, ponto e hífen.";
        return null;
    }
}
