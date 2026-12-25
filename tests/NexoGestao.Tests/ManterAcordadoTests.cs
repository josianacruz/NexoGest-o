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
}
