using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Afiliados;

// Tipo de produto reconhecido pelo nome do anúncio. Falado = como a afiliada falaria ("essa regata").
public record TipoDeProduto(string[] Palavras, string Nicho, string Falado, string ParaQuem, string Problema, string Beneficio);

// Preenche sozinho "o que é, para quem, problema e benefício" a partir do nome do anúncio, das características e do
// nicho, sem IA paga: uma tabela de tipos de produto comuns no TikTok Shop. Só preenche o que a afiliada deixou em branco;
// o que ela escrever sempre vale mais. Os benefícios são de uso ("vai com tudo"), nunca promessa de resultado, e a tela
// avisa para conferir antes de postar.
public static partial class AutoRoteiro
{
    private static readonly TipoDeProduto[] Tipos =
    {
        // Moda
        new(new[] { "regata" }, "Moda feminina", "essa regata", "quer um básico que combina com tudo", "não ter o que vestir no calor", "é leve e vai com tudo"),
        new(new[] { "cropped" }, "Moda feminina", "esse cropped", "ama um look básico que fica arrumado", "look sem graça no dia a dia", "deixa qualquer look mais arrumado"),
        new(new[] { "body" }, "Moda feminina", "esse body", "quer uma peça que não sai do lugar", "blusa que fica saindo da calça", "fica no lugar o dia todo"),
        new(new[] { "blusinha", "blusa", "camiseta", "camisa", "t-shirt", "tshirt", "baby tee", "baby look" }, "Moda feminina", "essa blusinha", "quer um básico que combina com tudo", "abrir o guarda-roupa e não ter o que vestir", "combina com calça, short e saia"),
        new(new[] { "vestido" }, "Moda feminina", "esse vestido", "quer se arrumar sem pensar muito", "perder tempo montando look", "é uma peça só e o look tá pronto"),
        new(new[] { "saia" }, "Moda feminina", "essa saia", "gosta de look feminino e prático", "look sem graça no dia a dia", "combina com blusinha básica e fica lindo"),
        new(new[] { "legging" }, "Fitness", "essa legging", "treina ou gosta de conforto", "legging que fica transparente ou desce no treino", "veste bem e acompanha o movimento"),
        new(new[] { "calça", "calca", "pantalona", "wide leg" }, "Moda feminina", "essa calça", "quer um look bonito e confortável", "calça que aperta e incomoda o dia todo", "é confortável e deixa o look elegante"),
        new(new[] { "short", "bermuda" }, "Moda feminina", "esse short", "quer conforto no calor", "passar calor com roupa pesada", "é fresquinho e combina com tudo"),
        new(new[] { "conjunto" }, "Moda feminina", "esse conjunto", "quer look pronto sem esforço", "perder tempo combinando peça", "já vem combinando e o look tá pronto"),
        new(new[] { "macacão", "macacao", "macaquinho" }, "Moda feminina", "esse macacão", "quer se arrumar com uma peça só", "perder tempo montando look", "é uma peça só e o look tá pronto"),
        new(new[] { "jaqueta", "casaco", "moletom", "blazer", "cardigan", "kimono" }, "Moda feminina", "essa jaqueta", "quer ficar arrumada mesmo no frio", "ficar sem graça com roupa de frio", "esquenta e ainda deixa o look bonito"),
        new(new[] { "pijama", "camisola" }, "Moda feminina", "esse pijama", "ama conforto em casa", "dormir com roupa que incomoda", "é confortável para dormir e ficar em casa"),
        new(new[] { "biquíni", "biquini", "maiô", "maio" }, "Moda feminina", "esse biquíni", "vai pra praia ou piscina", "biquíni que não valoriza o corpo", "valoriza e é lindo nas fotos"),
        new(new[] { "tênis", "tenis" }, "Moda feminina", "esse tênis", "anda muito no dia a dia", "pé cansado no fim do dia", "é confortável e combina com tudo"),
        new(new[] { "sandália", "sandalia", "chinelo", "rasteira", "papete", "tamanco" }, "Moda feminina", "essa sandália", "quer conforto e estilo no calor", "pé doendo com sapato apertado", "é confortável e deixa o pé bonito"),
        new(new[] { "bota", "sapato", "scarpin", "mocassim" }, "Moda feminina", "esse sapato", "quer ficar arrumada sem sofrer", "sapato bonito que machuca", "é bonito e dá para usar o dia todo"),
        new(new[] { "bolsa", "mochila", "necessaire", "carteira" }, "Acessórios", "essa bolsa", "carrega muita coisa no dia a dia", "bolsa bagunçada onde nada cabe", "cabe tudo e deixa o look arrumado"),
        // Acessórios
        new(new[] { "brinco", "argola" }, "Acessórios", "esse brinco", "gosta de um detalhe que deixa o look pronto", "look básico demais", "dá aquele toque que arruma o look"),
        new(new[] { "colar", "corrente", "gargantilha", "choker" }, "Acessórios", "esse colar", "gosta de um detalhe que deixa o look pronto", "look básico demais", "dá aquele toque que arruma o look"),
        new(new[] { "pulseira", "bracelete", "anel", "tornozeleira" }, "Acessórios", "essa pulseira", "ama acessório delicado", "look sem nenhum detalhe", "é delicada e combina com tudo"),
        new(new[] { "relógio", "relogio" }, "Acessórios", "esse relógio", "quer um acessório que combina com tudo", "pulso sem graça", "deixa o look mais elegante"),
        new(new[] { "óculos", "oculos" }, "Acessórios", "esse óculos", "quer estilo no sol", "ficar apertando o olho no sol", "protege do sol e ainda fica estiloso"),
        new(new[] { "presilha", "piranha", "scrunchie", "tiara", "faixa de cabelo", "laço" }, "Acessórios", "essa presilha", "vive de cabelo preso", "cabelo que solta toda hora", "segura o cabelo e ainda fica bonita"),
        new(new[] { "boné", "bone", "chapéu", "chapeu", "cinto" }, "Acessórios", "esse acessório", "gosta de completar o look", "look sem graça", "completa o look na hora"),
        // Beleza
        new(new[] { "sérum", "serum", "hidratante", "creme", "loção", "locao", "óleo", "oleo" }, "Beleza e cuidados", "esse hidratante", "quer uma rotina de cuidados simples", "pele ressecada", "deixa a pele macia"),
        new(new[] { "protetor solar", "filtro solar" }, "Beleza e cuidados", "esse protetor solar", "não quer pular o protetor", "protetor que deixa a pele melada", "tem toque leve na pele"),
        new(new[] { "base", "corretivo", "pó compacto", "po compacto", "blush", "iluminador", "paleta" }, "Beleza e cuidados", "essa maquiagem", "gosta de make rápida", "make que demora demais", "deixa a make pronta em minutos"),
        new(new[] { "batom", "gloss", "lip", "tint" }, "Beleza e cuidados", "esse batom", "ama boca com cor", "batom que sai rapidinho", "dá cor e deixa a boca bonita"),
        new(new[] { "máscara de cílios", "mascara de cilios", "rímel", "rimel", "cílios", "cilios", "delineador" }, "Beleza e cuidados", "essa máscara de cílios", "ama olhar marcante", "cílios sem volume", "deixa o olhar mais marcante"),
        new(new[] { "perfume", "body splash", "colônia", "colonia", "desodorante" }, "Beleza e cuidados", "esse perfume", "ama ficar cheirosa", "perfume que some em minutos", "deixa aquele cheirinho gostoso"),
        new(new[] { "shampoo", "condicionador", "máscara capilar", "mascara capilar", "leave-in", "leave in", "creme de pentear" }, "Beleza e cuidados", "esse cuidado para o cabelo", "quer cabelo bonito com pouco esforço", "cabelo ressecado e cheio de frizz", "deixa o cabelo macio e bonito"),
        new(new[] { "secador", "chapinha", "prancha", "babyliss", "modelador", "escova secadora", "escova rotativa" }, "Beleza e cuidados", "esse aparelho de cabelo", "arruma o cabelo em casa", "demorar horas para arrumar o cabelo", "arruma o cabelo em poucos minutos"),
        new(new[] { "escova de cabelo", "pente", "esponja", "pincel" }, "Beleza e cuidados", "essa escova", "quer facilitar a rotina", "ferramenta que estraga o resultado", "facilita a rotina de beleza"),
        new(new[] { "esmalte", "unha", "manicure", "lixa" }, "Beleza e cuidados", "esse kit de unha", "gosta de fazer a unha em casa", "gastar com salão toda semana", "deixa a unha bonita em casa"),
        // Casa e cozinha
        new(new[] { "organizador", "caixa organizadora", "cesto", "prateleira", "gaveteiro", "porta-temperos", "porta temperos" }, "Casa e cozinha", "esse organizador", "ama casa arrumada", "armário bagunçado onde nada se acha", "deixa tudo no lugar e fácil de achar"),
        new(new[] { "pote", "hermético", "hermetico", "marmita" }, "Casa e cozinha", "esse pote", "gosta de cozinha organizada", "comida estragando na geladeira", "guarda tudo organizado"),
        new(new[] { "garrafa", "térmica", "termica", "copo", "squeeze", "caneca" }, "Casa e cozinha", "essa garrafa", "quer beber mais água no dia a dia", "esquecer a garrafa ou ficar com água quente", "é prática e vai pra todo lado"),
        new(new[] { "panela", "frigideira", "assadeira", "forma de bolo" }, "Casa e cozinha", "essa panela", "cozinha todo dia", "comida grudando no fundo", "facilita na hora de cozinhar e lavar"),
        new(new[] { "air fryer", "airfryer", "fritadeira" }, "Casa e cozinha", "esse item da air fryer", "usa air fryer todo dia", "air fryer suja e difícil de lavar", "deixa a limpeza muito mais fácil"),
        new(new[] { "espátula", "espatula", "utensílio", "utensilio", "faca", "tábua", "tabua", "ralador", "descascador" }, "Casa e cozinha", "esse utensílio", "quer agilizar na cozinha", "perder tempo na cozinha", "agiliza o preparo da comida"),
        new(new[] { "luminária", "luminaria", "led", "abajur", "lâmpada", "lampada", "fita de led" }, "Casa e cozinha", "essa luminária", "quer deixar a casa mais aconchegante", "ambiente sem graça", "deixa o ambiente aconchegante"),
        new(new[] { "lençol", "lencol", "jogo de cama", "edredom", "travesseiro", "cobertor", "manta" }, "Casa e cozinha", "esse jogo de cama", "ama uma cama gostosa", "noite mal dormida", "deixa a cama gostosa e bonita"),
        new(new[] { "toalha", "roupão", "roupao" }, "Casa e cozinha", "essa toalha", "quer banheiro bonito", "toalha que não seca direito", "seca bem e deixa o banheiro bonito"),
        new(new[] { "tapete", "capacho", "cortina" }, "Casa e cozinha", "esse tapete", "quer renovar a casa gastando pouco", "casa sem graça", "renova o ambiente na hora"),
        new(new[] { "mop", "vassoura", "rodo", "esfregão", "esfregao", "limpeza", "escova de limpeza" }, "Casa e cozinha", "esse item de limpeza", "quer faxina mais rápida", "faxina que leva o dia todo", "deixa a faxina bem mais rápida"),
        new(new[] { "umidificador", "difusor", "aromatizador" }, "Casa e cozinha", "esse umidificador", "ama casa cheirosa", "casa com ar seco ou sem cheiro", "deixa a casa cheirosa e aconchegante"),
        // Fitness
        new(new[] { "top fitness", "top de academia", "top esportivo" }, "Fitness", "esse top", "treina e quer conforto", "top que não segura no treino", "segura bem e é confortável no treino"),
        new(new[] { "faixa elástica", "faixa elastica", "elástico", "elastico", "mini band", "tapete de yoga", "colchonete", "corda", "halter", "caneleira" }, "Fitness", "esse acessório de treino", "quer treinar em casa", "não ter tempo de ir para a academia", "dá para treinar em casa"),
        // Eletrônicos
        new(new[] { "fone", "headphone", "headset", "earbuds" }, "Eletrônicos", "esse fone", "ouve música o dia todo", "fone que machuca ou desconecta toda hora", "é confortável e prático no dia a dia"),
        new(new[] { "carregador", "cabo usb", "cabo tipo c", "power bank", "powerbank", "bateria portátil", "bateria portatil" }, "Eletrônicos", "esse carregador", "vive com o celular na mão", "celular descarregando na rua", "deixa o celular com bateria"),
        new(new[] { "capinha", "capa de celular", "película", "pelicula" }, "Eletrônicos", "essa capinha", "quer proteger o celular", "celular trincado na primeira queda", "protege e ainda deixa o celular bonito"),
        new(new[] { "suporte", "tripé", "tripe", "ring light", "bastão de selfie", "bastao de selfie" }, "Eletrônicos", "esse suporte", "grava vídeo pelo celular", "vídeo tremido ou segurar o celular o tempo todo", "deixa o celular firme para gravar"),
        new(new[] { "smartwatch", "relógio inteligente", "relogio inteligente" }, "Eletrônicos", "esse smartwatch", "quer praticidade no dia a dia", "pegar o celular toda hora", "mostra tudo no pulso"),
        new(new[] { "caixa de som", "caixinha de som", "som bluetooth" }, "Eletrônicos", "essa caixinha de som", "ama ouvir música", "som baixinho do celular", "leva a música para qualquer lugar"),
        new(new[] { "projetor" }, "Eletrônicos", "esse projetor", "ama filme em casa", "tela pequena para ver filme", "transforma a parede numa tela de cinema"),
        // Pet
        new(new[] { "coleira", "peitoral", "guia" }, "Pet", "essa coleira", "tem pet e passeia todo dia", "pet puxando no passeio", "deixa o passeio mais tranquilo"),
        new(new[] { "cama pet", "caminha", "almofada pet" }, "Pet", "essa caminha", "ama mimar o pet", "pet dormindo no chão", "deixa o pet confortável"),
        new(new[] { "brinquedo pet", "mordedor pet", "bolinha", "arranhador" }, "Pet", "esse brinquedo", "tem pet agitado", "pet entediado destruindo a casa", "distrai o pet por um bom tempo"),
        new(new[] { "comedouro", "bebedouro", "tapete higiênico", "tapete higienico", "escova pet", "removedor de pelos" }, "Pet", "esse item pet", "quer facilitar a rotina com o pet", "pelo e bagunça pela casa", "facilita a rotina com o pet"),
        // Infantil
        new(new[] { "brinquedo", "pelúcia", "pelucia", "boneca", "carrinho de brinquedo", "quebra-cabeça", "quebra cabeça" }, "Infantil", "esse brinquedo", "tem criança em casa", "criança entediada pedindo tela", "distrai e diverte a criançada"),
        new(new[] { "bebê", "bebe", "infantil", "kids", "menino", "menina" }, "Infantil", "esse achadinho infantil", "é mãe ou vai dar um presente", "achar coisa bonita e prática para criança", "é prático para o dia a dia da criança"),
    };

    private static readonly Dictionary<string, (string ParaQuem, string Problema, string Beneficio)> PorNicho = new()
    {
        ["Moda feminina"] = ("quer um look bonito sem gastar muito", "abrir o guarda-roupa e não ter o que vestir", "deixa o look bonito sem esforço"),
        ["Beleza e cuidados"] = ("quer uma rotina de beleza simples", "rotina de beleza que dá trabalho", "facilita a rotina de beleza"),
        ["Casa e cozinha"] = ("ama casa arrumada e prática", "casa bagunçada e rotina corrida", "facilita a rotina da casa"),
        ["Fitness"] = ("quer cuidar da saúde no dia a dia", "falta de tempo para se cuidar", "ajuda a manter a rotina de treino"),
        ["Acessórios"] = ("gosta de um detalhe que deixa o look pronto", "look básico demais", "dá aquele toque que arruma o look"),
        ["Infantil"] = ("tem criança em casa", "rotina corrida com criança", "facilita o dia a dia com a criança"),
        ["Pet"] = ("ama mimar o pet", "rotina corrida com o pet", "facilita a rotina com o pet"),
        ["Eletrônicos"] = ("quer praticidade no dia a dia", "perder tempo com coisa que não funciona", "deixa o dia a dia mais prático"),
        ["Outros"] = ("ama um achadinho útil", "perder tempo com coisa que não funciona", "é útil no dia a dia"),
    };

    // Material que aparece no nome ou nas características e soa natural na fala ("essa regata de suplex").
    private static readonly string[] Materiais =
    {
        "suplex", "algodão", "linho", "viscose", "malha", "jeans", "couro", "tricô", "crochê", "cetim", "seda", "moletom",
        "inox", "silicone", "bambu", "vidro", "cerâmica", "madeira", "prata 925", "aço inoxidável",
    };

    public static TipoDeProduto? Tipo(string? nome, string? caracteristicas)
    {
        var noNome = $" {SemAcento(nome)} ";
        var nasCaracteristicas = $" {SemAcento(caracteristicas)} ";
        var achados = new List<(int Indice, TipoDeProduto Tipo, bool NoNome, int Inicio, int Fim)>();
        for (var i = 0; i < Tipos.Length; i++)
            foreach (var palavra in Tipos[i].Palavras.Select(SemAcento))
                foreach (var (texto, ehNome) in new[] { (noNome, true), (nasCaracteristicas, false) })
                {
                    var m = Regex.Match(texto, $@"(?<![a-z0-9]){Regex.Escape(palavra)}s?(?![a-z0-9])");
                    if (m.Success)
                        achados.Add((i, Tipos[i], ehNome, m.Index, m.Index + m.Length));
                }

        // "body splash" ganha de "body"; "top fitness" de "top": tira o que está dentro de um achado maior no mesmo texto.
        var validos = achados.Where(a => !achados.Any(b => b.NoNome == a.NoNome && b.Inicio <= a.Inicio && b.Fim >= a.Fim && (b.Fim - b.Inicio) > (a.Fim - a.Inicio))).ToList();
        // O nome manda sobre as características; entre os do nome, o mais específico da tabela (legging antes de calça).
        return validos.OrderByDescending(a => a.NoNome).ThenBy(a => a.Indice).Select(a => a.Tipo).FirstOrDefault();
    }

    public static string DetectarNicho(string? nome, string? caracteristicas, string? nichoAtual)
    {
        var atual = GeradorConteudoTikTok.NormalizarNicho(nichoAtual);
        if (!string.IsNullOrWhiteSpace(nichoAtual) && atual != "Outros")
            return atual;
        return Tipo(nome, caracteristicas)?.Nicho ?? atual;
    }

    // Campos completos: os dela primeiro; o que estiver em branco é preenchido pela tabela.
    public static CamposRoteiro Completar(ProdutoAfiliado p, CamposRoteiro dela)
    {
        var tipo = Tipo(p.Nome, p.Caracteristicas);
        var nicho = PorNicho.GetValueOrDefault(GeradorConteudoTikTok.NormalizarNicho(p.Nicho), PorNicho["Outros"]);

        string? oque = null;
        if (tipo is not null)
        {
            var texto = SemAcento($"{p.Nome} {p.Caracteristicas}");
            var material = Materiais.FirstOrDefault(m => Regex.IsMatch(texto, $@"(?<![a-z]){Regex.Escape(SemAcento(m))}(?![a-z])"));
            oque = material is null ? tipo.Falado : $"{tipo.Falado} de {material}";
        }

        var preco = p.Preco is > 0 ? p.Preco.Value.ToString("C", new CultureInfo("pt-BR")).Replace("\u00A0", " ") : null;

        return new CamposRoteiro(
            Tem(dela.OQueE) ? dela.OQueE : oque ?? "esse achadinho",
            Tem(dela.ParaQuem) ? dela.ParaQuem : tipo?.ParaQuem ?? nicho.ParaQuem,
            Tem(dela.Problema) ? dela.Problema : tipo?.Problema ?? nicho.Problema,
            Tem(dela.Beneficio) ? dela.Beneficio : tipo?.Beneficio ?? nicho.Beneficio,
            Tem(dela.Oferta) ? dela.Oferta : preco is null ? null : $"tá saindo por {preco}");
    }

    // O que dá para tirar do texto que o app do TikTok copia ao compartilhar: o nome (o que sobra tirando o link,
    // o preço e as frases de sempre) e o preço em R$.
    public static (string? Nome, decimal? Preco) LerTextoColado(string? texto)
    {
        if (string.IsNullOrWhiteSpace(texto))
            return (null, null);

        decimal? preco = null;
        var mp = PrecoNoTexto().Match(texto);
        if (mp.Success && decimal.TryParse(mp.Groups[1].Value.Replace(".", "").Replace(",", "."), NumberStyles.Number, CultureInfo.InvariantCulture, out var v) && v is > 0 and < 1_000_000)
            preco = v;

        var resto = LinkNoTexto().Replace(texto, " ");
        resto = PrecoNoTexto().Replace(resto, " ");
        resto = FrasesDeSempre().Replace(resto, " ");
        resto = Regex.Replace(resto, @"[\r\n\t]+", " ");
        resto = Regex.Replace(resto, @"\s{2,}", " ").Trim(' ', '-', ':', '|', '!', '.', ',', '"', '“', '”');
        resto = Regex.Replace(resto, @"\s+(por|de)$", "", RegexOptions.IgnoreCase).Trim();
        var nome = resto.Length >= 3 && resto.Any(char.IsLetter) ? resto[..Math.Min(resto.Length, 200)] : null;
        return (nome, preco);
    }

    [GeneratedRegex(@"https?://\S+", RegexOptions.IgnoreCase)]
    private static partial Regex LinkNoTexto();

    [GeneratedRegex(@"R\$\s?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+(?:[.,]\d{2})?)", RegexOptions.IgnoreCase)]
    private static partial Regex PrecoNoTexto();

    [GeneratedRegex(@"\b(d[êe] uma olhada( n[oa]| em)?|confira( este| esse| esta| essa)?( produto)?|olha (isso|s[óo])|compre agora|no tiktok shop|na tiktok shop|tiktok shop|tiktok|por apenas)\b[:!]?", RegexOptions.IgnoreCase)]
    private static partial Regex FrasesDeSempre();

    private static bool Tem(string? s) => !string.IsNullOrWhiteSpace(s);

    private static string SemAcento(string? s)
    {
        if (string.IsNullOrEmpty(s)) return "";
        var d = s.ToLowerInvariant().Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(d.Length);
        foreach (var c in d)
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
                sb.Append(c);
        return sb.ToString().Normalize(NormalizationForm.FormC);
    }
}
