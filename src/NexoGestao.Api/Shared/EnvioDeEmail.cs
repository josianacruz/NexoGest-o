using System.Net;
using System.Net.Mail;

namespace NexoGestao.Api.Shared;

// Envio de e-mail (hoje só para "Esqueci minha senha"). Usa SMTP, que já vem no .NET: nada para instalar.
// Jeito mais simples e grátis: um Gmail com "senha de app" (até 500 e-mails por dia). Variáveis no Render:
//   Email__Usuario   = o Gmail que vai enviar (ex.: nexogestao.suporte@gmail.com)
//   Email__Senha     = a senha de app de 16 letras gerada no Google (NÃO é a senha normal do Gmail)
//   Email__SmtpHost  = opcional (padrão smtp.gmail.com) — serve para trocar por outro serviço, como o Brevo
//   Email__SmtpPorta = opcional (padrão 587)
// Sem Email__Usuario e Email__Senha, nada é enviado e a tela avisa que o envio ainda não está ligado.
public interface IEnvioDeEmail
{
    bool Configurado { get; }
    Task EnviarAsync(string para, string assunto, string texto, string html);
}

public class SmtpEnvioDeEmail : IEnvioDeEmail
{
    private readonly IConfiguration _configuracao;
    private readonly ILogger<SmtpEnvioDeEmail> _log;

    public SmtpEnvioDeEmail(IConfiguration configuracao, ILogger<SmtpEnvioDeEmail> log)
    {
        _configuracao = configuracao;
        _log = log;
    }

    public bool Configurado => !string.IsNullOrWhiteSpace(_configuracao["Email:Usuario"]) && !string.IsNullOrWhiteSpace(_configuracao["Email:Senha"]);

    public async Task EnviarAsync(string para, string assunto, string texto, string html)
    {
        if (!Configurado)
            return;
        var usuario = _configuracao["Email:Usuario"]!.Trim();
        var remetente = _configuracao["Email:Remetente"]?.Trim() is { Length: > 0 } r ? r : usuario;
        var porta = int.TryParse(_configuracao["Email:SmtpPorta"], out var p) && p > 0 ? p : 587;
        var host = _configuracao["Email:SmtpHost"]?.Trim() is { Length: > 0 } h ? h : "smtp.gmail.com";

        using var mensagem = new MailMessage { From = new MailAddress(remetente, "NexoGestão"), Subject = assunto, Body = texto, IsBodyHtml = false };
        mensagem.To.Add(para);
        mensagem.AlternateViews.Add(AlternateView.CreateAlternateViewFromString(html, System.Text.Encoding.UTF8, "text/html"));
        using var smtp = new SmtpClient(host, porta)
        {
            EnableSsl = true,
            Credentials = new NetworkCredential(usuario, _configuracao["Email:Senha"]!.Replace(" ", "")),
            Timeout = 15000,
        };
        try
        {
            await smtp.SendMailAsync(mensagem);
        }
        catch (Exception ex)
        {
            // Nunca registra o e-mail de quem pediu: só o tipo do erro.
            _log.LogWarning("Falha ao enviar e-mail ({Tipo}).", ex.GetType().Name);
        }
    }
}
