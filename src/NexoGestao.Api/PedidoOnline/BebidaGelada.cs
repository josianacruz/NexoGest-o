using System.Globalization;
using System.Text;
using NexoGestao.Api.Produtos;

namespace NexoGestao.Api.PedidoOnline;

// Depósito: em quais produtos o cliente escolhe "gelada" ou "natural" no pedido pelo site.
// A dona pode ligar ou desligar em cada produto (Produtos > editar). Sem escolha dela, o depósito liga sozinho
// nas bebidas que costumam ir geladas (cerveja, refri, água, energético...) e deixa de fora gelo, destilado e petisco.
public static class BebidaGelada
{
    private static readonly string[] Sim =
    {
        "cerveja", "refri", "refrigerante", "agua", "energetico", "suco", "chopp", "chope", "long neck", "longneck",
        "lata", "latao", "isotonico", "tonica", "h2oh", "ice", "skol", "brahma", "heineken", "budweiser", "antarctica",
        "itaipava", "amstel", "corona", "stella", "spaten", "original", "eisenbahn", "devassa", "coca", "guarana",
        "fanta", "sprite", "pepsi", "schweppes", "monster", "red bull", "redbull", "gatorade", "powerade", "vinho branco",
        "espumante", "cooler", "beats", "smirnoff ice", "drink pronto",
    };

    // Mesmo com "lata" ou "cerveja" no nome, não é bebida para gelar.
    private static readonly string[] Nao = { "gelo", "carvao", "cigarro", "copo", "isqueiro", "seda", "salgadinho", "amendoim" };

    public static bool Sugere(string? nome, string? categoria)
    {
        var texto = $" {SemAcento(nome)} {SemAcento(categoria)} ";
        if (Nao.Any(n => texto.Contains(" " + n)))
            return false;
        // Começo de palavra: "ice" não pega "juice".
        return Sim.Any(s => texto.Contains(" " + s));
    }

    // Vale para o produto? A escolha da dona manda; sem escolha, só o depósito liga pelo nome.
    public static bool Escolhe(bool deposito, string? atributosJson, string? nome, string? categoria)
    {
        var marcado = AtributosProdutoRegras.Ler(atributosJson)?.Gelada;
        if (marcado is not null)
            return marcado.Value;
        return deposito && Sugere(nome, categoria);
    }

    // "Heineken 600ml (gelada)": o que a loja, o motoboy e o cliente leem em todas as telas.
    public static string NomeComEscolha(string nome, bool? gelada) =>
        gelada switch { true => $"{nome} (gelada)", false => $"{nome} (natural)", _ => nome };

    private static string SemAcento(string? t)
    {
        if (string.IsNullOrWhiteSpace(t)) return "";
        var d = t.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(d.Length);
        foreach (var c in d)
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
                sb.Append(char.ToLowerInvariant(c));
        return sb.ToString();
    }
}
