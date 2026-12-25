using System.Net;
using Microsoft.Extensions.Primitives;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// O IP gravado no Monitor > Acessos e usado nos limites tem que ser o da pessoa, não o do proxy do Render.
public class IpDoVisitanteTests
{
    private static string? Ip(string conexao, params string[] encaminhado) =>
        IpDoVisitante.Descobrir(IPAddress.Parse(conexao), new StringValues(encaminhado))?.ToString();

    [Fact]
    public void Pula_os_enderecos_internos_do_render_e_pega_o_da_pessoa()
    {
        Assert.Equal("200.150.10.1", Ip("10.201.3.4", "200.150.10.1, 10.204.7.8"));
        Assert.Equal("200.150.10.1", Ip("10.201.3.4", "200.150.10.1, 10.204.7.8, 10.1.1.1"));
    }

    [Fact]
    public void Pula_tambem_a_borda_da_cloudflare()
    {
        Assert.Equal("189.40.1.2", Ip("10.0.0.9", "189.40.1.2, 172.70.10.5, 10.0.0.3"));       // 172.64.0.0/13 é da Cloudflare
        Assert.Equal("2804:14c::1", Ip("10.0.0.9", "2804:14c::1, 2606:4700::6810:1"));
    }

    [Fact]
    public void Endereco_inventado_no_comeco_da_lista_e_ignorado()
    {
        Assert.Equal("200.150.10.1", Ip("10.201.3.4", "8.8.8.8, 200.150.10.1, 10.204.7.8"));
    }

    [Fact]
    public void Conexao_direta_de_fora_nao_confia_no_cabecalho()
    {
        Assert.Null(Ip("200.150.10.1", "8.8.8.8"));
    }

    [Fact]
    public void Lista_so_com_internos_ou_estranha_mantem_a_conexao()
    {
        Assert.Null(Ip("10.0.0.1", "10.0.0.2, 192.168.0.3"));
        Assert.Null(Ip("10.0.0.1", "isso não é ip, 10.0.0.2"));
        Assert.Null(IpDoVisitante.Descobrir(IPAddress.Parse("10.0.0.1"), StringValues.Empty));
    }

    [Fact]
    public void Aceita_porta_e_varios_cabecalhos()
    {
        Assert.Equal("200.150.10.1", Ip("10.0.0.1", "200.150.10.1:51234", "10.0.0.2"));
    }
}
