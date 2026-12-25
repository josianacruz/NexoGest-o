using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Agenda;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Avisos de estoque no sininho de cada loja: acabou, ficou negativo, chegou no mínimo (na hora da venda)
// e parado há 30 dias (uma checagem por dia). Sem repetir o mesmo aviso e só para quem tem o módulo Produtos.
public class AvisosDeEstoqueTests
{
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

    private record Loja(AppDbContext Db, int Pulseira, int Brinco, int Anel);

    private static async Task<Loja> LojaComEstoque(string perfil = "Loja")
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(w => w.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.InMemoryEventId.TransactionIgnoredWarning)).Options);
        var empresa = new Empresa { Id = 1, Nome = "Loja" };
        db.Empresas.AddRange(empresa, new Empresa { Id = 2, Nome = "Outra" });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "outra", EmpresaId = 2, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, empresa, perfil);
        var pulseira = new Produto { EmpresaId = 1, Nome = "Pulseira", Preco = 20, Estoque = 2, EstoqueMinimo = 0 };
        var brinco = new Produto { EmpresaId = 1, Nome = "Brinco", Preco = 15, Estoque = 5, EstoqueMinimo = 3 };
        var anel = new Produto { EmpresaId = 1, Nome = "Anel", Preco = 30, Estoque = 0 };
        db.Produtos.AddRange(pulseira, brinco, anel);
        await db.SaveChangesAsync();
        return new Loja(db, pulseira.Id, brinco.Id, anel.Id);
    }

    // A baixa da venda como o VendasController faz (a trava FOR UPDATE do Postgres é conferida no roteiro E2E):
    // tira do estoque, grava a linha no kardex e salva. O aviso nasce nesse mesmo salvamento.
    private static async Task<IActionResult> Vender(AppDbContext db, int produtoId, int quantidade)
    {
        var p = await db.Produtos.IgnoreQueryFilters().FirstAsync(x => x.Id == produtoId);
        p.Estoque -= quantidade;
        await Kardex.RegistrarAsync(db, 1, TiposMovimentacao.Venda, -1, new[] { (produtoId, quantidade, 0, (int?)null) }, null, "dona");
        await db.SaveChangesAsync();
        return new OkObjectResult(null);
    }

    private static async Task<List<Notificacao>> Avisos(AppDbContext db) =>
        await db.Notificacoes.IgnoreQueryFilters().Where(n => n.Tipo == TiposNotificacao.Estoque).OrderBy(n => n.Id).ToListAsync();

    [Fact]
    public async Task Avisa_uma_vez_quando_chega_no_minimo_e_de_novo_quando_acaba()
    {
        var l = await LojaComEstoque();

        Assert.IsType<OkObjectResult>(await Vender(l.Db, l.Brinco, 1)); // 4: acima do mínimo (3)
        Assert.Empty(await Avisos(l.Db));

        Assert.IsType<OkObjectResult>(await Vender(l.Db, l.Brinco, 1)); // 3: no mínimo
        var avisos = await Avisos(l.Db);
        var aviso = Assert.Single(avisos);
        Assert.Equal("Brinco está acabando", aviso.Titulo);
        Assert.Equal(l.Brinco, aviso.ProdutoId);
        Assert.Equal(1, aviso.EmpresaId);

        Assert.IsType<OkObjectResult>(await Vender(l.Db, l.Brinco, 1)); // 2: ainda no mínimo, não repete
        Assert.Single(await Avisos(l.Db));

        Assert.IsType<OkObjectResult>(await Vender(l.Db, l.Brinco, 2)); // 0: acabou
        avisos = await Avisos(l.Db);
        Assert.Equal(2, avisos.Count);
        Assert.Equal("Brinco acabou", avisos[1].Titulo);
    }

    [Fact]
    public async Task Vender_sem_ter_cadastrado_avisa_para_conferir_a_contagem()
    {
        var l = await LojaComEstoque();

        Assert.IsType<OkObjectResult>(await Vender(l.Db, l.Anel, 1));

        var aviso = Assert.Single(await Avisos(l.Db));
        Assert.Equal("Anel: estoque negativo", aviso.Titulo);
        Assert.Contains("confira a contagem", aviso.Texto);
    }

    [Fact]
    public async Task Depois_de_repor_o_aviso_volta_a_valer()
    {
        var l = await LojaComEstoque();
        Assert.IsType<OkObjectResult>(await Vender(l.Db, l.Pulseira, 2)); // acabou
        Assert.Single(await Avisos(l.Db));

        // A dona repõe pelo cadastro (ajuste no kardex).
        var p = await l.Db.Produtos.IgnoreQueryFilters().FirstAsync(x => x.Id == l.Pulseira);
        p.Estoque = 3;
        Kardex.Registrar(l.Db, p, TiposMovimentacao.Ajuste, 3, "dona", "Reposição");
        await l.Db.SaveChangesAsync();
        Assert.Equal(AvisosDeEstoque.Normal, p.AvisoEstoqueNivel);
        Assert.Single(await Avisos(l.Db)); // entrada não avisa

        Assert.IsType<OkObjectResult>(await Vender(l.Db, l.Pulseira, 3)); // acabou de novo
        Assert.Equal(2, (await Avisos(l.Db)).Count);
    }

    [Fact]
    public async Task Loja_sem_o_modulo_Produtos_nao_recebe_aviso_de_estoque()
    {
        var l = await LojaComEstoque("Salao");
        var p = await l.Db.Produtos.IgnoreQueryFilters().FirstAsync(x => x.Id == l.Pulseira);
        p.Estoque = 0;
        Kardex.Registrar(l.Db, p, TiposMovimentacao.Saida, -2, "dona", "Perda");
        await l.Db.SaveChangesAsync();

        Assert.Empty(await Avisos(l.Db));
    }

    [Fact]
    public async Task Sininho_mostra_aviso_de_estoque_so_para_quem_tem_Produtos()
    {
        var l = await LojaComEstoque();
        l.Db.Notificacoes.Add(new Notificacao { EmpresaId = 1, Tipo = TiposNotificacao.Estoque, Titulo = "Pulseira acabou", Texto = "Repor?" });
        l.Db.Notificacoes.Add(new Notificacao { EmpresaId = 1, Titulo = "Novo agendamento", ClienteNome = "Maria", ServicoNome = "Escova" });
        await l.Db.SaveChangesAsync();

        var controller = new NotificacoesController(l.Db) { ControllerContext = Pessoa("dona") };
        var lista = JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(await controller.Listar(1)).Value);
        // A loja não tem Agenda: só o aviso de estoque aparece.
        var unico = Assert.Single(lista.EnumerateArray());
        Assert.Equal("estoque", unico.GetProperty("Tipo").GetString());
        Assert.Equal("Repor?", unico.GetProperty("Texto").GetString());
        var contagem = JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(await controller.ContagemNaoLidas(1)).Value);
        Assert.Equal(1, contagem.GetProperty("quantidade").GetInt32());

        // Outra loja não vê os avisos desta.
        var daOutra = new NotificacoesController(l.Db) { ControllerContext = Pessoa("outra") };
        Assert.Empty(JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(await daOutra.Listar(2)).Value).EnumerateArray());
    }

    [Fact]
    public async Task Parado_ha_30_dias_vira_um_aviso_por_loja_e_nao_repete_ate_vender()
    {
        var l = await LojaComEstoque();
        var agora = new DateTime(2026, 12, 25, 12, 0, 0, DateTimeKind.Utc);
        // Pulseira entrou em outubro e nunca vendeu; Brinco vendeu em novembro (há mais de 30 dias); Anel não tem estoque.
        l.Db.MovimentacoesEstoque.AddRange(
            new MovimentacaoEstoque { EmpresaId = 1, ProdutoId = l.Pulseira, Tipo = TiposMovimentacao.Ajuste, Quantidade = 2, SaldoDepois = 2, Data = new DateTime(2026, 10, 12, 15, 0, 0, DateTimeKind.Utc) },
            new MovimentacaoEstoque { EmpresaId = 1, ProdutoId = l.Brinco, Tipo = TiposMovimentacao.Ajuste, Quantidade = 6, SaldoDepois = 6, Data = new DateTime(2026, 10, 1, 15, 0, 0, DateTimeKind.Utc) },
            new MovimentacaoEstoque { EmpresaId = 1, ProdutoId = l.Brinco, Tipo = TiposMovimentacao.Venda, Quantidade = -1, SaldoDepois = 5, Data = new DateTime(2026, 11, 20, 15, 0, 0, DateTimeKind.Utc) });
        await l.Db.SaveChangesAsync();

        Assert.Equal(1, await AvisosDeEstoque.AvisarParadosAsync(l.Db, agora));
        var aviso = Assert.Single(await Avisos(l.Db));
        Assert.Equal("2 produtos parados há 30 dias ou mais", aviso.Titulo);
        Assert.Contains("Pulseira (parado desde 12/10)", aviso.Texto);
        Assert.Contains("Brinco (sem vender desde 20/11)", aviso.Texto);

        // No dia seguinte não repete.
        Assert.Equal(0, await AvisosDeEstoque.AvisarParadosAsync(l.Db, agora.AddDays(1)));
        Assert.Single(await Avisos(l.Db));

        // Vendeu: sai da marca de parado.
        Assert.IsType<OkObjectResult>(await Vender(l.Db, l.Pulseira, 1));
        Assert.Null((await l.Db.Produtos.IgnoreQueryFilters().FirstAsync(x => x.Id == l.Pulseira)).AvisoParadoEm);
    }

    [Fact]
    public async Task Produto_que_vendeu_ha_pouco_nao_e_parado()
    {
        var l = await LojaComEstoque();
        var agora = new DateTime(2026, 12, 25, 12, 0, 0, DateTimeKind.Utc);
        l.Db.MovimentacoesEstoque.Add(new MovimentacaoEstoque { EmpresaId = 1, ProdutoId = l.Brinco, Tipo = TiposMovimentacao.Venda, Quantidade = -1, SaldoDepois = 5, Data = agora.AddDays(-3) });
        await l.Db.SaveChangesAsync();

        Assert.Equal(0, await AvisosDeEstoque.AvisarParadosAsync(l.Db, agora));
    }

    [Theory]
    [InlineData(2026, 12, 25, 10, null, false)] // 7h em Brasília: ainda cedo
    [InlineData(2026, 12, 25, 12, null, true)] // 9h em Brasília: confere
    [InlineData(2026, 12, 25, 12, "2026-12-25", false)] // já conferiu hoje
    public void Confere_uma_vez_por_dia_de_manha(int ano, int mes, int dia, int horaUtc, string? ultimo, bool esperado)
    {
        var ultimoDia = ultimo is null ? (DateOnly?)null : DateOnly.Parse(ultimo);
        Assert.Equal(esperado, AvisosDeEstoqueService.HoraDeChecar(new DateTime(ano, mes, dia, horaUtc, 0, 0, DateTimeKind.Utc), ultimoDia));
    }
}
