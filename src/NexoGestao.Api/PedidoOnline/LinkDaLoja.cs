using System.Globalization;
using System.Text;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.PedidoOnline;

// Link do cardápio com o nome da loja: site/deposito-mg em vez de site/pedir/16.
// É como o "nome de usuário" da loja no endereço: só letras sem acento, números e tracinho, e cada loja tem o seu.
public static class LinkDaLoja
{
    public const int Maximo = 40;
    public const int Minimo = 3;

    // Nomes que já são telas do site (login, cadastro, comandas...) não podem virar link de loja.
    public static readonly HashSet<string> Reservados = new(StringComparer.Ordinal)
    {
        "admin", "administracao", "agenda", "agendar", "ajuda", "api", "app", "avaliacao", "caixa", "cadastro",
        "clientes", "cobrancas", "comandas", "configuracoes", "cardapio", "dashboard", "deposito", "entrega", "entregas",
        "equipe", "esqueci-senha", "estoque", "fiado", "financeiro", "icon-192", "icon-512", "inicio", "interesse",
        "login", "loja", "lojas", "manifest", "marketing", "nexogestao", "nova-senha", "p", "pagar", "pedido",
        "pedidos", "pedidos-online", "pedir", "pix", "privacidade", "produtos", "relatorios", "salao", "seguranca",
        "servicos", "suporte", "tabela", "termos", "vaga", "vendas", "afiliado", "afiliados", "lembrete", "sw",
        "robots", "sitemap", "favicon", "apple-icon", "opengraph-image", "avaliacoes", "contas", "cozinha",
        "interesses", "notificacoes", "tabela-de-servicos", "_next", "www", "site",
    };

    // "Depósito MG & Cia" -> "deposito-mg-cia". Vazio quando não sobra nada.
    public static string Normalizar(string? texto)
    {
        if (string.IsNullOrWhiteSpace(texto))
            return "";
        var semAcento = new StringBuilder();
        foreach (var c in texto.Trim().ToLowerInvariant().Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
                continue;
            semAcento.Append(c is >= 'a' and <= 'z' or >= '0' and <= '9' ? c : '-');
        }
        var link = string.Join('-', semAcento.ToString().Split('-', StringSplitOptions.RemoveEmptyEntries));
        if (link.Length > Maximo)
            link = link[..Maximo].TrimEnd('-');
        return link;
    }

    // Null quando serve; senão, a frase para a dona.
    public static string? Problema(string link)
    {
        if (link.Length < Minimo)
            return $"O link precisa ter pelo menos {Minimo} letras ou números.";
        if (Reservados.Contains(link))
            return "Esse nome já é de uma tela do sistema. Escolha outro.";
        return null;
    }

    public static Task<bool> EmUsoAsync(AppDbContext context, string link, int empresaId) =>
        context.ConfiguracoesPedidoOnline.AnyAsync(c => c.LinkDaLoja == link && c.EmpresaId != empresaId);

    // Primeiro link livre a partir do nome da loja: deposito-mg, deposito-mg-2, deposito-mg-3...
    public static async Task<string> GerarAsync(AppDbContext context, string nomeDaLoja, int empresaId)
    {
        var baseDoLink = Normalizar(nomeDaLoja);
        if (Problema(baseDoLink) is not null)
            baseDoLink = Normalizar($"loja {baseDoLink}");
        if (Problema(baseDoLink) is not null)
            baseDoLink = $"loja-{empresaId}";
        var tentativa = baseDoLink;
        for (var n = 2; await EmUsoAsync(context, tentativa, empresaId); n++)
        {
            var sufixo = $"-{n}";
            tentativa = (baseDoLink.Length + sufixo.Length > Maximo ? baseDoLink[..(Maximo - sufixo.Length)].TrimEnd('-') : baseDoLink) + sufixo;
        }
        return tentativa;
    }

    // Dá um link para a loja que ainda não tem (lojas que ligaram o pedido pelo site antes desta mudança).
    public static async Task GarantirAsync(AppDbContext context, ConfiguracaoPedidoOnline config, string nomeDaLoja)
    {
        if (!string.IsNullOrEmpty(config.LinkDaLoja))
            return;
        config.LinkDaLoja = await GerarAsync(context, nomeDaLoja, config.EmpresaId);
    }
}
