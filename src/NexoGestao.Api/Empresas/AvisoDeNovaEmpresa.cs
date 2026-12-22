using System.Net;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Empresas;

// Avisa a administradora (e-mails de Admin__Emails) a cada loja nova cadastrada: nome, ramo, e-mail e telefone de
// quem criou, para ela poder chamar a pessoa no WhatsApp. Vai pelo mesmo envio do "Esqueci minha senha" (Brevo).
// Quando a própria administradora cria uma empresa de teste, não avisa.
public static class AvisoDeNovaEmpresa
{
    public static string NomeDoRamo(TipoNegocio? tipo) => tipo switch
    {
        TipoNegocio.Beleza => "Beleza (salão)",
        TipoNegocio.Alimentacao => "Alimentação",
        TipoNegocio.Comercio => "Varejo (loja)",
        TipoNegocio.Servicos => "Serviços gerais",
        TipoNegocio.Saude => "Saúde",
        _ => "sem ramo",
    };

    public record Mensagem(string Assunto, string Texto, string Html);

    public static Mensagem Montar(string nomeEmpresa, TipoNegocio? tipo, string? nomePessoa, string? emailDono, string? telefone, int totalEmpresas, string? enderecoSite)
    {
        var ramo = NomeDoRamo(tipo);
        var assunto = $"NexoGestão: nova loja cadastrada ({nomeEmpresa})";
        var linhaTelefone = string.IsNullOrWhiteSpace(telefone) ? "não informado" : telefone;
        var texto =
            $"Uma loja nova se cadastrou no NexoGestão.\n\n" +
            $"Loja: {nomeEmpresa}\nRamo: {ramo}\nNome: {nomePessoa ?? "-"}\nE-mail: {emailDono ?? "-"}\nTelefone: {linhaTelefone}\n\n" +
            $"Agora são {totalEmpresas} lojas no sistema." +
            (enderecoSite is null ? "" : $"\n\nVeja todos os cadastros em {enderecoSite}/admin/novos-clientes");

        string H(string? v) => WebUtility.HtmlEncode(v ?? "-");
        var whats = WhatsAppUtil.Normalizar(telefone);
        var linkWhats = whats is null ? H(linhaTelefone) : $"<a href=\"https://wa.me/{whats}\">{H(telefone)}</a>";
        var html =
            $"<p>Uma loja nova se cadastrou no NexoGestão.</p>" +
            $"<p><b>Loja:</b> {H(nomeEmpresa)}<br><b>Ramo:</b> {H(ramo)}<br><b>Nome:</b> {H(nomePessoa)}<br><b>E-mail:</b> {H(emailDono)}<br><b>Telefone:</b> {linkWhats}</p>" +
            $"<p>Agora são {totalEmpresas} lojas no sistema.</p>" +
            (enderecoSite is null ? "" : $"<p><a href=\"{H(enderecoSite)}/admin/novos-clientes\">Ver todos os cadastros</a></p>");
        return new Mensagem(assunto, texto, html);
    }
}
