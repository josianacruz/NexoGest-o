using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Data;
using NexoGestao.Api.Deposito;
using NexoGestao.Api.Domain;
using Xunit;

namespace NexoGestao.Tests;

// Relatórios do Depósito (etapa 5) e conferência automática do saldo com o histórico (etapa 6).
public class RelatoriosDepositoTests
{
    private static ControllerContext Usuario(string id)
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

    private static async Task<AppDbContext> Cenario()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Empresas.AddRange(new Empresa { Id = 1, Nome = "Depósito" }, new Empresa { Id = 2, Nome = "Outra" });
        db.MembrosEmpresa.AddRange(
            new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono },
            new MembroEmpresa { UsuarioId = "conta", EmpresaId = 1, Papel = PapelUsuario.Atendente });
        foreach (var m in new[] { Modulo.Produtos, Modulo.Deposito })
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = 1, Modulo = m, Habilitado = true });
        db.Produtos.AddRange(
            new Produto { Id = 1, EmpresaId = 1, Nome = "Lata", CodigoBarras = "789001", Preco = 5, Custo = 2, Estoque = 1, EstoqueMinimo = 3 },
            new Produto { Id = 2, EmpresaId = 1, Nome = "Whisky", Preco = 80, Custo = 50, Estoque = 1, EstoqueMl = 0, ConteudoMl = 1000, UnidadeMedida = "ml" },
            new Produto { Id = 3, EmpresaId = 2, Nome = "Da outra", Preco = 1, Custo = 1, Estoque = 9 });
        var agora = DateTime.UtcNow;
        db.MovimentacoesEstoque.AddRange(
            new MovimentacaoEstoque { EmpresaId = 1, ProdutoId = 1, Tipo = TiposMovimentacao.Compra, Quantidade = 2, Unidade = "un", SaldoDepois = 2, Data = agora.AddMinutes(-10), Fornecedor = "Distribuidora" },
            new MovimentacaoEstoque { EmpresaId = 1, ProdutoId = 1, Tipo = TiposMovimentacao.Saida, Quantidade = -1, Unidade = "un", SaldoDepois = 1, Data = agora.AddMinutes(-5), MotivoTipo = "avaria" },
            new MovimentacaoEstoque { EmpresaId = 1, ProdutoId = 2, Tipo = TiposMovimentacao.Compra, Quantidade = 2000, Unidade = "ml", SaldoDepois = 2000, Data = agora.AddMinutes(-3) },
            new MovimentacaoEstoque { EmpresaId = 2, ProdutoId = 3, Tipo = TiposMovimentacao.Saida, Quantidade = -1, Unidade = "un", SaldoDepois = 9, Data = agora, MotivoTipo = "perda" });
        await db.SaveChangesAsync();
        return db;
    }

    private static JsonElement Gerar(IActionResult r) => JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(r).Value);
    private static RelatoriosDepositoController Rel(AppDbContext db, string u) => new(db) { ControllerContext = Usuario(u) };

    [Fact]
    public async Task Atendente_nao_ve_relatorio_e_tipo_errado_da_404()
    {
        var db = await Cenario();
        Assert.Equal(403, Assert.IsType<ObjectResult>(await Rel(db, "conta").Gerar(1, "estoque")).StatusCode);
        Assert.IsType<NotFoundObjectResult>(await Rel(db, "dona").Gerar(1, "qualquer"));
    }

    [Fact]
    public async Task Estoque_entradas_e_perdas_ficam_so_na_loja_e_com_valores()
    {
        var db = await Cenario();
        var estoque = Gerar(await Rel(db, "dona").Gerar(1, "estoque"));
        var linhas = estoque.GetProperty("linhas").EnumerateArray().ToList();
        Assert.Equal(2, linhas.Count); // sem o produto da outra loja
        var whisky = linhas.Single(l => l[0].GetString() == "Whisky");
        Assert.Equal(1000, whisky[4].GetDecimal());
        Assert.Equal(50, whisky[7].GetDecimal()); // 1000 ml x R$ 0,05

        var baixo = Gerar(await Rel(db, "dona").Gerar(1, "estoque-baixo")).GetProperty("linhas").EnumerateArray().ToList();
        Assert.Equal("Lata", Assert.Single(baixo)[0].GetString());

        var entradas = Gerar(await Rel(db, "dona").Gerar(1, "entradas")).GetProperty("linhas").EnumerateArray().ToList();
        Assert.Equal(2, entradas.Count);
        Assert.Contains(entradas, l => l[4].GetString() == "Distribuidora");

        var perdas = Gerar(await Rel(db, "dona").Gerar(1, "perdas")).GetProperty("linhas").EnumerateArray().ToList();
        var perda = Assert.Single(perdas);
        Assert.Equal("Avaria", perda[4].GetString());
        Assert.Equal(2, perda[8].GetDecimal());
    }

    [Fact]
    public async Task Conferencia_acusa_saldo_que_mudou_sem_registro()
    {
        var db = await Cenario();
        var r = Gerar(await Rel(db, "dona").Gerar(1, "conferencia"));
        var linhas = r.GetProperty("linhas").EnumerateArray().ToList();
        var whisky = linhas.Single(l => l[0].GetString() == "Whisky");
        Assert.Equal("não bate", whisky[6].GetString()); // histórico diz 2000 ml, tem 1000
        Assert.Equal(-1000, whisky[4].GetDecimal());
        Assert.Equal("ok", linhas.Single(l => l[0].GetString() == "Lata")[6].GetString());
        Assert.Equal("não bate", linhas[0][6].GetString()); // o que não bate vem primeiro
    }

    [Fact]
    public async Task Ficha_kardex_tambem_abre_nos_relatorios_sem_o_deposito_ligado()
    {
        var db = await Cenario();
        db.ModulosEmpresa.Remove(await db.ModulosEmpresa.SingleAsync(m => m.EmpresaId == 1 && m.Modulo == Modulo.Deposito));
        await db.SaveChangesAsync();
        var ficha = Gerar(await Rel(db, "dona").FichaKardex(1, "789001"));
        Assert.Equal(2, ficha.GetProperty("linhas").GetArrayLength());
        Assert.IsType<ForbidResult>(await Rel(db, "dona").Gerar(1, "estoque"));
        Assert.Equal(403, Assert.IsType<ObjectResult>(await Rel(db, "conta").FichaKardex(1, "789001")).StatusCode);
    }

    [Fact]
    public async Task Ficha_kardex_acha_pelo_codigo_ou_nome_e_mostra_entrou_e_saiu()
    {
        var db = await Cenario();
        db.Produtos.Add(new Produto { Id = 4, EmpresaId = 1, Nome = "Lata zero", Preco = 5, Estoque = 3 });
        await db.SaveChangesAsync();

        Assert.Equal(403, Assert.IsType<ObjectResult>(await Rel(db, "conta").FichaKardex(1, "789001")).StatusCode);
        var porCodigo = Gerar(await Rel(db, "dona").FichaKardex(1, "789001"));
        Assert.Contains("Lata", porCodigo.GetProperty("titulo").GetString());
        var linhas = porCodigo.GetProperty("linhas").EnumerateArray().ToList();
        Assert.Equal(2, linhas.Count);
        Assert.Equal("Entrada", linhas[0][1].GetString());
        Assert.Equal(2, linhas[0][2].GetDecimal());
        Assert.Contains("de Distribuidora", linhas[0][6].GetString());
        Assert.Equal("Saída", linhas[1][1].GetString());
        Assert.Equal(1, linhas[1][3].GetDecimal());
        Assert.Contains("entrou 2 un", porCodigo.GetProperty("resumo").GetString());

        // "lata" acha duas: volta as opções para escolher.
        var duas = Gerar(await Rel(db, "dona").FichaKardex(1, "lata"));
        Assert.Equal(2, duas.GetProperty("opcoes").GetArrayLength());
        // Produto sem movimento diz isso claramente; produto de outra loja não aparece.
        var zero = Gerar(await Rel(db, "dona").FichaKardex(1, produtoId: 4));
        Assert.Contains("Sem movimentação", zero.GetProperty("resumo").GetString());
        Assert.Contains("Nenhum produto", Gerar(await Rel(db, "dona").FichaKardex(1, "Da outra")).GetProperty("resumo").GetString());
        Assert.Contains("Produto não encontrado", Gerar(await Rel(db, "dona").FichaKardex(1, produtoId: 3)).GetProperty("resumo").GetString());
    }

    [Fact]
    public void Conferir_e_periodo()
    {
        Assert.Equal(("sem histórico", (decimal?)null), RelatoriosDepositoController.Conferir(5, null));
        Assert.Equal(("ok", (decimal?)0), RelatoriosDepositoController.Conferir(5, 5));
        Assert.Equal(("não bate", (decimal?)2), RelatoriosDepositoController.Conferir(7, 5));

        // Dia de Brasília: 01/12 começa às 03:00 UTC; "ate" inclui o dia inteiro; sem datas = mês atual.
        var (inicio, fim, _, _) = RelatoriosDepositoController.Periodo(new DateOnly(2026, 12, 1), new DateOnly(2026, 12, 25), new DateTime(2026, 12, 25, 12, 0, 0, DateTimeKind.Utc));
        Assert.Equal(new DateTime(2026, 12, 1, 3, 0, 0, DateTimeKind.Utc), inicio);
        Assert.Equal(new DateTime(2026, 12, 26, 3, 0, 0, DateTimeKind.Utc), fim);
        var (_, _, de, ate) = RelatoriosDepositoController.Periodo(null, null, new DateTime(2026, 12, 25, 1, 0, 0, DateTimeKind.Utc));
        Assert.Equal(new DateOnly(2026, 12, 1), de);
        Assert.Equal(new DateOnly(2026, 12, 24), ate); // 01:00 UTC ainda é dia 24 em Brasília
    }

    [Fact]
    public async Task Relatorios_de_cascos_contas_fiado_e_notas_ficam_so_na_loja()
    {
        var db = await Cenario();
        var agora = DateTime.UtcNow;
        db.Clientes.AddRange(
            new Cliente { Id = 1, EmpresaId = 1, Nome = "Ana", Telefone = "16999990000", LimiteFiado = 50 },
            new Cliente { Id = 2, EmpresaId = 1, Nome = "Bia" },
            new Cliente { Id = 3, EmpresaId = 2, Nome = "Da outra" });
        db.TiposCasco.AddRange(new TipoCasco { Id = 1, EmpresaId = 1, Nome = "Casco 600 ml", ValorGarantia = 2 }, new TipoCasco { Id = 2, EmpresaId = 2, Nome = "Outro", ValorGarantia = 1 });
        db.MovimentosCasco.AddRange(
            new MovimentoCasco { EmpresaId = 1, TipoCascoId = 1, ClienteId = 1, Tipo = TiposMovimentoCasco.Levou, Quantidade = 3, Garantia = 6, FormaGarantia = "dinheiro", PrazoDevolucao = agora.AddDays(-1), Data = agora.AddHours(-2) },
            new MovimentoCasco { EmpresaId = 1, TipoCascoId = 1, ClienteId = 1, Tipo = TiposMovimentoCasco.Devolveu, Quantidade = -1, Garantia = -2, FormaGarantia = "dinheiro", Data = agora.AddHours(-1) },
            new MovimentoCasco { EmpresaId = 1, TipoCascoId = 1, ClienteId = 2, Tipo = TiposMovimentoCasco.Levou, Quantidade = 1, Data = agora.AddHours(-1) },
            new MovimentoCasco { EmpresaId = 1, TipoCascoId = 1, ClienteId = 2, Tipo = TiposMovimentoCasco.Devolveu, Quantidade = -1, Data = agora.AddMinutes(-30) },
            new MovimentoCasco { EmpresaId = 2, TipoCascoId = 2, ClienteId = 3, Tipo = TiposMovimentoCasco.Levou, Quantidade = 9, Data = agora });
        var hoje = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(agora, TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo")));
        db.ContasPagar.AddRange(
            new ContaPagar { EmpresaId = 1, Descricao = "Boleto Ambev", Valor = 100, Vencimento = hoje, Paga = true, PagaEm = agora, FormaPagamento = "pix" },
            new ContaPagar { EmpresaId = 1, Descricao = "Luz", Categoria = CategoriasContaPagar.ContasDaCasa, Valor = 80, Vencimento = hoje },
            new ContaPagar { EmpresaId = 1, Descricao = "Cancelada", Valor = 999, Vencimento = hoje, Cancelada = true },
            new ContaPagar { EmpresaId = 2, Descricao = "Da outra", Valor = 5, Vencimento = hoje });
        db.ContasReceber.AddRange(
            new ContaReceber { EmpresaId = 1, ClienteId = 1, VendaId = 1, ValorOriginal = 70, ValorPendente = 70, DataVencimento = agora.AddDays(-2) },
            new ContaReceber { EmpresaId = 1, ClienteId = 2, VendaId = 2, ValorOriginal = 10, ValorPendente = 0, Status = StatusContaReceber.Pago, DataVencimento = agora },
            new ContaReceber { EmpresaId = 2, ClienteId = 3, VendaId = 3, ValorOriginal = 5, ValorPendente = 5, DataVencimento = agora });
        db.NotasFornecedorImportadas.AddRange(
            new NotaFornecedorImportada { EmpresaId = 1, Chave = new string('1', 44), Fornecedor = "Distribuidora", Numero = "123", ValorTotal = 450 },
            new NotaFornecedorImportada { EmpresaId = 2, Chave = new string('2', 44), Fornecedor = "Outra", ValorTotal = 1 });
        await db.SaveChangesAsync();
        var rel = Rel(db, "dona");

        var pendentes = Gerar(await rel.Gerar(1, "cascos-pendentes")).GetProperty("linhas").EnumerateArray().ToList();
        var ana = Assert.Single(pendentes); // a Bia devolveu tudo e a outra loja não entra
        Assert.Equal("Ana", ana[0].GetString());
        Assert.Equal(2, ana[3].GetInt32());
        Assert.Equal(4, ana[4].GetDecimal());
        Assert.Equal("passou do prazo", ana[7].GetString());
        Assert.Equal(4, Gerar(await rel.Gerar(1, "cascos-movimentos")).GetProperty("linhas").GetArrayLength());

        var contas = Gerar(await rel.Gerar(1, "contas-a-pagar"));
        var linhasContas = contas.GetProperty("linhas").EnumerateArray().ToList();
        Assert.Equal(2, linhasContas.Count); // sem a cancelada e sem a da outra loja
        Assert.Contains(linhasContas, l => l[1].GetString() == "Luz" && l[7].GetString() == "vence hoje");
        Assert.Contains("pago R$", contas.GetProperty("resumo").GetString());

        var fiado = Gerar(await rel.Gerar(1, "fiado")).GetProperty("linhas").EnumerateArray().ToList();
        var devendo = Assert.Single(fiado);
        Assert.Equal(70, devendo[2].GetDecimal());
        Assert.Equal(70, devendo[3].GetDecimal());
        Assert.Equal("acima do limite", devendo[8].GetString());

        var notas = Gerar(await rel.Gerar(1, "notas-fornecedor")).GetProperty("linhas").EnumerateArray().ToList();
        Assert.Equal("Distribuidora", Assert.Single(notas)[1].GetString());

        Assert.Equal(403, Assert.IsType<ObjectResult>(await Rel(db, "conta").Gerar(1, "fiado")).StatusCode);
    }

    [Fact]
    public async Task Ficha_kardex_sem_produto_traz_todos_os_produtos_da_loja()
    {
        var db = await Cenario();
        var r = Gerar(await Rel(db, "dona").FichaKardex(1));
        var linhas = r.GetProperty("linhas").EnumerateArray().ToList();
        Assert.Equal(3, linhas.Count); // 2 da Lata e 1 do Whisky; nada da outra loja
        Assert.Equal("Lata (789001)", linhas[0][0].GetString());
        Assert.Equal("Whisky", linhas[2][0].GetString());
        Assert.Contains("3 movimentos de 2 produtos", r.GetProperty("resumo").GetString());
    }
}
