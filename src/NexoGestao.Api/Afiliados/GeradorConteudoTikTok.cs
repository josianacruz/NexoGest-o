using System.Globalization;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Afiliados;

public record NichoTikTok(string Nome, string Cenario, string Acao, string Hashtags);

// O que a afiliada preenche para o roteiro (todos opcionais).
public record CamposRoteiro(string? OQueE, string? ParaQuem, string? Problema, string? Beneficio, string? Oferta)
{
    public static CamposRoteiro De(ProdutoAfiliado p) => new(p.OQueE, p.ParaQuem, p.Problema, p.Beneficio, p.Oferta);
}

public record EstiloGancho(string Chave, string Nome, bool Disponivel, string? FaltaPreencher);

public record SugestaoRoteiro(string Estilo, string Gancho, string Desenvolvimento, string Cta);

public record ConteudoTikTok(
    string Gancho,
    string Desenvolvimento,
    string Cta,
    bool Editado,
    string Prompt,
    string Legenda,
    string Hashtags,
    List<string> Avisos,
    CamposRoteiro Campos,
    List<EstiloGancho> Estilos,
    SugestaoRoteiro Sugestao);

// Roteiro de vídeo curto do TikTok Shop em 3 partes, do jeito que os vídeos que vendem fazem:
//  1. Gancho (0 a 3 s): para o dedo com uma dor, um benefício, prova de venda ou o público. Nunca o título do anúncio
//     ("Blusinha 1 unidade") nem uma lista de características.
//  2. Desenvolvimento (3 a 8 s): o benefício em palavras de gente.
//  3. CTA (8 a 10 s): aponta para o produto vinculado (carrinho laranja), sem escassez inventada.
// Tudo num prompt só de 10 segundos (o Flow gera de 3 a 10 s sem plano pago, no Omni Flash).
// Nunca fala o preço: ele muda no TikTok e o vídeo fica errado. Quem quiser ver o preço vai no carrinho laranja.
// As características do anúncio vão para a descrição visual do prompt, para a IA desenhar o produto certo, e não para a fala.
public static class GeradorConteudoTikTok
{
    public const int Segundos = 10;
    public const int MaxPalavras = 30; // ~10 s de fala animada em português

    public static readonly NichoTikTok[] Nichos =
    {
        new("Moda feminina", "Bright bedroom with a full-length mirror, natural daylight", "wearing the product from the reference image", "#modafeminina #look #achadinhosdamoda"),
        new("Beleza e cuidados", "Clean bathroom vanity with soft warm light", "holding the product from the reference image next to her face", "#beleza #skincare #autocuidado"),
        new("Casa e cozinha", "Clean, modern home kitchen in daylight", "using the product from the reference image on the counter", "#casa #cozinha #organizacao"),
        new("Fitness", "Small home workout corner with a yoga mat", "using the product from the reference image", "#fitness #treino #vidasaudavel"),
        new("Acessórios", "Vanity table by a window with natural light", "wearing the product from the reference image", "#acessorios #bijuterias #estilo"),
        new("Infantil", "Colorful, tidy kids' room, no children in the scene", "a mother holding the product from the reference image", "#maternidade #infantil #maedemenino"),
        new("Pet", "Cozy living room with a friendly dog nearby", "showing the product from the reference image to the dog", "#pet #cachorro #petlovers"),
        new("Eletrônicos", "Tidy desk with a laptop and soft lamp light", "using the product from the reference image", "#tecnologia #gadgets #achadinhostech"),
        new("Outros", "Bright, cozy living room in daylight", "using the product from the reference image", "#achadinhos #utilidades"),
    };

    public static string NormalizarNicho(string? nicho) =>
        Nichos.FirstOrDefault(n => string.Equals(n.Nome, nicho?.Trim(), StringComparison.OrdinalIgnoreCase))?.Nome ?? "Outros";

    private static readonly string[] PalavrasArriscadas =
    {
        "emagrec", "queima gordura", "secar barriga", "cura", "trata ", "tratamento", "remédio", "milagr",
        "garantid", "100%", "sem efeito colateral", "clareia mancha", "acaba com", "definitivo", "últimas unidades", "só hoje",
    };

    private static readonly CultureInfo PtBr = new("pt-BR");

    // Ordem = ordem dos botões na tela.
    public static List<EstiloGancho> Estilos(ProdutoAfiliado p, CamposRoteiro c) => new()
    {
        new("dor", "Dor", Tem(c.Problema), Tem(c.Problema) ? null : "o problema que ele resolve"),
        new("beneficio", "Benefício", Tem(c.Beneficio), Tem(c.Beneficio) ? null : "o principal benefício"),
        new("prova", "Mais vendido", p.Vendas is >= 100, p.Vendas is >= 100 ? null : "as vendas (100 ou mais)"),
        new("publico", "Para quem", Tem(c.ParaQuem), Tem(c.ParaQuem) ? null : "para quem é"),
    };

    public static SugestaoRoteiro Sugerir(ProdutoAfiliado p, CamposRoteiro c, string? estilo)
    {
        var estilos = Estilos(p, c);
        var escolhido = estilos.FirstOrDefault(e => e.Chave == estilo && e.Disponivel) ?? estilos.FirstOrDefault(e => e.Disponivel);
        var chave = escolhido?.Chave ?? "generico";

        var oque = Limpar(c.OQueE);              // "essa regata básica de suplex"
        var oqueOuIsso = oque ?? "isso aqui";

        var gancho = chave switch
        {
            "dor" => $"Cansada de {Minuscula(Limpar(c.Problema)!)}? Então olha {oqueOuIsso}.",
            "beneficio" => oque is null ? $"Achei uma coisa que {Minuscula(Limpar(c.Beneficio)!)}." : $"Achei {oque} que {Minuscula(Limpar(c.Beneficio)!)}.",
            "prova" => $"{Maiuscula(oque ?? "Isso aqui")} já vendeu {Vendas(p.Vendas!.Value)}, e eu entendi o porquê.",
            "publico" => $"Se você {Minuscula(Limpar(c.ParaQuem)!)}, para tudo e olha {oqueOuIsso}.",
            _ => $"Olha o que eu achei no TikTok Shop.",
        };

        var cta = chave switch
        {
            "dor" or "publico" => "O link tá no carrinho laranja.",
            "prova" => "Confere o preço no carrinho laranja.",
            _ => "Corre no carrinho laranja.",
        };

        // Desenvolvimento: o benefício (se o gancho não foi ele) e a oferta, sem passar de ~10 s com gancho e CTA.
        var partes = new List<string>();
        if (Tem(c.Beneficio) && chave != "beneficio")
            partes.Add(Frase(c.Beneficio!));
        else if (Tem(c.Problema) && chave != "dor")
            partes.Add($"Chega de {Minuscula(Limpar(c.Problema)!)}.");
        if (Tem(c.Oferta))
            partes.Add(Frase(c.Oferta!));
        if (partes.Count == 0)
            partes.Add("Repara no acabamento de perto.");

        if (Palavras($"{gancho} {string.Join(' ', partes)} {cta}") > MaxPalavras)
            cta = "Link no carrinho laranja."; // CTA curto para caber nos 10 s
        while (partes.Count > 1 && Palavras($"{gancho} {string.Join(' ', partes)} {cta}") > MaxPalavras)
            partes.RemoveAt(partes.Count - 1);

        return new SugestaoRoteiro(chave, gancho, string.Join(' ', partes), cta);
    }

    public static ConteudoTikTok Gerar(ProdutoAfiliado p, string? estilo = null)
    {
        var dela = CamposRoteiro.De(p);
        var campos = AutoRoteiro.Completar(p, dela);
        var sugestao = Sugerir(p, campos, estilo);
        var editado = Tem(p.RoteiroGancho) || Tem(p.RoteiroDesenvolvimento) || Tem(p.RoteiroCta);
        // O que ela escreveu vai como está (só tira espaços sobrando), pontuação dela incluída.
        var gancho = ComoEscreveu(p.RoteiroGancho) ?? sugestao.Gancho;
        var desenvolvimento = ComoEscreveu(p.RoteiroDesenvolvimento) ?? sugestao.Desenvolvimento;
        var cta = ComoEscreveu(p.RoteiroCta) ?? sugestao.Cta;

        var nicho = Nichos.First(n => n.Nome == NormalizarNicho(p.Nicho));
        var detalhes = Pontos(p.Caracteristicas);
        var produtoVisual = detalhes.Count > 0
            ? $"Product details to keep exactly as in the reference image: {string.Join(", ", detalhes)}."
            : "Keep the product exactly as in the reference image.";
        var fala = $"{gancho} {desenvolvimento} {cta}";

        var prompt =
            $"Vertical 9:16 video, {Segundos} seconds, one continuous shot. {nicho.Cenario}. A Brazilian woman in her late 20s, {nicho.Acao}. " +
            $"{produtoVisual} Do not change the product's shape, colors, print or details, and do not add anything to it. " +
            "0-3 s: she looks straight at the camera and says the first sentence with energy, as if telling a friend. " +
            "3-8 s: she shows the product up close and in use, turning it slowly so the details are visible. " +
            "8-10 s: she smiles and points down toward the bottom of the screen. " +
            $"She speaks Brazilian Portuguese the whole time, natural and warm, and says exactly: \"{fala}\" " +
            "Realistic smartphone UGC style, slight handheld shake. No on-screen text, no subtitles, no logos, no music, no prices.";

        var legendaBase = Tem(campos.Beneficio) ? Frase(campos.Beneficio!).TrimEnd('.') : Maiuscula(Limpar(campos.OQueE) ?? "Achadinho do dia");
        var legenda = $"{legendaBase} 🧡 Link no carrinho laranja!";
        var hashtags = $"#tiktokshop #achadinhos #achadosdotiktok {nicho.Hashtags}";

        var avisos = new List<string>();
        if (!Tem(dela.OQueE) || !Tem(dela.Problema) || !Tem(dela.Beneficio))
            avisos.Add("Preenchi sozinho pelo nome do anúncio. Confira se o problema e o benefício combinam com o produto antes de postar.");
        avisos.Add("Na hora de postar, marque o vídeo como conteúdo feito com IA.");
        avisos.Add("No Flow, escolha o Omni Flash, 10 segundos e mande a foto do produto junto. Sem plano pago, o de 360p gasta menos crédito.");
        avisos.Add("Confira se o produto no vídeo está igual ao real (cor, formato e detalhes). Se mudou, gere de novo.");
        var textoTodo = $"{gancho} {desenvolvimento} {cta}".ToLowerInvariant() + " ";
        foreach (var palavra in PalavrasArriscadas.Where(w => textoTodo.Contains(w)).Take(3))
            avisos.Add($"O TikTok barra promessa de saúde, resultado garantido ou urgência falsa. Tire \"{palavra.Trim()}\" da fala antes de postar.");
        if (FalaPreco(fala))
            avisos.Add("Tire o preço da fala: ele muda no TikTok e o vídeo fica errado. Quem quiser saber vai no carrinho laranja.");
        if (Palavras(fala) > MaxPalavras)
            avisos.Add("A fala passou de 10 segundos. Encurte o desenvolvimento para a IA não cortar no meio.");

        return new ConteudoTikTok(gancho, desenvolvimento, cta, editado, prompt, legenda, hashtags, avisos, campos, Estilos(p, campos), sugestao);
    }

    public static List<string> Pontos(string? caracteristicas) =>
        (caracteristicas ?? "")
            .Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(l => l.TrimStart('-', '•', '*', ' ').TrimEnd('.', ';', ',').Trim())
            .Where(l => l.Length > 0)
            .Take(6)
            .ToList();

    private static bool Tem(string? s) => !string.IsNullOrWhiteSpace(s);

    // "R$ 19", "19,90", "19 reais", "por 19".
    public static bool FalaPreco(string texto) =>
        System.Text.RegularExpressions.Regex.IsMatch(texto, @"R\$|\d+[.,]\d{2}\b|\d+\s*(reais|real|conto)\b|\bpor\s+\d", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

    private static string? Limpar(string? s)
    {
        if (string.IsNullOrWhiteSpace(s)) return null;
        return string.Join(' ', s.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).Trim().TrimEnd('.', '!', '?', ';', ',');
    }

    private static string? ComoEscreveu(string? s) =>
        string.IsNullOrWhiteSpace(s) ? null : string.Join(' ', s.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    private static string Frase(string s) => Maiuscula(Limpar(s)!) + ".";

    private static int Palavras(string texto) => texto.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length;

    private static string Maiuscula(string s) => s.Length == 0 ? s : char.ToUpper(s[0], PtBr) + s[1..];

    // Só a 1ª letra (mantém siglas e nomes do meio como ela escreveu).
    private static string Minuscula(string s) => s.Length > 1 && char.IsUpper(s[1]) ? s : (s.Length == 0 ? s : char.ToLower(s[0], PtBr) + s[1..]);

    // Arredonda para baixo, para a fala nunca dizer mais do que o número real: 3.800 vira "mais de 3 mil".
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
