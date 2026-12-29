using System.Collections.Concurrent;
using System.Globalization;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace NexoGestao.Api.Ajuda;

// "Tirar dúvida" com IA (DeepSeek), por cima da busca grátis do site.
// Liga sozinha quando existir a chave no Render:
//   DeepSeek__ApiKey                = a chave criada em platform.deepseek.com (começa com "sk-")
//   DeepSeek__Modelo                = opcional; padrão "deepseek-flash" (o mais barato)
//   DeepSeek__LimitePorLojaPorDia   = opcional; padrão 30 perguntas por loja por dia
//   DeepSeek__LimiteTotalPorDia     = opcional; padrão 1000 perguntas por dia somando todas as lojas
// Sem a chave, nada é enviado e o site continua com a busca grátis.
//
// LGPD: a IA recebe só a pergunta (limpa de CPF, CNPJ, telefone, e-mail, números longos e nomes de clientes da loja)
// e o manual do sistema (perguntas e respostas de como usar). Nunca recebe dados de clientes, vendas ou valores:
// quando a pergunta é sobre os dados da loja, a IA só escolhe qual consulta pronta mostrar, e a consulta roda
// no site, com o login da dona, sem passar pela IA. Nada da conversa fica guardado no servidor.

public record TrechoDoManual(string Id, string Pergunta, string Resposta, string? Caminho);
public record TrocaAnterior(string Pergunta, string Resposta);
public record PerguntaIaRequest(string Pergunta, List<TrechoDoManual>? Manual, List<string>? Consultas, List<TrocaAnterior>? Historico);
public record RespostaDaIa(string Texto, List<string> Ids, string? Consulta, bool NaoSei = false);

// Contagem de perguntas na memória do servidor, por loja e por dia (horário de Brasília).
// Reinicia se o servidor reiniciar; o teto de gasto de verdade é o saldo pré-pago na DeepSeek.
public class LimiteDaAjudaIa
{
    private readonly ConcurrentDictionary<(int EmpresaId, DateOnly Dia), int> _porLoja = new();
    private readonly ConcurrentDictionary<DateOnly, int> _total = new();
    private readonly object _trava = new();
    public int PorLojaPorDia { get; }
    public int TotalPorDia { get; }

    public LimiteDaAjudaIa(IConfiguration configuracao)
    {
        PorLojaPorDia = int.TryParse(configuracao["DeepSeek:LimitePorLojaPorDia"], out var l) && l > 0 ? l : 30;
        TotalPorDia = int.TryParse(configuracao["DeepSeek:LimiteTotalPorDia"], out var t) && t > 0 ? t : 1000;
    }

    public static DateOnly HojeEmBrasilia(DateTime agoraUtc) => DateOnly.FromDateTime(agoraUtc.AddHours(-3));

    // true = pode perguntar (e já conta a pergunta). restantes = quantas a loja ainda tem hoje.
    public bool TentarUsar(int empresaId, DateOnly dia, out int restantes)
    {
        lock (_trava)
        {
            var usadas = _porLoja.GetValueOrDefault((empresaId, dia));
            var total = _total.GetValueOrDefault(dia);
            if (usadas >= PorLojaPorDia || total >= TotalPorDia)
            {
                restantes = 0;
                return false;
            }
            _porLoja[(empresaId, dia)] = usadas + 1;
            _total[dia] = total + 1;
            foreach (var velho in _porLoja.Keys.Where(k => k.Dia < dia).ToList())
                _porLoja.TryRemove(velho, out _);
            foreach (var velho in _total.Keys.Where(k => k < dia).ToList())
                _total.TryRemove(velho, out _);
            restantes = PorLojaPorDia - usadas - 1;
            return true;
        }
    }
}

public class AssistenteDeDuvidas
{
    public const string Endereco = "https://api.deepseek.com/chat/completions";
    public const string ModeloPadrao = "deepseek-flash";
    public const int MaxPergunta = 300;
    public const int MaxTrechos = 150;

    private readonly HttpClient _http;
    private readonly IConfiguration _configuracao;
    private readonly ILogger<AssistenteDeDuvidas> _log;

    public AssistenteDeDuvidas(HttpClient http, IConfiguration configuracao, ILogger<AssistenteDeDuvidas> log)
    {
        _http = http;
        _configuracao = configuracao;
        _log = log;
    }

    private string? Chave => _configuracao["DeepSeek:ApiKey"]?.Trim() is { Length: > 0 } c ? c : null;
    public bool Ligado => Chave is not null;
    private string Modelo => _configuracao["DeepSeek:Modelo"]?.Trim() is { Length: > 0 } m ? m : ModeloPadrao;

    private static readonly Regex Email = new(@"[\w.+-]+@[\w-]+(\.[\w-]+)+", RegexOptions.Compiled);
    // CPF, CNPJ, telefone, cartão, chave aleatória: qualquer sequência com 6 ou mais dígitos (com ou sem pontuação).
    private static readonly Regex NumeroLongo = new(@"(?:\+?\d[\s.\-/()]*){6,}", RegexOptions.Compiled);

    private static string SemAcento(string s)
    {
        var d = s.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(d.Length);
        foreach (var c in d)
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
                sb.Append(c);
        return sb.ToString().Normalize(NormalizationForm.FormC).ToLowerInvariant();
    }

    // Palavras de nomes de clientes (3 letras ou mais) que não podem ir para a IA.
    public static HashSet<string> PalavrasDeNomes(IEnumerable<string> nomes) =>
        nomes.SelectMany(n => Regex.Split(n ?? "", @"[^\p{L}]+")).Where(p => p.Length >= 3).Select(SemAcento).ToHashSet();

    // Tira da pergunta o que é dado pessoal antes de mandar para a IA e corta no tamanho máximo.
    public static string LimparPergunta(string? texto, ISet<string>? nomesDeClientes = null)
    {
        var t = (texto ?? "").Trim();
        if (t.Length > MaxPergunta)
            t = t[..MaxPergunta];
        t = Email.Replace(t, "[e-mail]");
        t = NumeroLongo.Replace(t, "[número] ");
        if (nomesDeClientes is { Count: > 0 })
            t = Regex.Replace(t, @"\p{L}+", m => nomesDeClientes.Contains(SemAcento(m.Value)) ? "[cliente]" : m.Value);
        return Regex.Replace(t, @"\s+", " ").Trim();
    }

    private static string Cortar(string? s, int max) => string.IsNullOrEmpty(s) ? "" : s.Length <= max ? s : s[..max];

    public const string Instrucoes =
        "Você é a assistente virtual do NexoGestão, um sistema de gestão para pequenos negócios no Brasil. " +
        "Fale como uma atendente simpática e paciente conversando pelo WhatsApp: português do Brasil, natural e acolhedor, frases curtas, no máximo 3, sem palavras difíceis. " +
        "Pode começar com algo como 'Claro!' ou 'É bem simples:' e variar o jeito de falar. No máximo um emoji. " +
        "Você é um programa: nunca diga que é uma pessoa. Se perguntarem, diga que é a assistente virtual do NexoGestão. " +
        "Use SOMENTE o MANUAL abaixo: nunca invente telas, botões, preços, prazos nem funções que não estejam nele. " +
        "Entenda erros de digitação, gírias e palavras parecidas. Use a CONVERSA para entender perguntas de continuação, como 'e no cartão?'. " +
        "Quando ensinar, diga o caminho dos botões como está no manual. " +
        "Se a pergunta for sobre os números da loja (vendas, quem deve, estoque, agenda de hoje), escolha a consulta certa em CONSULTAS e diga algo como 'Vou conferir pra você:'; você não vê os dados da loja. " +
        "Se o manual não tiver a resposta, diga com sinceridade que não sabe essa, sem inventar, e que o suporte pelo WhatsApp pode ajudar; marque naoSei como true. " +
        "Se a pergunta não for sobre o NexoGestão nem sobre a loja, diga com gentileza que só consegue ajudar com o NexoGestão; marque naoSei como true. " +
        "Responda só com um JSON assim: {\"texto\": \"...\", \"ids\": [\"id do manual usado\"], \"consulta\": \"id da consulta ou null\", \"naoSei\": false}.";

    public static object MontarPedido(string modelo, PerguntaIaRequest req, string perguntaLimpa)
    {
        // O manual vem primeiro e sempre na mesma ordem: assim a DeepSeek reaproveita o cache e cobra menos.
        var manual = new StringBuilder("MANUAL:\n");
        foreach (var t in (req.Manual ?? new()).Take(MaxTrechos))
            manual.Append("- [").Append(Cortar(t.Id, 60)).Append("] ").Append(Cortar(t.Pergunta, 200)).Append(" → ").Append(Cortar(t.Resposta, 600))
                .Append(string.IsNullOrWhiteSpace(t.Caminho) ? "" : $" (Caminho: {Cortar(t.Caminho, 200)})").Append('\n');
        manual.Append("CONSULTAS: ").Append(string.Join(", ", (req.Consultas ?? new()).Take(20).Select(c => Cortar(c, 40))));

        var mensagens = new List<object> { new { role = "system", content = Instrucoes + "\n\n" + manual } };
        foreach (var troca in (req.Historico ?? new()).TakeLast(2))
        {
            mensagens.Add(new { role = "user", content = Cortar(troca.Pergunta, MaxPergunta) });
            mensagens.Add(new { role = "assistant", content = Cortar(troca.Resposta, 600) });
        }
        mensagens.Add(new { role = "user", content = perguntaLimpa });

        return new
        {
            model = modelo,
            messages = mensagens,
            temperature = 0.2,
            max_tokens = 400,
            response_format = new { type = "json_object" },
            stream = false,
        };
    }

    // Lê a resposta da IA e só aceita ids do manual e consultas que o site mandou.
    public static RespostaDaIa? LerResposta(string conteudo, ISet<string> idsDoManual, ISet<string> consultas)
    {
        try
        {
            var inicio = conteudo.IndexOf('{');
            var fim = conteudo.LastIndexOf('}');
            if (inicio < 0 || fim <= inicio)
                return null;
            using var json = JsonDocument.Parse(conteudo[inicio..(fim + 1)]);
            var raiz = json.RootElement;
            var texto = raiz.TryGetProperty("texto", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString()!.Trim() : "";
            if (texto.Length == 0)
                return null;
            var ids = raiz.TryGetProperty("ids", out var i) && i.ValueKind == JsonValueKind.Array
                ? i.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => x.GetString()!).Where(idsDoManual.Contains).Distinct().Take(3).ToList()
                : new List<string>();
            var consulta = raiz.TryGetProperty("consulta", out var c) && c.ValueKind == JsonValueKind.String && consultas.Contains(c.GetString()!) ? c.GetString() : null;
            var naoSei = raiz.TryGetProperty("naoSei", out var n) && n.ValueKind == JsonValueKind.True;
            return new RespostaDaIa(Cortar(texto, 700), ids, consulta, naoSei && consulta is null);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public async Task<RespostaDaIa?> PerguntarAsync(PerguntaIaRequest req, string perguntaLimpa, CancellationToken ct)
    {
        var chave = Chave;
        if (chave is null)
            return null;
        try
        {
            using var pedido = new HttpRequestMessage(HttpMethod.Post, Endereco) { Content = JsonContent.Create(MontarPedido(Modelo, req, perguntaLimpa)) };
            pedido.Headers.Authorization = new AuthenticationHeaderValue("Bearer", chave);
            using var resposta = await _http.SendAsync(pedido, ct);
            if (!resposta.IsSuccessStatusCode)
            {
                _log.LogWarning("A DeepSeek recusou a pergunta (status {Status}). Confira DeepSeek__ApiKey e o saldo na DeepSeek.", (int)resposta.StatusCode);
                return null;
            }
            using var json = JsonDocument.Parse(await resposta.Content.ReadAsStringAsync(ct));
            var conteudo = json.RootElement.GetProperty("choices")[0].GetProperty("message").GetProperty("content").GetString() ?? "";
            var ids = (req.Manual ?? new()).Select(m => m.Id).ToHashSet();
            var consultas = (req.Consultas ?? new()).ToHashSet();
            return LerResposta(conteudo, ids, consultas);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException or IndexOutOfRangeException)
        {
            _log.LogWarning("Não consegui falar com a DeepSeek: {Erro}", e.GetType().Name);
            return null;
        }
    }
}
