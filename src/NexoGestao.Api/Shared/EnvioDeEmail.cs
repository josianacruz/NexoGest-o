using System.Net;
using System.Net.Http.Json;
using System.Net.Mail;

namespace NexoGestao.Api.Shared;

// Envio de e-mail (hoje só para "Esqueci minha senha").
//
// Jeito principal: Brevo (grátis, 300 e-mails por dia), pela internet comum (HTTPS). O Render grátis BLOQUEIA o envio
// por SMTP (portas 25, 465 e 587) desde 2025, por isso o Gmail não funciona lá. Variáveis no Render:
//   Brevo__ApiKey    = a chave de API criada no Brevo (começa com "xkeysib-")
//   Email__Remetente = o e-mail confirmado no Brevo como remetente (ex.: o seu Gmail)
//
// Reserva: SMTP (Gmail com senha de app ou outro serviço), só em servidor que libera SMTP (ex.: Render pago):
//   Email__Usuario, Email__Senha, e opcionais Email__SmtpHost (padrão smtp.gmail.com) e Email__SmtpPorta (padrão 587).
// Com as duas configuradas, vale o Brevo. Sem nenhuma, nada é enviado e a tela avisa que o envio não está ligado.
public interface IEnvioDeEmail
{
    bool Configurado { get; }
    Task EnviarAsync(string para, string assunto, string texto, string html);
}

public class SmtpEnvioDeEmail : IEnvioDeEmail
{
    public const string EnderecoBrevo = "https://api.brevo.com/v3/smtp/email";

    private readonly IConfiguration _configuracao;
    private readonly ILogger<SmtpEnvioDeEmail> _log;
    private readonly HttpClient _http;

    public SmtpEnvioDeEmail(HttpClient http, IConfiguration configuracao, ILogger<SmtpEnvioDeEmail> log)
    {
        _http = http;
        _configuracao = configuracao;
        _log = log;
    }

    private string? ChaveBrevo => _configuracao["Brevo:ApiKey"]?.Trim() is { Length: > 0 } c ? c : null;
    private string? Remetente => _configuracao["Email:Remetente"]?.Trim() is { Length: > 0 } r ? r : _configuracao["Email:Usuario"]?.Trim() is { Length: > 0 } u ? u : null;

    public bool UsaBrevo => ChaveBrevo is not null && Remetente is not null;
    private bool UsaSmtp => !string.IsNullOrWhiteSpace(_configuracao["Email:Usuario"]) && !string.IsNullOrWhiteSpace(_configuracao["Email:Senha"]);

    public bool Configurado => UsaBrevo || UsaSmtp;

    public async Task EnviarAsync(string para, string assunto, string texto, string html)
    {
        try
        {
            if (UsaBrevo)
                await EnviarPeloBrevoAsync(para, assunto, texto, html);
            else if (UsaSmtp)
                await EnviarPorSmtpAsync(para, assunto, texto, html);
        }
        catch (Exception ex)
        {
            // Nunca registra o e-mail de quem pediu nem a chave: só o tipo do erro.
            _log.LogWarning("Falha ao enviar e-mail ({Tipo}).", ex.GetType().Name);
        }
    }

    private async Task EnviarPeloBrevoAsync(string para, string assunto, string texto, string html)
    {
        using var pedido = new HttpRequestMessage(HttpMethod.Post, EnderecoBrevo)
        {
            Content = JsonContent.Create(new
            {
                sender = new { name = "NexoGestão", email = Remetente },
                to = new[] { new { email = para } },
                subject = assunto,
                htmlContent = html,
                textContent = texto,
            }),
        };
        pedido.Headers.Add("api-key", ChaveBrevo);
        pedido.Headers.Accept.ParseAdd("application/json");
        using var resposta = await _http.SendAsync(pedido);
        if (!resposta.IsSuccessStatusCode)
            _log.LogWarning("O Brevo recusou o e-mail (status {Status}). Confira Brevo__ApiKey e se o remetente está confirmado no Brevo.", (int)resposta.StatusCode);
    }

    private async Task EnviarPorSmtpAsync(string para, string assunto, string texto, string html)
    {
        var usuario = _configuracao["Email:Usuario"]!.Trim();
        var porta = int.TryParse(_configuracao["Email:SmtpPorta"], out var p) && p > 0 ? p : 587;
        var host = _configuracao["Email:SmtpHost"]?.Trim() is { Length: > 0 } h ? h : "smtp.gmail.com";

        using var mensagem = new MailMessage { From = new MailAddress(Remetente ?? usuario, "NexoGestão"), Subject = assunto, Body = texto, IsBodyHtml = false };
        mensagem.To.Add(para);
        mensagem.AlternateViews.Add(AlternateView.CreateAlternateViewFromString(html, System.Text.Encoding.UTF8, "text/html"));
        using var smtp = new SmtpClient(host, porta)
        {
            EnableSsl = true,
            Credentials = new NetworkCredential(usuario, _configuracao["Email:Senha"]!.Replace(" ", "")),
            Timeout = 15000,
        };
        await smtp.SendMailAsync(mensagem);
    }
}
