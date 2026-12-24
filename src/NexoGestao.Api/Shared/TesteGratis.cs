using System.Globalization;
using System.Net;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Shared;

// Teste grátis de 15 dias para lojas novas.
// - Loja que já existia antes do teste grátis (TesteAte nulo) fica liberada: nada é bloqueado de surpresa.
// - Faltando 1 dia, a dona e a administradora recebem um e-mail (AvisosDoTesteGratisService).
// - Acabou o prazo (ou a administradora bloqueou): a dona vê uma tela de "como contratar". Nada é apagado; quando a
//   administradora libera ou prorroga, tudo volta como estava.
public enum SituacaoAcesso
{
    Liberada,
    EmTeste,
    TesteAcabou,
    Bloqueada,
}

public static class TesteGratis
{
    public const int Dias = 15;
    public const string ChaveBloqueio = "nexo_acesso_bloqueado";
    public const string CodigoBloqueio = "acesso_bloqueado";

    // WhatsApp para contratar e tirar dúvidas. Suporte__WhatsApp no servidor troca o número sem mexer no código.
    public const string WhatsAppPadrao = "5516993090151";

    public static string WhatsAppDoSuporte(IConfiguration? configuracao) =>
        WhatsAppUtil.Normalizar(configuracao?["Suporte:WhatsApp"]) ?? WhatsAppPadrao;

    // 5516993090151 -> (16) 99309-0151
    public static string WhatsAppParaLer(string digitos)
    {
        var d = digitos.StartsWith("55") ? digitos[2..] : digitos;
        return d.Length switch
        {
            11 => $"({d[..2]}) {d[2..7]}-{d[7..]}",
            10 => $"({d[..2]}) {d[2..6]}-{d[6..]}",
            _ => digitos,
        };
    }

    public static SituacaoAcesso Situacao(DateTime? testeAte, bool bloqueada, DateTime agora)
    {
        if (bloqueada)
            return SituacaoAcesso.Bloqueada;
        if (testeAte is null)
            return SituacaoAcesso.Liberada;
        return agora >= testeAte ? SituacaoAcesso.TesteAcabou : SituacaoAcesso.EmTeste;
    }

    public static bool Bloqueia(SituacaoAcesso s) => s is SituacaoAcesso.Bloqueada or SituacaoAcesso.TesteAcabou;

    // Dias que faltam, contando o dia de hoje enquanto houver tempo (14,2 dias = 15; 0,5 dia = 1).
    public static int? DiasRestantes(DateTime? testeAte, DateTime agora) =>
        testeAte is null ? null : Math.Max(0, (int)Math.Ceiling((testeAte.Value - agora).TotalDays));

    public static string DataBr(DateTime utc) => utc.AddHours(-3).ToString("dd/MM", CultureInfo.GetCultureInfo("pt-BR"));

    // Empresa parada (teste acabou ou bloqueada): o link público não aceita agendamento nem pedido novo.
    public static async Task<bool> EmpresaParadaAsync(AppDbContext context, int empresaId)
    {
        var e = await context.Empresas.AsNoTracking().Where(x => x.Id == empresaId).Select(x => new { x.TesteAte, x.Bloqueada }).FirstOrDefaultAsync();
        return e is not null && Bloqueia(Situacao(e.TesteAte, e.Bloqueada, DateTime.UtcNow));
    }

    public const string MensagemLinkParado = "Esta loja não está recebendo agendamentos ou pedidos pelo link agora. Fale direto com ela pelo WhatsApp.";

    // Contas usadas só para teste do próprio sistema não recebem e-mail.
    public static bool EmailDeTeste(string? email)
    {
        var dominio = (email ?? "").Split('@').LastOrDefault()?.Trim().ToLowerInvariant() ?? "";
        return dominio is "teste.dev" or "qa.dev" or "example.com" or "example.org" or "test.com";
    }

    public record Mensagem(string Assunto, string Texto, string Html);

    private static string H(string? v) => WebUtility.HtmlEncode(v ?? "");

    private static string PrimeiroNome(string? nome) =>
        string.IsNullOrWhiteSpace(nome) ? "" : nome.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries)[0];

    private static string[] PrimeirosPassos(TipoNegocio? tipo) => tipo switch
    {
        TipoNegocio.Beleza => new[]
        {
            "Cadastre seus serviços com o preço e o tempo de cada um.",
            "Em Agenda, confira os dias e horários em que você atende.",
            "Mande o seu link de agendamento para as clientes marcarem sozinhas.",
        },
        TipoNegocio.Alimentacao => new[]
        {
            "Cadastre os itens do seu cardápio com o preço.",
            "Abra o caixa no começo do dia.",
            "Abra uma comanda para cada mesa ou cliente e feche quando pagar.",
        },
        TipoNegocio.Servicos or TipoNegocio.Saude => new[]
        {
            "Cadastre seus serviços com o preço e o tempo de cada um.",
            "Em Agenda, confira os dias e horários em que você atende.",
            "Mande o seu link de agendamento para os clientes marcarem sozinhos.",
        },
        _ => new[]
        {
            "Cadastre seus produtos com o preço e a quantidade em estoque.",
            "Abra o caixa no começo do dia.",
            "Registre a sua primeira venda em Vendas.",
        },
    };

    private static string Assinatura => "Um abraço,\nJosiana, do NexoGestão";
    private static string AssinaturaHtml => "<p>Um abraço,<br>Josiana, do NexoGestão</p>";

    private static (string Texto, string Html) LinhaWhatsApp(string whatsApp, string frase)
    {
        var ler = WhatsAppParaLer(whatsApp);
        return ($"{frase} Fale comigo no WhatsApp {ler}: https://wa.me/{whatsApp}",
            $"<p>{H(frase)} Fale comigo no WhatsApp <a href=\"https://wa.me/{whatsApp}\">{H(ler)}</a>.</p>");
    }

    public static Mensagem BoasVindas(string? nomePessoa, string nomeLoja, TipoNegocio? tipo, DateTime? testeAte, string site, string whatsApp)
    {
        var nome = PrimeiroNome(nomePessoa);
        var ola = nome.Length > 0 ? $"Olá, {nome}!" : "Olá!";
        var passos = PrimeirosPassos(tipo);
        var teste = testeAte is { } fim
            ? $"Você tem {Dias} dias para testar tudo de graça, até {DataBr(fim)}."
            : "Sua conta já está liberada.";
        var (zapTexto, zapHtml) = LinhaWhatsApp(whatsApp, "Quer contratar o NexoGestão ou ficou com alguma dúvida?");
        var assunto = $"Boas-vindas ao NexoGestão, {nomeLoja}!";
        var texto =
            $"{ola}\n\n" +
            $"Obrigada por cadastrar a {nomeLoja} no NexoGestão. {teste}\n\n" +
            "Para começar:\n" +
            string.Join("\n", passos.Select((p, i) => $"{i + 1}. {p}")) + "\n\n" +
            $"Entrar no sistema: {site}/login\n\n" +
            zapTexto + "\n\n" + Assinatura;
        var html =
            $"<p>{H(ola)}</p>" +
            $"<p>Obrigada por cadastrar a <b>{H(nomeLoja)}</b> no NexoGestão. {H(teste)}</p>" +
            "<p><b>Para começar:</b></p><ol>" + string.Concat(passos.Select(p => $"<li>{H(p)}</li>")) + "</ol>" +
            $"<p><a href=\"{H(site)}/login\" style=\"display:inline-block;padding:12px 20px;background:#7c3aed;color:#fff;border-radius:12px;text-decoration:none\">Entrar no NexoGestão</a></p>" +
            zapHtml + AssinaturaHtml;
        return new Mensagem(assunto, texto, html);
    }

    public static Mensagem FaltaUmDiaParaDona(string? nomePessoa, string nomeLoja, DateTime testeAte, string site, string whatsApp)
    {
        var nome = PrimeiroNome(nomePessoa);
        var ola = nome.Length > 0 ? $"Olá, {nome}!" : "Olá!";
        var (zapTexto, zapHtml) = LinhaWhatsApp(whatsApp, "Para continuar usando, é só contratar.");
        var assunto = $"NexoGestão: o teste grátis da {nomeLoja} acaba amanhã";
        var corpo = $"O teste grátis da {nomeLoja} no NexoGestão acaba amanhã, {DataBr(testeAte)}. Depois disso o acesso fica pausado, mas nada do que você cadastrou é apagado.";
        var texto = $"{ola}\n\n{corpo}\n\n{zapTexto}\n\nEntrar no sistema: {site}/login\n\n{Assinatura}";
        var html = $"<p>{H(ola)}</p><p>{H(corpo)}</p>{zapHtml}<p><a href=\"{H(site)}/login\">Entrar no NexoGestão</a></p>{AssinaturaHtml}";
        return new Mensagem(assunto, texto, html);
    }

    public static Mensagem FaltaUmDiaParaAdmin(string nomeLoja, string? nomePessoa, string? email, string? telefone, DateTime testeAte, string site)
    {
        var assunto = $"NexoGestão: teste grátis de {nomeLoja} acaba amanhã ({DataBr(testeAte)})";
        var zap = WhatsAppUtil.Normalizar(telefone);
        var texto =
            $"O teste grátis de {nomeLoja} acaba amanhã, {DataBr(testeAte)}.\n\n" +
            $"Nome: {nomePessoa ?? "-"}\nE-mail: {email ?? "-"}\nTelefone: {telefone ?? "-"}\n\n" +
            $"Em Novos clientes você pode prorrogar, liberar ou bloquear: {site}/admin/novos-clientes";
        var html =
            $"<p>O teste grátis de <b>{H(nomeLoja)}</b> acaba amanhã, {DataBr(testeAte)}.</p>" +
            $"<p><b>Nome:</b> {H(nomePessoa ?? "-")}<br><b>E-mail:</b> {H(email ?? "-")}<br><b>Telefone:</b> " +
            (zap is null ? H(telefone ?? "-") : $"<a href=\"https://wa.me/{zap}\">{H(telefone)}</a>") + "</p>" +
            $"<p><a href=\"{H(site)}/admin/novos-clientes\">Prorrogar, liberar ou bloquear em Novos clientes</a></p>";
        return new Mensagem(assunto, texto, html);
    }

    // Manda o aviso de "falta 1 dia" para cada loja em teste que entrou no último dia e ainda não foi avisada.
    // Marca a loja como avisada só quando o envio está ligado, para não perder o aviso se o e-mail estiver desligado.
    public static async Task<int> EnviarAvisosAsync(AppDbContext context, IEnvioDeEmail? email, IConfiguration? configuracao, DateTime agora)
    {
        if (email is null || !email.Configurado)
            return 0;
        var limite = agora.AddDays(1);
        var lojas = await context.Empresas
            .Where(e => !e.Bloqueada && e.TesteAte != null && e.TesteAte > agora && e.TesteAte <= limite && e.AvisoFimTesteEm == null)
            .ToListAsync();
        if (lojas.Count == 0)
            return 0;

        var site = configuracao?["Site:Url"]?.Trim().TrimEnd('/') is { Length: > 0 } u ? u : OrigensPermitidas.Producao[0];
        var whatsApp = WhatsAppDoSuporte(configuracao);
        var admins = AdminMaster.Lista(configuracao);
        foreach (var loja in lojas)
        {
            var donos = await context.MembrosEmpresa.AsNoTracking()
                .Where(m => m.EmpresaId == loja.Id && m.Papel == PapelUsuario.Dono)
                .Join(context.Users, m => m.UsuarioId, u => u.Id, (m, u) => new { u.Id, u.Email, u.PhoneNumber })
                .ToListAsync();
            var ids = donos.Select(d => d.Id).ToList();
            var nomes = await context.UserClaims.AsNoTracking()
                .Where(c => ids.Contains(c.UserId) && c.ClaimType == NexoGestao.Api.Auth.AuthController.ClaimNome)
                .ToDictionaryAsync(c => c.UserId, c => c.ClaimValue);
            foreach (var d in donos.Where(d => d.Email is not null && !EmailDeTeste(d.Email) && !admins.Contains(d.Email!)))
            {
                var m = FaltaUmDiaParaDona(nomes.GetValueOrDefault(d.Id), loja.Nome, loja.TesteAte!.Value, site, whatsApp);
                await email.EnviarAsync(d.Email!, m.Assunto, m.Texto, m.Html);
            }
            var primeiro = donos.FirstOrDefault();
            if (primeiro is not null && !EmailDeTeste(primeiro.Email))
            {
                var a = FaltaUmDiaParaAdmin(loja.Nome, nomes.GetValueOrDefault(primeiro.Id), primeiro.Email, primeiro.PhoneNumber, loja.TesteAte!.Value, site);
                foreach (var para in admins)
                    await email.EnviarAsync(para, a.Assunto, a.Texto, a.Html);
            }
            loja.AvisoFimTesteEm = agora;
        }
        await context.SaveChangesAsync();
        return lojas.Count;
    }
}

public class AvisosDoTesteGratisService : BackgroundService
{
    private readonly IServiceScopeFactory _escopos;
    private readonly ILogger<AvisosDoTesteGratisService> _log;

    public AvisosDoTesteGratisService(IServiceScopeFactory escopos, ILogger<AvisosDoTesteGratisService> log)
    {
        _escopos = escopos;
        _log = log;
    }

    // Confere a cada 6 horas (e 1 minuto depois de ligar). O aviso vale para quem está a menos de 1 dia do fim do
    // teste, então 6 horas ainda pegam todo mundo com folga. Antes era a cada 30 minutos, mas agora a API fica
    // acordada o dia todo (.github/workflows/manter-acordado.yml) e acordar o banco Neon de meia em meia hora
    // gastaria umas 30 das 100 horas grátis de computação por mês.
    protected override async Task ExecuteAsync(CancellationToken parar)
    {
        try
        {
            await Task.Delay(TimeSpan.FromMinutes(1), parar);
            using var relogio = new PeriodicTimer(TimeSpan.FromHours(6));
            do
            {
                try
                {
                    using var escopo = _escopos.CreateScope();
                    var p = escopo.ServiceProvider;
                    var n = await TesteGratis.EnviarAvisosAsync(p.GetRequiredService<AppDbContext>(), p.GetService<IEnvioDeEmail>(), p.GetService<IConfiguration>(), DateTime.UtcNow);
                    if (n > 0)
                        _log.LogInformation("Teste grátis: aviso de último dia enviado para {Lojas} loja(s).", n);
                }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    _log.LogWarning(e, "Falha ao mandar os avisos do teste grátis; tenta de novo em 6 horas.");
                }
            } while (await relogio.WaitForNextTickAsync(parar));
        }
        catch (OperationCanceledException) { }
    }
}

// Loja parada: a recusa de acesso (Forbid) vira 402 com uma mensagem própria, para o site mostrar a tela de contratar.
public class AcessoBloqueadoFilter : Microsoft.AspNetCore.Mvc.Filters.IAsyncAlwaysRunResultFilter
{
    public async Task OnResultExecutionAsync(Microsoft.AspNetCore.Mvc.Filters.ResultExecutingContext contexto, Microsoft.AspNetCore.Mvc.Filters.ResultExecutionDelegate proximo)
    {
        if (contexto.HttpContext.Items.ContainsKey(TesteGratis.ChaveBloqueio)
            && contexto.Result is Microsoft.AspNetCore.Mvc.ForbidResult or Microsoft.AspNetCore.Mvc.ObjectResult { StatusCode: 403 })
        {
            contexto.Result = new Microsoft.AspNetCore.Mvc.ObjectResult(new
            {
                mensagem = "O teste grátis desta loja terminou. Seus dados estão guardados: fale com o NexoGestão para continuar usando.",
                codigo = TesteGratis.CodigoBloqueio,
            }) { StatusCode = StatusCodes.Status402PaymentRequired };
        }
        await proximo();
    }
}
