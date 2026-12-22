using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace NexoGestao.Api.Shared;

// Regras de cada tipo de campo, iguais em todas as telas (o site tem as mesmas em lib/campos.ts):
// - nome de pessoa: só letras (com acento), espaço, hífen, apóstrofo e ponto. Nada de número nem símbolo.
// - nome de coisa (produto, serviço, loja, categoria, comanda): letras, números e a pontuação comum de nome de
//   produto ("Coca-Cola 2 L", "X-Burguer (duplo)", "Kit 3/4", "50% off", "Café ☕"). Sem < > { } [ ] \ ^ ~ ` = ;.
// - telefone: com DDD; e-mail: formato nome@dominio.com.
// - CPF e CNPJ: dígitos verificadores conferidos (campo opcional no cadastro de clientes).
public static partial class Campos
{
    public const int MaxNomePessoa = 80;
    public const decimal ValorMaximo = 1_000_000m;
    public const int QuantidadeMaxima = 1_000_000;
    // Numa venda ou comanda: mais que isso numa linha é dedo escorregando ("1000" em vez de "10").
    public const int QuantidadeMaximaPorLinha = 9_999;

    [GeneratedRegex(@"^[\p{L}][\p{L}\p{M} .'’\-]*$")]
    private static partial Regex RegexNomePessoa();

    [GeneratedRegex(@"^[\p{L}\p{M}\p{N}\p{So}\p{Cs}\u200D\uFE0F .,'’""\-–/()&+%!?:#ºª°*@$|]*$")]
    private static partial Regex RegexNomeItem();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Espacos();

    public static string Limpar(string? texto) => Espacos().Replace((texto ?? "").Trim(), " ").Normalize(NormalizationForm.FormC);

    // Devolve a mensagem de erro, ou null quando está certo. "rotulo" entra na mensagem ("o nome", "o seu nome").
    public static string? NomeDePessoa(string? texto, string rotulo = "o nome")
    {
        var t = Limpar(texto);
        if (t.Length == 0)
            return $"Escreva {rotulo}.";
        if (t.Length < 2)
            return $"Escreva {rotulo} completo.";
        if (t.Length > MaxNomePessoa)
            return $"{Primeira(rotulo)} pode ter até {MaxNomePessoa} letras.";
        if (!RegexNomePessoa().IsMatch(t))
            return $"Escreva {rotulo} só com letras (pode ter acento, espaço e hífen), sem números nem símbolos.";
        return null;
    }

    // Nome de produto, serviço, loja, categoria, comanda. "barra" libera o | que separa nome e frase da loja.
    public static string? NomeDeItem(string? texto, string rotulo, int max, bool obrigatorio = true, bool barra = false)
    {
        var t = Limpar(texto);
        if (t.Length == 0)
            return obrigatorio ? $"Escreva {rotulo}." : null;
        if (t.Length > max)
            return $"{Primeira(rotulo)} pode ter até {max} letras.";
        if (!RegexNomeItem().IsMatch(t) || (!barra && t.Contains('|')))
            return $"{Primeira(rotulo)} tem um símbolo que não pode. Use letras, números e pontuação simples (- / ( ) , . % +).";
        return null;
    }

    public static string? TelefoneOpcional(string? texto)
    {
        if (string.IsNullOrWhiteSpace(texto))
            return null;
        if (texto.Any(c => char.IsLetter(c)))
            return "O telefone só pode ter números.";
        return WhatsAppUtil.Normalizar(texto) is null ? "Escreva o telefone com DDD, por exemplo (16) 99999-9999." : null;
    }

    public static string? EmailOpcional(string? texto)
    {
        if (string.IsNullOrWhiteSpace(texto))
            return null;
        var t = texto.Trim();
        var arroba = t.IndexOf('@');
        var ok = t.Length <= 254 && !t.Any(char.IsWhiteSpace) && arroba > 0 && arroba == t.LastIndexOf('@')
                 && t[(arroba + 1)..].Split('.') is { Length: >= 2 } partes && partes.All(p => p.Length > 0) && partes[^1].Length >= 2;
        return ok ? null : "Confira o e-mail: ele precisa ser como nome@gmail.com.";
    }

    // Valor em reais no jeito brasileiro (1.234,50). O servidor roda sem idioma definido e escreveria 1234.50.
    public static string Reais(decimal valor) => valor.ToString("N2", CultureInfo.GetCultureInfo("pt-BR"));

    public static string SoDigitos(string? texto) => new((texto ?? "").Where(char.IsAsciiDigit).ToArray());

    // CPF (11 números) ou CNPJ (14), com ou sem pontos. Vazio é aceito. Devolve a mensagem de erro, ou null se está certo.
    public static string? DocumentoOpcional(string? texto)
    {
        if (string.IsNullOrWhiteSpace(texto))
            return null;
        if (texto.Any(c => !char.IsAsciiDigit(c) && c is not ('.' or '-' or '/' or ' ')))
            return "Use só números no CPF ou CNPJ.";
        var d = SoDigitos(texto);
        return d.Length switch
        {
            11 => CpfValido(d) ? null : "Confira o CPF: algum número está errado.",
            14 => CnpjValido(d) ? null : "Confira o CNPJ: algum número está errado.",
            _ => "O CPF tem 11 números e o CNPJ tem 14. Confira o que foi digitado.",
        };
    }

    public static string? Valor(decimal valor, string rotulo)
    {
        if (valor < 0)
            return $"{Primeira(rotulo)} não pode ser menor que zero.";
        if (valor > ValorMaximo)
            return $"Confira {rotulo}: o número ficou alto demais.";
        return null;
    }

    public static string? Quantidade(int quantidade, string rotulo, bool podeZero = true)
    {
        if (quantidade < 0 || (!podeZero && quantidade == 0))
            return podeZero ? $"{Primeira(rotulo)} não pode ser menor que zero." : $"{Primeira(rotulo)} precisa ser maior que zero.";
        if (quantidade > QuantidadeMaxima)
            return $"Confira {rotulo}: o número ficou alto demais.";
        return null;
    }

    public static bool CpfValido(string? texto)
    {
        var d = new string((texto ?? "").Where(char.IsDigit).ToArray());
        if (d.Length != 11 || d.Distinct().Count() == 1)
            return false;
        int Digito(int n)
        {
            var soma = 0;
            for (var i = 0; i < n; i++) soma += (d[i] - '0') * (n + 1 - i);
            var r = soma % 11;
            return r < 2 ? 0 : 11 - r;
        }
        return Digito(9) == d[9] - '0' && Digito(10) == d[10] - '0';
    }

    public static bool CnpjValido(string? texto)
    {
        var d = new string((texto ?? "").Where(char.IsDigit).ToArray());
        if (d.Length != 14 || d.Distinct().Count() == 1)
            return false;
        int Digito(int n)
        {
            int[] pesos = n == 12 ? new[] { 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2 } : new[] { 6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2 };
            var soma = 0;
            for (var i = 0; i < n; i++) soma += (d[i] - '0') * pesos[i];
            var r = soma % 11;
            return r < 2 ? 0 : 11 - r;
        }
        return Digito(12) == d[12] - '0' && Digito(13) == d[13] - '0';
    }

    private static string Primeira(string rotulo) =>
        rotulo.Length == 0 ? rotulo : char.ToUpper(rotulo[0], CultureInfo.GetCultureInfo("pt-BR")) + rotulo[1..];
}
