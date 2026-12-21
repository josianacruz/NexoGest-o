using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// O Render grátis bloqueia SMTP: o e-mail do "Esqueci minha senha" sai pelo Brevo, pela internet comum (HTTPS).
public class EnvioPeloBrevoTests
{
    private sealed class Gravador : HttpMessageHandler
    {
        public List<(HttpRequestMessage Pedido, string Corpo)> Pedidos { get; } = new();
        public HttpStatusCode Resposta { get; set; } = HttpStatusCode.Created;

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Pedidos.Add((request, request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken)));
            return new HttpResponseMessage(Resposta) { Content = new StringContent("{}") };
        }
    }

    private static (SmtpEnvioDeEmail Envio, Gravador Rede) Montar(params (string, string)[] itens)
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(itens.ToDictionary(i => i.Item1, i => (string?)i.Item2)).Build();
        var rede = new Gravador();
        return (new SmtpEnvioDeEmail(new HttpClient(rede), config, NullLogger<SmtpEnvioDeEmail>.Instance), rede);
    }

    [Fact]
    public async Task Com_chave_do_brevo_envia_pela_api_com_remetente_e_destinatario_certos()
    {
        var (envio, rede) = Montar(("Brevo:ApiKey", "xkeysib-teste"), ("Email:Remetente", "dona.do.sistema@gmail.com"));
        Assert.True(envio.Configurado);

        await envio.EnviarAsync("cliente@salao.com", "Assunto", "texto", "<p>html</p>");

        var (pedido, corpo) = Assert.Single(rede.Pedidos);
        Assert.Equal(HttpMethod.Post, pedido.Method);
        Assert.Equal(SmtpEnvioDeEmail.EnderecoBrevo, pedido.RequestUri!.ToString());
        Assert.Equal("xkeysib-teste", pedido.Headers.GetValues("api-key").Single());
        using var json = JsonDocument.Parse(corpo);
        Assert.Equal("dona.do.sistema@gmail.com", json.RootElement.GetProperty("sender").GetProperty("email").GetString());
        Assert.Equal("cliente@salao.com", json.RootElement.GetProperty("to")[0].GetProperty("email").GetString());
        Assert.Equal("Assunto", json.RootElement.GetProperty("subject").GetString());
        Assert.Equal("<p>html</p>", json.RootElement.GetProperty("htmlContent").GetString());
    }

    [Fact]
    public async Task Brevo_vale_mais_que_o_gmail_e_usa_o_email_do_gmail_como_remetente()
    {
        // Ela já tem Email__Usuario e Email__Senha (Gmail) no Render: com a chave do Brevo, vai pelo Brevo e não tenta SMTP.
        var (envio, rede) = Montar(("Brevo:ApiKey", "xkeysib-teste"), ("Email:Usuario", "dona.do.sistema@gmail.com"), ("Email:Senha", "abcd efgh ijkl mnop"));
        Assert.True(envio.UsaBrevo);
        await envio.EnviarAsync("cliente@salao.com", "A", "t", "<p>h</p>");
        var (_, corpo) = Assert.Single(rede.Pedidos);
        Assert.Contains("dona.do.sistema@gmail.com", corpo);
    }

    [Fact]
    public async Task Recusa_do_brevo_nao_derruba_o_servidor()
    {
        var (envio, rede) = Montar(("Brevo:ApiKey", "chave-errada"), ("Email:Remetente", "x@gmail.com"));
        rede.Resposta = HttpStatusCode.Unauthorized;
        await envio.EnviarAsync("cliente@salao.com", "A", "t", "<p>h</p>");   // não lança
        Assert.Single(rede.Pedidos);
    }

    [Fact]
    public async Task Sem_chave_nem_gmail_nao_esta_ligado_e_nao_envia()
    {
        var (envio, rede) = Montar();
        Assert.False(envio.Configurado);
        await envio.EnviarAsync("cliente@salao.com", "A", "t", "<p>h</p>");
        Assert.Empty(rede.Pedidos);

        // Só a chave, sem remetente: não dá para enviar pelo Brevo.
        var (soChave, _) = Montar(("Brevo:ApiKey", "xkeysib-teste"));
        Assert.False(soChave.Configurado);
    }
}
