using System.Globalization;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Afiliados;

public record NichoTikTok(string Nome, string Cenario, string Acao, string Hashtags);

public record ConteudoTikTok(
    int Versao,
    int TotalVersoes,
    string Gancho,
    string Desenvolvimento,
    string Cta,
    string FalaCenaA,
    string FalaCenaB,
    string PromptCenaA,
    string PromptCenaB,
    string Legenda,
    string Hashtags,
    List<string> Avisos);

// Monta o roteiro de um vídeo curto do TikTok Shop (gancho, desenvolvimento e chamada para o carrinho) e os dois
// prompts de 8 segundos prontos para colar no Flow (Veo), com a foto do produto como referência.
// Regras: a fala só usa o que a afiliada cadastrou (nome, preço, vendas, pontos do anúncio); nunca inventa medida,
// desconto, depoimento ou "últimas unidades". Tudo é montado na hora, sem IA paga e sem guardar nada.
public static class GeradorConteudoTikTok
{
    public const int TotalVersoes = 4;
    private const int MaxPalavrasPorCena = 22; // ~8 s de fala em português

    public static readonly NichoTikTok[] Nichos =
    {
        new("Moda feminina", "Bright bedroom with a full-length mirror, natural daylight", "wearing the product from the reference image, turns from the mirror to the camera", "#modafeminina #look #achadinhosdamoda"),
        new("Beleza e cuidados", "Clean bathroom vanity with soft warm light", "holding the product from the reference image next to her face", "#beleza #skincare #autocuidado"),
        new("Casa e cozinha", "Clean, modern home kitchen in daylight", "holding the product from the reference image over the counter", "#casa #cozinha #organizacao"),
        new("Fitness", "Small home workout corner with a yoga mat", "holding the product from the reference image", "#fitness #treino #vidasaudavel"),
        new("Acessórios", "Vanity table by a window with natural light", "holding the product from the reference image close to the camera", "#acessorios #bijuterias #estilo"),
        new("Infantil", "Colorful, tidy kids' room, no children in the scene", "a mother holding the product from the reference image", "#maternidade #infantil #maedemenino"),
        new("Pet", "Cozy living room with a friendly dog nearby", "showing the product from the reference image to the dog and then to the camera", "#pet #cachorro #petlovers"),
        new("Eletrônicos", "Tidy desk with a laptop and soft lamp light", "holding the product from the reference image", "#tecnologia #gadgets #achadinhostech"),
        new("Outros", "Bright, cozy living room in daylight", "holding the product from the reference image", "#achadinhos #utilidades"),
    };

    public static string NormalizarNicho(string? nicho) =>
        Nichos.FirstOrDefault(n => string.Equals(n.Nome, nicho?.Trim(), StringComparison.OrdinalIgnoreCase))?.Nome ?? "Outros";

    // Palavras que o TikTok costuma barrar em anúncio de produto (promessa de saúde ou de resultado garantido).
    private static readonly string[] PalavrasArriscadas =
    {
        "emagrec", "queima gordura", "secar barriga", "cura", "trata ", "tratamento", "remédio", "milagr",
        "garantid", "100%", "sem efeito colateral", "clareia mancha", "acaba com", "definitivo",
    };

    private static readonly CultureInfo PtBr = new("pt-BR");

    public static ConteudoTikTok Gerar(ProdutoAfiliado p, int versao)
    {
        versao = ((versao % TotalVersoes) + TotalVersoes) % TotalVersoes;
        var nicho = Nichos.First(n => n.Nome == NormalizarNicho(p.Nicho));
        var nome = NomeCurto(p.Nome);
        var pontos = Pontos(p.Caracteristicas);
        var temVendas = p.Vendas is > 0;
        var preco = p.Preco is > 0 ? p.Preco.Value.ToString("C", PtBr).Replace("\u00A0", " ") : null;

        // Sem "esse/essa": o sistema não sabe se o nome do produto é masculino ou feminino.
        var gancho = versao switch
        {
            0 when temVendas => $"{Maiuscula(nome)} com {Vendas(p.Vendas!.Value)} vendas no TikTok Shop. Olha o porquê.",
            0 => $"Olha o que eu achei no TikTok Shop: {nome}.",
            1 when preco is not null => $"{Maiuscula(nome)} por {preco}? Eu precisava te mostrar.",
            1 => $"Para tudo e olha isso: {nome}.",
            2 => $"Se você ainda não viu {nome} no TikTok Shop, precisa ver isso.",
            _ when pontos.Count > 0 => $"Repara nesse detalhe: {pontos[0]}.",
            _ => $"Olha de perto: {nome}.",
        };

        var cta = versao switch
        {
            0 => "Clica no carrinho laranja e confere o preço de hoje.",
            1 => "Toca no carrinho laranja aqui embaixo e garante o seu.",
            2 => "Tá no carrinho laranja, corre lá conferir.",
            _ => "Clica no carrinho laranja e escolhe o seu.",
        };

        // Na versão 3 o 1º ponto já foi para o gancho; os outros vão para o desenvolvimento.
        var pontosDoMeio = versao == 3 && pontos.Count > 0 ? pontos.Skip(1).ToList() : pontos;
        var desenvolvimento = MontarDesenvolvimento(pontosDoMeio, MaxPalavrasPorCena - Palavras(cta));

        var falaA = gancho;
        var falaB = $"{desenvolvimento} {cta}";

        var promptA =
            $"Vertical 9:16 video, 8 seconds. {nicho.Cenario}. A Brazilian woman in her late 20s, {nicho.Acao} " +
            "(match the reference image exactly: same shape, colors, print and details; do not change or add anything to the product). " +
            $"She looks at the camera and says in Brazilian Portuguese, cheerful and direct: \"{falaA}\" " +
            "Realistic smartphone UGC style, slight handheld shake. No on-screen text, no subtitles, no logos, no music.";
        var promptB =
            $"Vertical 9:16 video, 8 seconds. Same setting and same woman as the previous scene. She shows the product from the reference image up close, " +
            "turning it slowly so the details are visible (match the reference image exactly; do not change the product). " +
            $"She says in Brazilian Portuguese, warm and confident: \"{falaB}\" At the end she points down toward the bottom of the screen. " +
            "Realistic smartphone UGC style. No on-screen text, no subtitles, no logos, no music.";

        var legenda = pontos.Count > 0
            ? $"{Maiuscula(nome)}: {pontos[0]} 🧡 Confere no carrinho laranja!"
            : $"{Maiuscula(nome)} 🧡 Confere no carrinho laranja!";
        var hashtags = $"#tiktokshop #achadinhos #achadosdotiktok {nicho.Hashtags}";

        var avisos = new List<string>
        {
            "Na hora de postar, marque o vídeo como conteúdo feito com IA.",
            "No Flow, use a opção que aceita imagem e mande a foto do produto junto. Gere a cena A e a B e junte no CapCut.",
            "Confira se o produto no vídeo está igual ao real (cor, formato e detalhes). Se mudou, gere de novo.",
        };
        if (pontos.Count == 0)
            avisos.Add("Sem os pontos do anúncio, a fala fica genérica. Cadastre 2 ou 3 pontos que o anúncio mostra.");
        var textoTodo = $"{p.Nome} {p.Caracteristicas}".ToLowerInvariant() + " ";
        foreach (var palavra in PalavrasArriscadas.Where(w => textoTodo.Contains(w)).Take(3))
            avisos.Add($"O TikTok barra promessa de saúde ou resultado garantido. Tire \"{palavra.Trim()}\" da fala antes de postar.");

        return new ConteudoTikTok(versao, TotalVersoes, gancho, desenvolvimento, cta, falaA, falaB, promptA, promptB, legenda, hashtags, avisos);
    }

    // Nome dos anúncios do TikTok costuma ser enorme ("Calça Jeans Wide Leg Feminina Cintura Alta Lavagem Clara...").
    // Na fala vão as 4 primeiras palavras, em minúsculas (exceto siglas).
    public static string NomeCurto(string nome)
    {
        var palavras = nome.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(w => w.Trim(',', '.', '|', '-', '/', '!', '[', ']', '(', ')'))
            .Where(w => w.Length > 0)
            .Take(4)
            .Select(w => w.Length > 1 && w.All(c => !char.IsLetter(c) || char.IsUpper(c)) && w.Length <= 4 ? w : w.ToLower(PtBr));
        var curto = string.Join(' ', palavras);
        return curto.Length == 0 ? "produto" : curto;
    }

    public static List<string> Pontos(string? caracteristicas) =>
        (caracteristicas ?? "")
            .Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(l => l.TrimStart('-', '•', '*', ' ').TrimEnd('.', ';', ',').Trim())
            .Where(l => l.Length > 0)
            .Select(l => char.ToLower(l[0], PtBr) + l[1..])
            .Take(5)
            .ToList();

    private static string MontarDesenvolvimento(List<string> pontos, int maxPalavras)
    {
        var usados = new List<string>();
        foreach (var ponto in pontos.Take(3))
        {
            var tentativa = Juntar(usados.Append(ponto).ToList());
            if (Palavras($"Tem {tentativa}.") > maxPalavras)
                break;
            usados.Add(ponto);
        }
        return usados.Count == 0 ? "Repara nos detalhes de perto." : $"Tem {Juntar(usados)}.";
    }

    private static string Juntar(List<string> itens) => itens.Count switch
    {
        0 => "",
        1 => itens[0],
        _ => string.Join(", ", itens.Take(itens.Count - 1)) + " e " + itens[^1],
    };

    private static int Palavras(string texto) => texto.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length;

    private static string Maiuscula(string s) => s.Length == 0 ? s : char.ToUpper(s[0], PtBr) + s[1..];

    // Arredonda para baixo, para a fala nunca dizer mais do que o número real: 1.450 vira "mais de 1 mil".
    public static string Vendas(int n)
    {
        var (base_, texto) = n switch
        {
            >= 2_000_000 => (n / 1_000_000 * 1_000_000, $"{n / 1_000_000} milhões"),
            >= 1_000_000 => (1_000_000, "1 milhão"),
            >= 1000 => (n / 1000 * 1000, $"{n / 1000} mil"),
            >= 100 => (n / 100 * 100, $"{n / 100 * 100}"),
            _ => (n, $"{n}"),
        };
        return base_ < n ? $"mais de {texto}" : texto;
    }
}
