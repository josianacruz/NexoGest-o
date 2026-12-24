using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Fiscal;
using Xunit;

namespace NexoGestao.Tests;

// Nota fiscal preparada e desligada: sem ligar e sem completar a configuração, nada emite e nada gasta.
public class FiscalTests
{
    private class ProvedorFalso : IProvedorFiscal
    {
        public int Chamadas;
        public Task<ResultadoDaNota> EmitirAsync(string token, PedidoDeNota pedido, CancellationToken ct)
        {
            Chamadas++;
            return Task.FromResult(new ResultadoDaNota(StatusNotaFiscal.Autorizada, "Cupom autorizado.", "123", new string('1', 44), "999"));
        }
    }

    private static ControllerContext Contexto(string usuario)
    {
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        var http = new DefaultHttpContext { RequestServices = new ServiceCollection().AddSingleton<IConfiguration>(cfg).BuildServiceProvider() };
        http.User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, usuario) }, "teste"));
        return new ControllerContext { HttpContext = http };
    }

    private static SegredoFiscal CofrePronto()
    {
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Fiscal:ChaveCriptografia"] = Convert.ToBase64String(new byte[32]),
        }).Build();
        return new SegredoFiscal(cfg);
    }

    private static async Task<AppDbContext> Loja()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.Add(new Empresa { Id = 1, Nome = "Depósito da Jô", TipoNegocio = TipoNegocio.Comercio });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "atendente", EmpresaId = 1, Papel = PapelUsuario.Atendente });
        db.Produtos.AddRange(
            new Produto { Id = 1, EmpresaId = 1, Nome = "Cerveja lata", Preco = 5m, Ncm = "22030000" },
            new Produto { Id = 2, EmpresaId = 1, Nome = "Sem NCM", Preco = 10m });
        db.Vendas.Add(new Venda
        {
            Id = 1,
            EmpresaId = 1,
            Total = 5m,
            FormaPagamento = "PIX",
            Itens = new List<ItemVenda> { new() { ProdutoId = 1, Quantidade = 1, PrecoUnitario = 5m } },
        });
        db.Vendas.Add(new Venda
        {
            Id = 2,
            EmpresaId = 1,
            Total = 10m,
            FormaPagamento = "PIX",
            Itens = new List<ItemVenda> { new() { ProdutoId = 2, Quantidade = 1, PrecoUnitario = 10m } },
        });
        await db.SaveChangesAsync();
        return db;
    }

    private static FiscalController Como(AppDbContext db, string usuario, IProvedorFiscal? provedor = null) =>
        new(db, CofrePronto(), provedor ?? new ProvedorFalso()) { ControllerContext = Contexto(usuario) };

    private static JsonElement Json(IActionResult r)
    {
        var valor = r switch
        {
            OkObjectResult ok => ok.Value,
            ObjectResult obj => obj.Value,
            _ => throw new Xunit.Sdk.XunitException("Resultado inesperado: " + r.GetType().Name),
        };
        return JsonSerializer.SerializeToElement(valor);
    }

    [Fact]
    public async Task Comeca_desligado_e_emitir_nao_chama_o_provedor()
    {
        var db = await Loja();
        var provedor = new ProvedorFalso();
        var cfg = Json(await Como(db, "dona", provedor).Obter(1));
        Assert.False(cfg.GetProperty("habilitado").GetBoolean());
        Assert.False(cfg.GetProperty("temCsc").GetBoolean());

        var nota = Json(await Como(db, "atendente", provedor).Emitir(1, 1, new EmitirNotaRequest(), default));
        Assert.Equal("NaoEmitida", nota.GetProperty("status").GetString());
        Assert.Equal(0, provedor.Chamadas);
    }

    [Fact]
    public async Task Ligar_sem_completar_e_recusado_e_segredo_nao_volta()
    {
        var db = await Loja();
        var pedido = new FiscalRequest(true, "Homologacao", "11.222.333/0001-81", "123456789", "Deposito da Jo LTDA", "SimplesNacional", 1, "1", "csc-secreto", "token-secreto", null, null, null);
        Assert.IsType<BadRequestObjectResult>(await Como(db, "dona").Salvar(1, pedido));

        var salvo = Json(await Como(db, "dona").Salvar(1, pedido with { Habilitado = false }));
        Assert.True(salvo.GetProperty("temCsc").GetBoolean());
        Assert.True(salvo.GetProperty("temTokenProvedor").GetBoolean());
        Assert.DoesNotContain("csc-secreto", salvo.GetRawText());
        Assert.DoesNotContain("token-secreto", salvo.GetRawText());
        var guardado = await db.ConfiguracoesFiscais.SingleAsync();
        Assert.NotEqual("csc-secreto", guardado.CscCriptografado);
        Assert.Equal("csc-secreto", CofrePronto().Revelar(guardado.CscCriptografado));
    }

    [Fact]
    public async Task Produto_sem_ncm_segura_o_cupom_com_aviso()
    {
        var db = await Loja();
        var nota = Json(await Como(db, "atendente").Emitir(1, 2, new EmitirNotaRequest(), default));
        Assert.Equal("Pendente", nota.GetProperty("status").GetString());
        Assert.Contains("Sem NCM", nota.GetProperty("mensagem").GetString());
    }

    [Fact]
    public void Cnpj_confere_os_digitos()
    {
        Assert.True(FiscalController.CnpjValido("11222333000181"));
        Assert.False(FiscalController.CnpjValido("11222333000182"));
        Assert.False(FiscalController.CnpjValido("11111111111111"));
    }
}
