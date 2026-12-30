using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Agenda;
using NexoGestao.Api.ContasReceber;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Aviso de fiado no sininho: vence hoje, venceu e não foi pago, prorrogar (avisa de novo na nova data)
// e pagar (o aviso sai). Um aviso por conta por dia e só para quem tem o módulo Cobranças.
public class AvisosDeFiadoTests
{
    // 30/12/2026 às 15h em Brasília (18h UTC).
    private static readonly DateTime Agora = new(2026, 12, 30, 18, 0, 0, DateTimeKind.Utc);
    private static readonly DateTime Hoje = new(2026, 12, 30, 0, 0, 0, DateTimeKind.Utc);

    private static ControllerContext Pessoa(string id)
    {
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        return new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, id) }, "teste")),
                RequestServices = new ServiceCollection().AddSingleton<IConfiguration>(cfg).BuildServiceProvider(),
            },
        };
    }

    private record Loja(AppDbContext Db, int VenceHoje, int Vencida, int NoFuturo);

    private static async Task<Loja> LojaComFiado(string perfil = "Loja", string perfilDaOutra = "Loja")
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(w => w.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.InMemoryEventId.TransactionIgnoredWarning)).Options);
        var empresa = new Empresa { Id = 1, Nome = "Loja" };
        var outra = new Empresa { Id = 2, Nome = "Outra" };
        db.Empresas.AddRange(empresa, outra);
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "outra", EmpresaId = 2, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, empresa, perfil);
        await AplicadorDePerfil.AplicarAsync(db, outra, perfilDaOutra);

        var dani = new Cliente { EmpresaId = 1, Nome = "Dani", Telefone = "(16) 99999-0000" };
        var mary = new Cliente { EmpresaId = 1, Nome = "Mary" };
        var ana = new Cliente { EmpresaId = 1, Nome = "Ana" };
        db.Clientes.AddRange(dani, mary, ana);
        await db.SaveChangesAsync();
        var vendas = new[] { new Venda { EmpresaId = 1, ClienteId = dani.Id, Total = 25 }, new Venda { EmpresaId = 1, ClienteId = mary.Id, Total = 40 }, new Venda { EmpresaId = 1, ClienteId = ana.Id, Total = 10 } };
        db.Vendas.AddRange(vendas);
        await db.SaveChangesAsync();
        var venceHoje = new ContaReceber { EmpresaId = 1, ClienteId = dani.Id, VendaId = vendas[0].Id, ValorOriginal = 25, ValorPendente = 25, DataVencimento = Hoje };
        var vencida = new ContaReceber { EmpresaId = 1, ClienteId = mary.Id, VendaId = vendas[1].Id, ValorOriginal = 40, ValorPendente = 40, DataVencimento = Hoje.AddDays(-5) };
        var noFuturo = new ContaReceber { EmpresaId = 1, ClienteId = ana.Id, VendaId = vendas[2].Id, ValorOriginal = 10, ValorPendente = 10, DataVencimento = Hoje.AddDays(3) };
        db.ContasReceber.AddRange(venceHoje, vencida, noFuturo);
        await db.SaveChangesAsync();
        return new Loja(db, venceHoje.Id, vencida.Id, noFuturo.Id);
    }

    private static async Task<List<Notificacao>> Avisos(AppDbContext db) =>
        await db.Notificacoes.IgnoreQueryFilters().Where(n => n.Tipo == TiposNotificacao.Fiado).OrderBy(n => n.Id).ToListAsync();

    [Fact]
    public async Task Avisa_o_que_vence_hoje_e_o_vencido_e_nao_repete_no_mesmo_dia()
    {
        var l = await LojaComFiado();

        Assert.Equal(2, await AvisosDeFiado.AvisarAsync(l.Db, Agora));
        var avisos = await Avisos(l.Db);
        Assert.Equal(2, avisos.Count);
        var dani = avisos.Single(a => a.ContaReceberId == l.VenceHoje);
        Assert.Equal("Fiado de Dani vence hoje", dani.Titulo);
        Assert.Contains("R$ 25,00", dani.Texto);
        Assert.Contains("30/12", dani.Texto);
        var mary = avisos.Single(a => a.ContaReceberId == l.Vencida);
        Assert.Equal("Fiado de Mary venceu", mary.Titulo);
        Assert.Contains("venceu em 25/12 (há 5 dias)", mary.Texto);
        Assert.DoesNotContain(avisos, a => a.ContaReceberId == l.NoFuturo);

        // Depois de um deploy, a checagem roda de novo no mesmo dia: não repete.
        Assert.Equal(0, await AvisosDeFiado.AvisarAsync(l.Db, Agora.AddHours(2)));
        Assert.Equal(2, (await Avisos(l.Db)).Count);
    }

    [Fact]
    public async Task No_dia_seguinte_avisa_de_novo_e_o_aviso_de_ontem_sai_dos_nao_lidos()
    {
        var l = await LojaComFiado();
        await AvisosDeFiado.AvisarAsync(l.Db, Agora);

        Assert.Equal(2, await AvisosDeFiado.AvisarAsync(l.Db, Agora.AddDays(1)));
        var avisos = await Avisos(l.Db);
        var daDani = avisos.Where(a => a.ContaReceberId == l.VenceHoje).ToList();
        Assert.Equal(2, daDani.Count);
        Assert.True(daDani[0].Lida);
        Assert.False(daDani[1].Lida);
        Assert.Equal("Fiado de Dani venceu", daDani[1].Titulo);
        Assert.Contains("(ontem)", daDani[1].Texto);
        // Só um não lido por conta.
        Assert.Equal(2, avisos.Count(a => !a.Lida));
    }

    [Fact]
    public async Task Prorrogar_muda_o_vencimento_tira_o_aviso_e_ele_volta_na_nova_data()
    {
        var l = await LojaComFiado();
        await AvisosDeFiado.AvisarAsync(l.Db, Agora);
        var controller = new ContasReceberController(l.Db) { ControllerContext = Pessoa("dona") };

        // Hoje ou antes não pode.
        Assert.IsType<BadRequestObjectResult>(await controller.Prorrogar(1, l.VenceHoje, new ProrrogarContaRequest(DateTime.UtcNow.AddHours(-3).Date)));

        var amanha = DateTime.UtcNow.AddHours(-3).Date.AddDays(1);
        Assert.IsType<OkObjectResult>(await controller.Prorrogar(1, l.VenceHoje, new ProrrogarContaRequest(amanha)));
        var conta = await l.Db.ContasReceber.IgnoreQueryFilters().FirstAsync(c => c.Id == l.VenceHoje);
        Assert.Equal(amanha, conta.DataVencimento);
        Assert.Null(conta.AvisoVencimentoEm);
        Assert.All((await Avisos(l.Db)).Where(a => a.ContaReceberId == l.VenceHoje), a => Assert.True(a.Lida));

        // Na nova data, se não pagou, o aviso volta (como "vence hoje").
        var naNovaData = DateTime.SpecifyKind(amanha.AddHours(15), DateTimeKind.Utc);
        await AvisosDeFiado.AvisarAsync(l.Db, naNovaData);
        var novo = (await Avisos(l.Db)).Last(a => a.ContaReceberId == l.VenceHoje);
        Assert.False(novo.Lida);
        Assert.Equal("Fiado de Dani vence hoje", novo.Titulo);
    }

    [Fact]
    public async Task Prorrogar_conta_de_outra_loja_ou_ja_paga_nao_funciona()
    {
        var l = await LojaComFiado();
        var amanha = DateTime.UtcNow.AddHours(-3).Date.AddDays(1);

        var daOutra = new ContasReceberController(l.Db) { ControllerContext = Pessoa("outra") };
        Assert.IsType<ForbidResult>(await daOutra.Prorrogar(1, l.VenceHoje, new ProrrogarContaRequest(amanha)));
        Assert.IsType<NotFoundObjectResult>(await daOutra.Prorrogar(2, l.VenceHoje, new ProrrogarContaRequest(amanha)));

        var conta = await l.Db.ContasReceber.IgnoreQueryFilters().FirstAsync(c => c.Id == l.VenceHoje);
        conta.Status = StatusContaReceber.Pago;
        await l.Db.SaveChangesAsync();
        var controller = new ContasReceberController(l.Db) { ControllerContext = Pessoa("dona") };
        Assert.IsType<NotFoundObjectResult>(await controller.Prorrogar(1, l.VenceHoje, new ProrrogarContaRequest(amanha)));
    }

    [Fact]
    public async Task Pagar_tira_o_aviso_do_sininho_e_nao_avisa_mais()
    {
        var l = await LojaComFiado();
        await AvisosDeFiado.AvisarAsync(l.Db, Agora);
        var controller = new ContasReceberController(l.Db) { ControllerContext = Pessoa("dona") };

        Assert.IsType<OkObjectResult>(await controller.RegistrarPagamento(1, l.VenceHoje, new RegistrarPagamentoContaRequest(FormaPagamentoRecebido.Pix)));
        Assert.All((await Avisos(l.Db)).Where(a => a.ContaReceberId == l.VenceHoje), a => Assert.True(a.Lida));

        await AvisosDeFiado.AvisarAsync(l.Db, Agora.AddDays(1));
        Assert.Single(await Avisos(l.Db), a => a.ContaReceberId == l.VenceHoje);
    }

    [Fact]
    public async Task Sininho_mostra_o_fiado_com_telefone_e_situacao_so_para_quem_tem_Cobrancas()
    {
        var l = await LojaComFiado();
        await AvisosDeFiado.AvisarAsync(l.Db, Agora);

        var controller = new NotificacoesController(l.Db) { ControllerContext = Pessoa("dona") };
        var lista = JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(await controller.Listar(1)).Value);
        var dani = lista.EnumerateArray().Single(n => n.GetProperty("ContaReceberId").GetInt32() == l.VenceHoje);
        Assert.Equal("fiado", dani.GetProperty("Tipo").GetString());
        var fiado = dani.GetProperty("Fiado");
        Assert.Equal(25m, fiado.GetProperty("ValorPendente").GetDecimal());
        Assert.False(fiado.GetProperty("Pago").GetBoolean());
        Assert.Equal("(16) 99999-0000", fiado.GetProperty("ClienteTelefone").GetString());
        var contagem = JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(await controller.ContagemNaoLidas(1)).Value);
        Assert.Equal(2, contagem.GetProperty("quantidade").GetInt32());

        // Outra loja não vê.
        var daOutra = new NotificacoesController(l.Db) { ControllerContext = Pessoa("outra") };
        Assert.Empty(JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(await daOutra.Listar(2)).Value).EnumerateArray());
    }

    [Fact]
    public async Task Loja_sem_o_modulo_Cobrancas_nao_recebe_aviso_de_fiado()
    {
        // App Entrega não tem Cobranças.
        var l = await LojaComFiado(perfil: "Entrega");
        Assert.Equal(0, await AvisosDeFiado.AvisarAsync(l.Db, Agora));
        Assert.Empty(await Avisos(l.Db));
    }

    [Fact]
    public async Task Loja_bloqueada_nao_recebe_aviso()
    {
        var l = await LojaComFiado();
        var empresa = await l.Db.Empresas.IgnoreQueryFilters().FirstAsync(e => e.Id == 1);
        empresa.Bloqueada = true;
        await l.Db.SaveChangesAsync();
        Assert.Equal(0, await AvisosDeFiado.AvisarAsync(l.Db, Agora));
    }

    [Fact]
    public void Dia_da_loja_segue_o_horario_de_Brasilia()
    {
        // 30/12 às 23h em Brasília já é 31/12 em UTC, mas para a loja ainda é dia 30.
        Assert.Equal(Hoje, AvisosDeFiado.HojeNaLoja(new DateTime(2026, 12, 31, 2, 0, 0, DateTimeKind.Utc)));
        Assert.True(AvisosDeFiado.PrecisaAvisar(null, Hoje));
        Assert.False(AvisosDeFiado.PrecisaAvisar(Agora, Hoje));
        Assert.True(AvisosDeFiado.PrecisaAvisar(Agora.AddDays(-1), Hoje));
    }
}
