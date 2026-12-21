namespace NexoGestao.Api.Produtos;

// Frase curta do produto ("Uma mensagem especial para quem você ama"): aparece embaixo do nome no Story e no link.
public static class FraseDoProduto
{
    public const int Maximo = 100;

    // Tira espaços das pontas e corta no tamanho máximo. Vazio vira nulo (sem frase).
    public static string? Limpar(string? frase)
    {
        var t = frase?.Trim();
        if (string.IsNullOrEmpty(t))
            return null;
        return t.Length > Maximo ? t[..Maximo].TrimEnd() : t;
    }
}
