namespace NexoGestao.Api.Produtos;

// A foto do produto fica no próprio cadastro (texto data:image/... já reduzido pelo site, até ~380 KB) ou é um link
// https. Foto enorme (houve uma de 4 MB) deixa a lista de produtos lenta no celular para sempre; texto que não é
// imagem não tem por que ser guardado.
public static class FotoDoProduto
{
    public const int MaximoCaracteres = 700_000; // ~500 KB de imagem

    public static string? Validar(string? foto)
    {
        if (string.IsNullOrEmpty(foto))
            return null;
        if (foto.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase))
            return foto.Length <= MaximoCaracteres ? null : "A foto está grande demais. Escolha a foto de novo pela galeria do sistema, que ela é reduzida sozinha.";
        if ((foto.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || foto.StartsWith("http://", StringComparison.OrdinalIgnoreCase)) && foto.Length <= 2000 && !foto.Any(char.IsWhiteSpace))
            return null;
        return "Essa foto não é uma imagem válida. Escolha outra foto.";
    }
}
