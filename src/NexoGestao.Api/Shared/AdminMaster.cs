using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Shared;

// Administrador máster do sistema (a dona da plataforma, para testes e suporte): acesso a TODAS as empresas e módulos.
//
// Quem é: os e-mails em Admin:Emails (variável Admin__Emails no Render; separados por vírgula). É conferido A CADA
// pedido, então tirar um e-mail da lista revoga o acesso na hora, mesmo com o login ainda aberto no celular.
// Nada de nome ou e-mail fixo no código.
public static class AdminMaster
{
    public static HashSet<string> Lista(IConfiguration? configuracao)
    {
        var bruto = configuracao?["Admin:Emails"] ?? "";
        return bruto.Split(new[] { ',', ';' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
    }

    // Marca no login de quem passou pelo código do app autenticador (AuthController.GerarToken).
    public const string ClaimAutenticador = "nexo_autenticador";

    public static bool EstaNaLista(string? email, IConfiguration? configuracao) =>
        !string.IsNullOrWhiteSpace(email) && Lista(configuracao).Contains(email);

    // Administradora = e-mail na lista E login feito com o app autenticador (auditoria A1). Sem o app, a mesma conta
    // entra como pessoa comum (vê só as lojas de que é membro) até ligar o app na tela /seguranca.
    public static bool Eh(ClaimsPrincipal? usuario, IConfiguration? configuracao)
    {
        var email = usuario?.FindFirstValue(ClaimTypes.Email) ?? usuario?.FindFirstValue(JwtRegisteredClaimNames.Email);
        return EstaNaLista(email, configuracao) && usuario?.FindFirstValue(ClaimAutenticador) == "1";
    }
}

// Perfis de acesso por tipo de negócio: FONTE ÚNICA de quais módulos cada tipo enxerga. O menu lateral do site mostra só
// os módulos que a empresa tem ligados, e a API recusa (403) os demais. É usado em três lugares: na criação da empresa
// (ModulosPadrao.PorTipoNegocio), na escolha do tipo no primeiro acesso e no console da administradora.
public static class PerfisDeAcesso
{
    // "Início" e "Configurações" aparecem para todos e não são módulos.
    private static readonly Modulo[] DoSalao = { Modulo.Clientes, Modulo.Agenda, Modulo.Servicos, Modulo.Cobrancas, Modulo.Marketing, Modulo.Financeiro };
    // Varejo: inclui "Interesses" (clientes que pedem produtos pelo link do Story), próprio de quem vende produtos.
    private static readonly Modulo[] DaLoja = { Modulo.Clientes, Modulo.Produtos, Modulo.Vendas, Modulo.Cobrancas, Modulo.Marketing, Modulo.Interesses, Modulo.Financeiro };
    // Alimentação: comandas e cardápio; sem Agenda e Serviços. Mantém Clientes e Cobranças porque o fiado precisa deles.
    // Depósito/bar: a loja inteira (estoque, venda bipando, caixa, interesses) MAIS comandas e entregas,
    // para acompanhar o pedido que saiu com o motoboy igual ao restaurante.
    private static readonly Modulo[] DoDeposito = { Modulo.Clientes, Modulo.Produtos, Modulo.Vendas, Modulo.Comandas, Modulo.Cobrancas, Modulo.Marketing, Modulo.Interesses, Modulo.Financeiro };
    // App Entrega: só a parte de entrega, para quem quer contratar só ela. Cardápio com o link da loja, pedido no WhatsApp,
    // Entregas com motoboy no mapa e relatório. Produtos para montar o cardápio; Marketing para a cor e a divulgação.
    private static readonly Modulo[] DaEntrega = { Modulo.Clientes, Modulo.Produtos, Modulo.Comandas, Modulo.Marketing };
    private static readonly Modulo[] DaAlimentacao = { Modulo.Clientes, Modulo.Produtos, Modulo.Vendas, Modulo.Comandas, Modulo.Cobrancas, Modulo.Marketing, Modulo.Financeiro };
    private static readonly Modulo[] DosServicosGerais = { Modulo.Clientes, Modulo.Agenda, Modulo.Servicos, Modulo.Vendas, Modulo.Cobrancas, Modulo.Marketing, Modulo.Financeiro };

    public static readonly IReadOnlyDictionary<string, Modulo[]> Modulos = new Dictionary<string, Modulo[]>(StringComparer.OrdinalIgnoreCase)
    {
        ["Salao"] = DoSalao,
        ["Loja"] = DaLoja,
        ["Deposito"] = DoDeposito,
        ["Alimentacao"] = DaAlimentacao,
        ["ServicosGerais"] = DosServicosGerais,
        ["Entrega"] = DaEntrega,
        // Tudo (exceto os de ligação explícita: Afiliados e Chamar de volta).
        ["Completo"] = Enum.GetValues<Modulo>().Where(m => !ModulosPadrao.EhDeLigacaoExplicita(m)).ToArray(),
    };

    // Perfis que a própria dona escolhe no primeiro acesso ("Completo" é só da administradora).
    public static readonly string[] EscolhiveisPelaDona = { "Salao", "Loja", "Deposito", "Alimentacao", "ServicosGerais", "Entrega" };

    public static NichoLoja? NichoDoPerfil(string perfil) => perfil.ToLowerInvariant() switch
    {
        "salao" or "servicosgerais" => NichoLoja.BelezaServicos,
        // Varejo é a loja para quem vende QUALQUER produto: começa sem campos extras ("Outros"). Quem vende roupa
        // escolhe "Moda" em Configurações e ganha cores e grade (PP a XG).
        "loja" or "deposito" or "entrega" => NichoLoja.Outros,
        "alimentacao" => NichoLoja.Alimentos,
        _ => null,
    };

    public static TipoNegocio? TipoDoPerfil(string perfil) => perfil.ToLowerInvariant() switch
    {
        "salao" => TipoNegocio.Beleza,
        "loja" or "deposito" or "entrega" => TipoNegocio.Comercio,
        "alimentacao" => TipoNegocio.Alimentacao,
        "servicosgerais" => TipoNegocio.Servicos,
        _ => null,
    };

    // Nome do perfil que corresponde exatamente ao conjunto de módulos ligados; "Personalizado" se nenhum bate.
    public static string Inferir(IEnumerable<Modulo> ligados)
    {
        var conjunto = ligados.Where(m => !ModulosPadrao.EhDeLigacaoExplicita(m)).ToHashSet();
        foreach (var (nome, modulos) in Modulos)
        {
            if (conjunto.SetEquals(modulos.Where(m => !ModulosPadrao.EhDeLigacaoExplicita(m))))
                return nome;
        }
        return "Personalizado";
    }
}

// Liga os módulos de um perfil e desliga os demais (Afiliados nunca é mexido), e acerta o nicho e o tipo do negócio.
// Nada é apagado: só muda o que aparece e o que a API libera.
public static class AplicadorDePerfil
{
    public static async Task AplicarAsync(NexoGestao.Api.Data.AppDbContext context, Empresa empresa, string perfil)
    {
        var doPerfil = PerfisDeAcesso.Modulos[perfil];
        var existentes = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.ToListAsync(context.ModulosEmpresa.Where(m => m.EmpresaId == empresa.Id));
        foreach (var modulo in ModulosPadrao.TodosOsModulos.Where(m => !ModulosPadrao.EhDeLigacaoExplicita(m)))
        {
            var ligar = doPerfil.Contains(modulo);
            var linha = existentes.FirstOrDefault(m => m.Modulo == modulo);
            if (linha is null)
                context.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = empresa.Id, Modulo = modulo, Habilitado = ligar });
            else
                linha.Habilitado = ligar;
        }

        if (PerfisDeAcesso.NichoDoPerfil(perfil) is { } nicho)
            empresa.Nicho = nicho;
        if (PerfisDeAcesso.TipoDoPerfil(perfil) is { } tipo)
            empresa.TipoNegocio = tipo;
        // App Entrega não tem caixa: fechar a entrega não pode esperar um caixa aberto.
        if (perfil.Equals("Entrega", StringComparison.OrdinalIgnoreCase))
            empresa.ExigirCaixaAberto = false;

        await context.SaveChangesAsync();
    }
}
