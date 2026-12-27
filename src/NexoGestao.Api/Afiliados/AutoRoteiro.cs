using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Afiliados;

// Tipo de produto reconhecido pelo nome do anúncio. Falado = como a afiliada falaria ("essa regata").
// Problema = a dor. Beneficio = a conveniência (como facilita a vida). Experiencia = como é usar.
public record TipoDeProduto(string[] Palavras, string Nicho, string Falado, string ParaQuem, string Problema, string Beneficio, string Experiencia);

// Preenche sozinho "o que é, para quem, problema e benefício" a partir do nome do anúncio, das características e do
// nicho, sem IA paga: uma tabela de tipos de produto comuns no TikTok Shop. Só preenche o que a afiliada deixou em branco;
// o que ela escrever sempre vale mais. Os benefícios são de uso ("vai com tudo"), nunca promessa de resultado, e a tela
// avisa para conferir antes de postar.
public static partial class AutoRoteiro
{
    public static readonly IReadOnlyList<TipoDeProduto> Tipos = new TipoDeProduto[]
    {
        // Moda
        new(new[] { "regata" }, "Moda feminina", "essa regata", "quer um básico que combina com tudo", "não ter o que vestir no calor", "é leve e vai com tudo", "o tecido é fresquinho no corpo"),
        new(new[] { "cropped" }, "Moda feminina", "esse cropped", "ama um look básico que fica arrumado", "look sem graça no dia a dia", "deixa qualquer look mais arrumado", "fica leve e bonito no corpo"),
        new(new[] { "body" }, "Moda feminina", "esse body", "quer uma peça que não sai do lugar", "blusa que fica saindo da calça", "fica no lugar o dia todo", "veste macio e não aperta"),
        new(new[] { "blusinha", "blusa", "camiseta", "camisa", "t-shirt", "tshirt", "baby tee", "baby look" }, "Moda feminina", "essa blusinha", "quer um básico que combina com tudo", "não ter o que vestir", "combina com calça, short e saia", "o tecido é macio no corpo"),
        new(new[] { "vestido" }, "Moda feminina", "esse vestido", "quer se arrumar sem pensar muito", "perder tempo montando look", "é uma peça só e o look tá pronto", "é levinho e gostoso de usar"),
        new(new[] { "saia" }, "Moda feminina", "essa saia", "gosta de look feminino e prático", "look sem graça no dia a dia", "combina com blusinha básica", "é leve e balança bonito"),
        new(new[] { "legging" }, "Fitness", "essa legging", "treina ou gosta de conforto", "legging que fica transparente ou desce no treino", "dá pra treinar e sair com ela", "é macia e acompanha o movimento"),
        new(new[] { "calça", "calca", "pantalona", "wide leg" }, "Moda feminina", "essa calça", "quer um look bonito e confortável", "calça que aperta e incomoda o dia todo", "combina com tênis ou salto", "o tecido é macio e não aperta"),
        new(new[] { "short", "bermuda" }, "Moda feminina", "esse short", "quer conforto no calor", "passar calor com roupa pesada", "combina com tudo no calor", "é levinho no corpo"),
        new(new[] { "conjunto" }, "Moda feminina", "esse conjunto", "quer look pronto sem esforço", "perder tempo combinando peça", "já vem combinando e o look tá pronto", "o tecido é gostoso de vestir"),
        new(new[] { "macacão", "macacao", "macaquinho" }, "Moda feminina", "esse macacão", "quer se arrumar com uma peça só", "perder tempo montando look", "é uma peça só e o look tá pronto", "é leve e confortável o dia todo"),
        new(new[] { "jaqueta", "casaco", "moletom", "blazer", "cardigan", "kimono" }, "Moda feminina", "essa jaqueta", "quer ficar arrumada mesmo no frio", "ficar sem graça com roupa de frio", "esquenta e ainda arruma o look", "é quentinha e macia por dentro"),
        new(new[] { "pijama", "camisola" }, "Moda feminina", "esse pijama", "ama conforto em casa", "dormir com roupa que incomoda", "serve pra dormir e ficar em casa", "é macio e fresquinho"),
        new(new[] { "biquíni", "biquini", "maiô", "maio" }, "Moda feminina", "esse biquíni", "vai pra praia ou piscina", "biquíni que não valoriza o corpo", "combina com qualquer saída de praia", "veste bem e valoriza o corpo"),
        new(new[] { "tênis", "tenis" }, "Moda feminina", "esse tênis", "anda muito no dia a dia", "pé cansado no fim do dia", "combina com tudo", "é macio e leve no pé"),
        new(new[] { "sandália", "sandalia", "chinelo", "rasteira", "papete", "tamanco" }, "Moda feminina", "essa sandália", "quer conforto e estilo no calor", "pé doendo com sapato apertado", "combina com tudo no calor", "é macia e gostosa no pé"),
        new(new[] { "bota", "sapato", "scarpin", "mocassim" }, "Moda feminina", "esse sapato", "quer ficar arrumada sem sofrer", "sapato bonito que machuca", "dá pra usar o dia todo", "é bonito e confortável no pé"),
        new(new[] { "bolsa", "mochila", "necessaire", "carteira" }, "Acessórios", "essa bolsa", "carrega muita coisa no dia a dia", "bolsa bagunçada onde nada cabe", "cabe tudo e você acha tudo rápido", "é leve e bonita no ombro"),
        // Acessórios
        new(new[] { "brinco", "argola" }, "Acessórios", "esse brinco", "gosta de um detalhe que deixa o look pronto", "look básico demais", "arruma o look na hora", "é leve e não pesa na orelha"),
        new(new[] { "colar", "corrente", "gargantilha", "choker" }, "Acessórios", "esse colar", "gosta de um detalhe que deixa o look pronto", "look básico demais", "arruma o look na hora", "é delicado e brilha bonito"),
        new(new[] { "pulseira", "bracelete", "anel", "tornozeleira" }, "Acessórios", "essa pulseira", "ama acessório delicado", "look sem nenhum detalhe", "combina com tudo", "é delicada e leve no pulso"),
        new(new[] { "relógio", "relogio" }, "Acessórios", "esse relógio", "quer um acessório que combina com tudo", "pulso sem graça", "combina com todo look", "é leve e elegante no pulso"),
        new(new[] { "óculos", "oculos" }, "Acessórios", "esse óculos", "quer estilo no sol", "ficar apertando o olho no sol", "protege do sol e cabe na bolsa", "é leve e não aperta o rosto"),
        new(new[] { "presilha", "piranha", "scrunchie", "tiara", "faixa de cabelo", "laço" }, "Acessórios", "essa presilha", "vive de cabelo preso", "cabelo que solta toda hora", "prende o cabelo em segundos", "segura firme e não puxa"),
        new(new[] { "boné", "bone", "chapéu", "chapeu", "cinto" }, "Acessórios", "esse acessório", "gosta de completar o look", "look sem graça", "completa o look na hora", "é leve e confortável"),
        // Beleza
        new(new[] { "sérum", "serum", "hidratante", "creme", "loção", "locao", "óleo", "oleo" }, "Beleza e cuidados", "esse hidratante", "quer uma rotina de cuidados simples", "pele ressecada", "é rápido de passar", "deixa a pele macia e cheirosa"),
        new(new[] { "protetor solar", "filtro solar" }, "Beleza e cuidados", "esse protetor solar", "não quer pular o protetor", "protetor que deixa a pele melada", "é rápido de passar", "tem toque leve, nada melado"),
        new(new[] { "base", "corretivo", "pó compacto", "po compacto", "blush", "iluminador", "paleta" }, "Beleza e cuidados", "essa maquiagem", "gosta de make rápida", "make que demora demais", "deixa a make pronta em minutos", "espalha fácil e fica bonita"),
        new(new[] { "batom", "gloss", "lip", "tint" }, "Beleza e cuidados", "esse batom", "ama boca com cor", "batom que sai rapidinho", "cabe na bolsa e é rápido de passar", "desliza fácil e dá cor bonita"),
        new(new[] { "máscara de cílios", "mascara de cilios", "rímel", "rimel", "cílios", "cilios", "delineador" }, "Beleza e cuidados", "essa máscara de cílios", "ama olhar marcante", "cílios sem volume", "é rápida de aplicar", "deixa o olhar marcante"),
        new(new[] { "perfume", "body splash", "colônia", "colonia", "desodorante" }, "Beleza e cuidados", "esse perfume", "ama ficar cheirosa", "perfume que some em minutos", "cabe na bolsa", "tem um cheirinho gostoso"),
        new(new[] { "shampoo", "condicionador", "máscara capilar", "mascara capilar", "leave-in", "leave in", "creme de pentear" }, "Beleza e cuidados", "esse cuidado para o cabelo", "quer cabelo bonito com pouco esforço", "cabelo ressecado e cheio de frizz", "é fácil de usar no banho", "deixa o cabelo macio e cheiroso"),
        new(new[] { "secador", "chapinha", "prancha", "babyliss", "modelador", "escova secadora", "escova rotativa" }, "Beleza e cuidados", "esse aparelho de cabelo", "arruma o cabelo em casa", "demorar horas para arrumar o cabelo", "arruma o cabelo em poucos minutos", "esquenta rápido e é leve na mão"),
        new(new[] { "escova de cabelo", "pente", "esponja", "pincel" }, "Beleza e cuidados", "essa escova", "quer facilitar a rotina", "ferramenta que estraga o resultado", "facilita a rotina de beleza", "é macia e gostosa de usar"),
        new(new[] { "esmalte", "unha", "manicure", "lixa" }, "Beleza e cuidados", "esse kit de unha", "gosta de fazer a unha em casa", "gastar com salão toda semana", "dá pra fazer a unha em casa", "a unha fica bonita e lisinha"),
        // Casa e cozinha
        new(new[] { "organizador", "caixa organizadora", "cesto", "prateleira", "gaveteiro", "porta-temperos", "porta temperos" }, "Casa e cozinha", "esse organizador", "ama casa arrumada", "armário bagunçado onde nada se acha", "deixa tudo fácil de achar", "a casa fica com cara de arrumada"),
        new(new[] { "pote", "hermético", "hermetico", "marmita" }, "Casa e cozinha", "esse pote", "gosta de cozinha organizada", "comida estragando na geladeira", "guarda tudo organizado", "dá gosto abrir a geladeira"),
        new(new[] { "garrafa", "térmica", "termica", "copo", "squeeze", "caneca" }, "Casa e cozinha", "essa garrafa", "quer beber mais água no dia a dia", "beber água quente o dia todo", "é prática e vai pra todo lado", "é gostosa de usar o dia todo"),
        new(new[] { "panela", "frigideira", "assadeira", "forma de bolo" }, "Casa e cozinha", "essa panela", "cozinha todo dia", "comida grudando no fundo", "facilita na hora de lavar", "dá gosto de cozinhar com ela"),
        new(new[] { "air fryer", "airfryer", "fritadeira" }, "Casa e cozinha", "esse item da air fryer", "usa air fryer todo dia", "air fryer suja e difícil de lavar", "deixa a limpeza muito mais fácil", "a air fryer fica limpinha"),
        new(new[] { "espátula", "espatula", "utensílio", "utensilio", "faca", "tábua", "tabua", "ralador", "descascador" }, "Casa e cozinha", "esse utensílio", "quer agilizar na cozinha", "perder tempo na cozinha", "agiliza o preparo da comida", "é firme e gostoso de usar"),
        new(new[] { "luminária", "luminaria", "led", "abajur", "lâmpada", "lampada", "fita de led" }, "Casa e cozinha", "essa luminária", "quer deixar a casa mais aconchegante", "ambiente sem graça", "muda o ambiente na hora", "deixa a casa aconchegante"),
        new(new[] { "lençol", "lencol", "jogo de cama", "edredom", "travesseiro", "cobertor", "manta" }, "Casa e cozinha", "esse jogo de cama", "ama uma cama gostosa", "noite mal dormida", "renova o quarto na hora", "é macio e gostoso de deitar"),
        new(new[] { "toalha", "roupão", "roupao" }, "Casa e cozinha", "essa toalha", "quer banheiro bonito", "toalha que não seca direito", "seca bem", "é macia e fofinha"),
        new(new[] { "tapete", "capacho", "cortina" }, "Casa e cozinha", "esse tapete", "quer renovar a casa gastando pouco", "casa sem graça", "renova o ambiente na hora", "deixa a casa mais aconchegante"),
        new(new[] { "mop", "vassoura", "rodo", "esfregão", "esfregao", "limpeza", "escova de limpeza" }, "Casa e cozinha", "esse item de limpeza", "quer faxina mais rápida", "faxina que leva o dia todo", "deixa a faxina bem mais rápida", "a casa fica limpinha sem esforço"),
        new(new[] { "umidificador", "difusor", "aromatizador" }, "Casa e cozinha", "esse umidificador", "ama casa cheirosa", "casa com ar seco ou sem cheiro", "é só ligar e pronto", "deixa a casa cheirosa e aconchegante"),
        // Fitness
        new(new[] { "top fitness", "top de academia", "top esportivo" }, "Fitness", "esse top", "treina e quer conforto", "top que não segura no treino", "dá pra treinar e sair com ele", "segura bem e é confortável"),
        new(new[] { "faixa elástica", "faixa elastica", "elástico", "elastico", "mini band", "tapete de yoga", "colchonete", "corda", "halter", "caneleira" }, "Fitness", "esse acessório de treino", "quer treinar em casa", "não ter tempo de ir para a academia", "dá para treinar em casa", "é gostoso de usar no treino"),
        // Eletrônicos
        new(new[] { "fone", "headphone", "headset", "earbuds" }, "Eletrônicos", "esse fone", "ouve música o dia todo", "fone que machuca ou desconecta toda hora", "conecta rápido e vai pra todo lado", "é leve e confortável no ouvido"),
        new(new[] { "carregador", "cabo usb", "cabo tipo c", "power bank", "powerbank", "bateria portátil", "bateria portatil" }, "Eletrônicos", "esse carregador", "vive com o celular na mão", "celular descarregando na rua", "cabe na bolsa", "dá tranquilidade de não ficar sem bateria"),
        new(new[] { "capinha", "capa de celular", "película", "pelicula" }, "Eletrônicos", "essa capinha", "quer proteger o celular", "celular trincado na primeira queda", "protege o celular no dia a dia", "é bonita e gostosa de segurar"),
        new(new[] { "suporte", "tripé", "tripe", "ring light", "bastão de selfie", "bastao de selfie" }, "Eletrônicos", "esse suporte", "grava vídeo pelo celular", "vídeo tremido ou segurar o celular o tempo todo", "deixa o celular firme para gravar", "fica firme e não balança"),
        new(new[] { "smartwatch", "relógio inteligente", "relogio inteligente" }, "Eletrônicos", "esse smartwatch", "quer praticidade no dia a dia", "pegar o celular toda hora", "mostra tudo no pulso", "é leve e bonito no pulso"),
        new(new[] { "caixa de som", "caixinha de som", "som bluetooth" }, "Eletrônicos", "essa caixinha de som", "ama ouvir música", "som baixinho do celular", "leva a música para qualquer lugar", "deixa qualquer momento mais animado"),
        new(new[] { "projetor" }, "Eletrônicos", "esse projetor", "ama filme em casa", "tela pequena para ver filme", "é só ligar e apontar pra parede", "parece cinema em casa"),
        // Pet
        new(new[] { "coleira", "peitoral", "guia" }, "Pet", "essa coleira", "tem pet e passeia todo dia", "pet puxando no passeio", "é fácil de colocar", "o passeio fica mais tranquilo"),
        new(new[] { "cama pet", "caminha", "almofada pet" }, "Pet", "essa caminha", "ama mimar o pet", "pet dormindo no chão", "cabe em qualquer canto", "é macia e fofinha pro pet"),
        new(new[] { "brinquedo pet", "mordedor pet", "bolinha", "arranhador" }, "Pet", "esse brinquedo", "tem pet agitado", "pet entediado destruindo a casa", "distrai o pet por um bom tempo", "ele brinca feliz da vida"),
        new(new[] { "comedouro", "bebedouro", "tapete higiênico", "tapete higienico", "escova pet", "removedor de pelos" }, "Pet", "esse item pet", "quer facilitar a rotina com o pet", "pelo e bagunça pela casa", "facilita a rotina com o pet", "a casa fica mais limpinha"),
        // Infantil
        new(new[] { "brinquedo", "pelúcia", "pelucia", "boneca", "carrinho de brinquedo", "quebra-cabeça", "quebra cabeça" }, "Infantil", "esse brinquedo", "tem criança em casa", "criança entediada pedindo tela", "distrai a criança por um bom tempo", "a criançada se diverte muito"),
        new(new[] { "bebê", "bebe", "infantil", "kids", "menino", "menina" }, "Infantil", "esse achadinho infantil", "é mãe ou vai dar um presente", "achar coisa bonita e prática para criança", "é prático no dia a dia", "é fofinho e gostoso de usar"),
    };

    private static readonly Dictionary<string, (string ParaQuem, string Problema, string Beneficio, string Experiencia)> PorNicho = new()
    {
        ["Moda feminina"] = ("quer um look bonito sem gastar muito", "abrir o guarda-roupa e não ter o que vestir", "deixa o look bonito sem esforço", "é gostoso de vestir"),
        ["Beleza e cuidados"] = ("quer uma rotina de beleza simples", "rotina de beleza que dá trabalho", "facilita a rotina de beleza", "é gostoso de usar"),
        ["Casa e cozinha"] = ("ama casa arrumada e prática", "casa bagunçada e rotina corrida", "facilita a rotina da casa", "deixa a casa mais gostosa"),
        ["Fitness"] = ("quer cuidar da saúde no dia a dia", "falta de tempo para se cuidar", "ajuda a manter a rotina de treino", "é confortável no treino"),
        ["Acessórios"] = ("gosta de um detalhe que deixa o look pronto", "look básico demais", "dá aquele toque que arruma o look", "é leve e bonito"),
        ["Infantil"] = ("tem criança em casa", "rotina corrida com criança", "facilita o dia a dia com a criança", "a criançada adora"),
        ["Pet"] = ("ama mimar o pet", "rotina corrida com o pet", "facilita a rotina com o pet", "o pet adora"),
        ["Eletrônicos"] = ("quer praticidade no dia a dia", "perder tempo com coisa que não funciona", "deixa o dia a dia mais prático", "é gostoso de usar"),
        ["Outros"] = ("ama um achadinho útil", "perder tempo com coisa que não funciona", "é útil no dia a dia", "é gostoso de usar"),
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
        for (var i = 0; i < Tipos.Count; i++)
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

        return new CamposRoteiro(
            Tem(dela.OQueE) ? dela.OQueE : oque ?? "esse achadinho",
            Tem(dela.ParaQuem) ? dela.ParaQuem : tipo?.ParaQuem ?? nicho.ParaQuem,
            Tem(dela.Problema) ? dela.Problema : tipo?.Problema ?? nicho.Problema,
            Tem(dela.Beneficio) ? dela.Beneficio : tipo?.Beneficio ?? nicho.Beneficio,
            Tem(dela.Oferta) ? dela.Oferta : null, // nunca o preço na fala: ele muda no TikTok
            Tem(dela.Experiencia) ? dela.Experiencia : tipo?.Experiencia ?? nicho.Experiencia);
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
