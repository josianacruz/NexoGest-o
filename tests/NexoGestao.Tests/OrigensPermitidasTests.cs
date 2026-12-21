using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// O site novo (nexogestao-app.vercel.app) não conseguia falar com a API porque a variável do Render não pegou.
public class OrigensPermitidasTests
{
    [Fact]
    public void Os_dois_enderecos_do_site_valem_mesmo_sem_a_variavel()
    {
        var o = OrigensPermitidas.Montar(null);
        Assert.Contains("https://nexo-gest-o-wheat.vercel.app", o);
        Assert.Contains("https://nexogestao-app.vercel.app", o);
        Assert.Contains("http://localhost:3000", o);
    }

    [Theory]
    [InlineData("https://outro.exemplo.com/")]
    [InlineData(" https://outro.exemplo.com ")]
    [InlineData("https://nexogestao-app.vercel.app/; https://outro.exemplo.com")]
    [InlineData("https://nexogestao-app.vercel.app https://outro.exemplo.com/")]
    public void Variavel_com_barra_no_fim_espaco_ou_ponto_e_virgula_funciona(string variavel)
    {
        var o = OrigensPermitidas.Montar(variavel);
        Assert.Contains("https://outro.exemplo.com", o);
        Assert.Contains("https://nexogestao-app.vercel.app", o);
        Assert.DoesNotContain(o, x => x.EndsWith('/') || x.Contains(' '));
        Assert.Equal(o.Length, o.Distinct(StringComparer.OrdinalIgnoreCase).Count());
    }
}
