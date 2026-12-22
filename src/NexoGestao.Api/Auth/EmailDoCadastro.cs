using System.Net.Mail;

namespace NexoGestao.Api.Auth;

// Confere o e-mail digitado no cadastro antes de criar a conta: tira espaços, recusa o que não é e-mail
// (sem @, sem ponto no domínio, com espaço no meio) e pega os erros de digitação mais comuns
// (gmail.vom, gmial.com, hotmal.com, .con), sugerindo o certo. Sem isso, a conta nascia com um e-mail que
// não recebe nada, e a pessoa não conseguia usar "Esqueci minha senha".
public static class EmailDoCadastro
{
    private static readonly string[] Grandes = { "gmail.com", "hotmail.com", "outlook.com", "yahoo.com", "icloud.com" };

    // Domínios de verdade que ficam a 1 ou 2 letras dos grandes: nunca tratar como erro de digitação.
    private static readonly HashSet<string> Conhecidos = new(StringComparer.OrdinalIgnoreCase)
    {
        "gmail.com", "hotmail.com", "outlook.com", "yahoo.com", "icloud.com",
        "hotmail.com.br", "outlook.com.br", "yahoo.com.br", "live.com", "msn.com", "mail.com", "email.com",
        "gmx.com", "ymail.com", "me.com", "mac.com", "uol.com.br", "bol.com.br", "terra.com.br", "ig.com.br",
    };

    private static readonly string[] FinaisErrados = { ".con", ".vom", ".cpm", ".comm", ".coom", ".cim", ".xom", ".con.br", ".vom.br" };

    public static string Limpar(string? email) => (email ?? "").Trim();

    // Devolve a mensagem de erro (em português simples) ou null quando o e-mail serve.
    public static string? Validar(string email)
    {
        const string invalido = "Confira o e-mail: ele precisa ser como nome@gmail.com.";
        if (email.Length is < 6 or > 254 || email.Any(char.IsWhiteSpace))
            return invalido;

        var arroba = email.IndexOf('@');
        if (arroba <= 0 || arroba != email.LastIndexOf('@'))
            return invalido;

        var dominio = email[(arroba + 1)..].ToLowerInvariant();
        var partes = dominio.Split('.');
        if (partes.Length < 2 || partes.Any(p => p.Length == 0) || partes[^1].Length < 2 || !partes[^1].All(char.IsLetter))
            return invalido;

        try
        {
            if (new MailAddress(email).Address != email)
                return invalido;
        }
        catch (FormatException)
        {
            return invalido;
        }

        if (Sugestao(email[..arroba], dominio) is { } certo)
            return $"Confira o e-mail: você quis dizer {certo}?";

        return null;
    }

    private static string? Sugestao(string usuario, string dominio)
    {
        if (Conhecidos.Contains(dominio))
            return null;

        foreach (var final in FinaisErrados)
        {
            if (dominio.EndsWith(final, StringComparison.Ordinal))
            {
                var semFinal = dominio[..^final.Length];
                var certoFinal = final.EndsWith(".br", StringComparison.Ordinal) ? ".com.br" : ".com";
                var corrigido = semFinal + certoFinal;
                var grande = Grandes.FirstOrDefault(g => Distancia(corrigido, g) <= 2);
                return $"{usuario}@{grande ?? corrigido}";
            }
        }

        var parecido = Grandes.FirstOrDefault(g => Distancia(dominio, g) is > 0 and <= 2);
        return parecido is null ? null : $"{usuario}@{parecido}";
    }

    private static int Distancia(string a, string b)
    {
        var d = new int[a.Length + 1, b.Length + 1];
        for (var i = 0; i <= a.Length; i++) d[i, 0] = i;
        for (var j = 0; j <= b.Length; j++) d[0, j] = j;
        for (var i = 1; i <= a.Length; i++)
            for (var j = 1; j <= b.Length; j++)
                d[i, j] = Math.Min(Math.Min(d[i - 1, j] + 1, d[i, j - 1] + 1), d[i - 1, j - 1] + (a[i - 1] == b[j - 1] ? 0 : 1));
        return d[a.Length, b.Length];
    }
}
