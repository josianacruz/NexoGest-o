using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

public class ManterAcordadoTests
{
    [Theory]
    [InlineData("https://nexogestao.onrender.com", "https://nexogestao.onrender.com/health")]
    [InlineData("https://nexogestao.onrender.com/", "https://nexogestao.onrender.com/health")]
    [InlineData(" https://nexogestao.onrender.com ", "https://nexogestao.onrender.com/health")]
    public void VisitaOHealthDoEnderecoPublico(string endereco, string esperado)
    {
        Assert.Equal(esperado, ManterAcordado.EnderecoDaVisita(endereco)?.ToString());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("nao-e-endereco")]
    [InlineData("http://nexogestao.onrender.com")]
    public void ForaDoRenderNaoFazNada(string? endereco)
    {
        Assert.Null(ManterAcordado.EnderecoDaVisita(endereco));
    }

    [Fact]
    public void VisitaAntesDosQuinzeMinutosDoRender()
    {
        Assert.True(ManterAcordado.Intervalo < TimeSpan.FromMinutes(15));
    }

    // Horários em UTC; Brasília é UTC-3. Acordada só das 8h às 18h de Brasília (11h às 21h UTC).
    [Theory]
    [InlineData(10, 55, false)] // 7h55 em Brasília: ainda dormindo
    [InlineData(11, 0, true)]   // 8h em Brasília: acorda
    [InlineData(15, 0, true)]   // meio-dia em Brasília
    [InlineData(20, 55, true)]  // 17h55 em Brasília: última visita do dia
    [InlineData(21, 0, false)]  // 18h em Brasília: deixa dormir
    [InlineData(3, 0, false)]   // meia-noite em Brasília
    public void SoFicaAcordadaDeDia(int horaUtc, int minutoUtc, bool esperado)
    {
        var agora = new DateTimeOffset(2026, 12, 31, horaUtc, minutoUtc, 0, TimeSpan.Zero);
        Assert.Equal(esperado, ManterAcordado.DentroDoHorario(agora));
    }
}
