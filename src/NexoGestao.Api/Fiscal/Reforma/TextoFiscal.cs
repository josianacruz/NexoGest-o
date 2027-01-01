using System.Globalization;
using System.Text;

namespace NexoGestao.Api.Fiscal.Reforma;

// Texto sem acento, minúsculo e só com letras/números, para comparar nome de produto com a descrição oficial.
public static class TextoFiscal
{
    // Palavras que não ajudam a achar o NCM (aparecem em quase tudo).
    private static readonly HashSet<string> Vazias = new()
    {
        "de", "da", "do", "das", "dos", "e", "ou", "com", "sem", "para", "por", "em", "a", "o", "as", "os", "um", "uma",
        "outros", "outras", "outro", "outra", "exceto", "inclusive", "mesmo", "mesmos", "tipo", "tipos", "produto",
        "produtos", "kit", "un", "und", "unid", "cx", "pct", "ml", "l", "lt", "g", "kg", "gr", "mg", "litro", "litros",
        "lata", "garrafa", "pet", "long", "neck", "pack", "fardo", "caixa", "pacote",
    };

    public static string Normalizar(string? texto)
    {
        if (string.IsNullOrWhiteSpace(texto))
            return "";
        var sem = texto.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(sem.Length);
        foreach (var c in sem)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
                continue;
            sb.Append(char.IsLetterOrDigit(c) ? char.ToLowerInvariant(c) : ' ');
        }
        return string.Join(' ', sb.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries));
    }

    /// <summary>Palavras com sentido (3+ letras, sem as vazias), com o plural simples tirado ("cervejas" -> "cerveja").</summary>
    public static List<string> Palavras(string? texto) =>
        Normalizar(texto).Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Where(p => p.Length >= 3 && !Vazias.Contains(p) && !p.All(char.IsAsciiDigit))
            .Select(Raiz)
            .Distinct()
            .ToList();

    // Raiz simples: tira o "s" do plural e o final "oes/aes" -> "o/a" para bater "feijoes" com "feijao".
    public static string Raiz(string p)
    {
        if (p.Length > 5 && (p.EndsWith("oes") || p.EndsWith("aes")))
            return p[..^3];
        if (p.Length > 4 && p.EndsWith("ao"))
            return p[..^2];
        if (p.Length > 4 && p.EndsWith('s'))
            return p[..^1];
        return p;
    }
}
