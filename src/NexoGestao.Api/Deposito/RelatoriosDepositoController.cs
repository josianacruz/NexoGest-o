using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Deposito;

// Relatórios do Depósito (etapa 5). Cada relatório volta como uma tabela simples (colunas + linhas), que o site
// mostra na tela e baixa em PDF ou em planilha (.csv, abre no Excel). Só a dona e a gerente: tem custo e valores.
// Período: datas do dia em horário de Brasília (de e ate, inclusive). Padrão: o mês atual.
[ApiController]
[Route("api/empresas/{empresaId:int}/deposito/relatorios")]
[Authorize]
public class RelatoriosDepositoController : TenantControllerBase
{
    private static readonly TimeZoneInfo Brasilia = TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo");
    public static readonly string[] Tipos = ["estoque", "entradas", "saidas", "estoque-baixo", "historico", "perdas", "balanco", "divergencias", "conferencia"];
    private const int MaxLinhas = 2000;

    public RelatoriosDepositoController(AppDbContext context) : base(context) { }

    public record Coluna(string Nome, string Tipo); // Tipo: texto, numero, reais, data
    private static Coluna Texto(string n) => new(n, "texto");
    private static Coluna Numero(string n) => new(n, "numero");
    private static Coluna Reais(string n) => new(n, "reais");
    private static Coluna Data(string n) => new(n, "data");

    // Datas do filtro (dia de Brasília) para o intervalo em UTC [inicio, fim).
    public static (DateTime Inicio, DateTime Fim, DateOnly De, DateOnly Ate) Periodo(DateOnly? de, DateOnly? ate, DateTime agoraUtc)
    {
        var hoje = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(agoraUtc, Brasilia));
        var inicio = de ?? new DateOnly(hoje.Year, hoje.Month, 1);
        var fim = ate ?? hoje;
        if (fim < inicio) (inicio, fim) = (fim, inicio);
        if (fim.DayNumber - inicio.DayNumber > 366) inicio = fim.AddDays(-366);
        DateTime Utc(DateOnly d) => TimeZoneInfo.ConvertTimeToUtc(d.ToDateTime(TimeOnly.MinValue), Brasilia);
        return (Utc(inicio), Utc(fim.AddDays(1)), inicio, fim);
    }

    private static decimal CustoUnitario(Produto p) => Kardex.EmFracao(p) ? Combos.CustoPorMl(p.Custo, p.ConteudoMl) : p.Custo;

    private static readonly Dictionary<string, string> NomeDoMotivo = new()
    {
        ["perda"] = "Perda", ["avaria"] = "Avaria", ["consumo"] = "Consumo da casa", ["vencido"] = "Vencido", ["outro"] = "Outro",
    };
    private static string? NomeMotivo(string? tipo) => tipo is not null && NomeDoMotivo.TryGetValue(tipo, out var n) ? n : tipo;

    private static readonly Dictionary<string, string> NomeDoTipo = new()
    {
        [TiposMovimentacao.Venda] = "Venda", [TiposMovimentacao.Estorno] = "Cancelamento", [TiposMovimentacao.Compra] = "Entrada",
        [TiposMovimentacao.Saida] = "Saída", [TiposMovimentacao.Conferencia] = "Inventário", [TiposMovimentacao.Ajuste] = "Ajuste",
    };

    [HttpGet("{tipo}")]
    public async Task<IActionResult> Gerar(int empresaId, string tipo, [FromQuery] DateOnly? de = null, [FromQuery] DateOnly? ate = null)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito) is null)
            return Forbid();
        if (!DepositoController.PodeAutorizar(PapelAtual))
            return StatusCode(403, new { mensagem = "Só a dona ou a gerente vê os relatórios do depósito." });
        if (!Tipos.Contains(tipo))
            return NotFound(new { mensagem = "Relatório não encontrado." });

        var (inicio, fim, d0, d1) = Periodo(de, ate, DateTime.UtcNow);
        var periodo = $"{d0:dd/MM/yyyy} a {d1:dd/MM/yyyy}";
        return tipo switch
        {
            "estoque" => Ok(await EstoqueAsync(false)),
            "estoque-baixo" => Ok(await EstoqueAsync(true)),
            "entradas" => Ok(await MovimentosAsync("Entradas de mercadoria", periodo, inicio, fim, m => m.Tipo == TiposMovimentacao.Compra, entradas: true)),
            "saidas" => Ok(await MovimentosAsync("Saídas de mercadoria", periodo, inicio, fim, m => m.Tipo == TiposMovimentacao.Saida, entradas: false)),
            "perdas" => Ok(await MovimentosAsync("Perdas e avarias", periodo, inicio, fim,
                m => m.Tipo == TiposMovimentacao.Saida && (m.MotivoTipo == "perda" || m.MotivoTipo == "avaria" || m.MotivoTipo == "vencido"), entradas: false)),
            "historico" => Ok(await HistoricoAsync(periodo, inicio, fim)),
            "balanco" => Ok(await BalancoAsync(periodo, inicio, fim)),
            "conferencia" => Ok(await ConferenciaAsync()),
            _ => Ok(await DivergenciasAsync(periodo, inicio, fim)),
        };
    }

    private async Task<Dictionary<string, string>> NomesAsync(IEnumerable<string?> ids)
    {
        var lista = ids.Where(i => i != null).Select(i => i!).Distinct().ToList();
        return await Context.Users.AsNoTracking().Where(u => lista.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.UserName ?? u.Email ?? "");
    }

    private async Task<object> EstoqueAsync(bool soBaixo)
    {
        var produtos = await Context.Produtos.AsNoTracking().Where(p => !p.Excluido && !p.EhCombo).OrderBy(p => p.Nome).ToListAsync();
        bool Baixo(Produto p) => Kardex.Saldo(p) < 0 || (p.EstoqueMinimo > 0 && (Kardex.EmFracao(p)
            ? Combos.MlDisponivel(p) <= p.EstoqueMinimo * (decimal)p.ConteudoMl
            : p.Estoque <= p.EstoqueMinimo));
        var linhas = produtos.Where(p => !soBaixo || Baixo(p)).Select(p =>
        {
            var saldo = Kardex.Saldo(p);
            return new object?[]
            {
                p.Nome, p.CodigoBarras, p.Categoria, Kardex.Unidade(p), saldo,
                Kardex.EmFracao(p) ? p.EstoqueMinimo * (decimal)p.ConteudoMl : p.EstoqueMinimo,
                Math.Round(CustoUnitario(p), 4), Math.Round(Math.Max(saldo, 0) * CustoUnitario(p), 2),
                p.Ativo ? (Baixo(p) ? (saldo < 0 ? "negativo" : "no mínimo") : "ok") : "inativo",
            };
        }).ToList();
        var total = linhas.Sum(l => (decimal)l[7]!);
        return new
        {
            titulo = soBaixo ? "Estoque baixo" : "Estoque atual",
            periodo = $"posição de {TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, Brasilia):dd/MM/yyyy HH:mm}",
            colunas = new[] { Texto("Produto"), Texto("Código"), Texto("Categoria"), Texto("Unidade"), Numero("Saldo"), Numero("Mínimo"), Reais("Custo por unidade"), Reais("Valor em estoque"), Texto("Situação") },
            linhas,
            resumo = $"{linhas.Count} produtos · valor em estoque {total.ToString("C", new System.Globalization.CultureInfo("pt-BR"))}",
        };
    }

    private async Task<object> MovimentosAsync(string titulo, string periodo, DateTime inicio, DateTime fim,
        System.Linq.Expressions.Expression<Func<MovimentacaoEstoque, bool>> filtro, bool entradas)
    {
        var movs = await Context.MovimentacoesEstoque.AsNoTracking()
            .Where(m => m.Data >= inicio && m.Data < fim).Where(filtro)
            .OrderBy(m => m.Data).ThenBy(m => m.Id).Take(MaxLinhas)
            .Select(m => new { m.Data, Nome = m.Produto.Nome, m.Quantidade, m.Unidade, m.Fornecedor, m.NotaFiscal, m.MotivoTipo, m.Destino, m.Motivo, m.UsuarioId, m.Produto.Custo, m.Produto.ConteudoMl })
            .ToListAsync();
        var nomes = await NomesAsync(movs.Select(m => m.UsuarioId));
        string? Quem(string? id) => id is not null && nomes.TryGetValue(id, out var n) ? n : null;
        decimal Valor(decimal qtd, decimal custo, int conteudo) => Math.Round(Math.Abs(qtd) * (conteudo > 0 ? Combos.CustoPorMl(custo, conteudo) : custo), 2);
        var linhas = movs.Select(m => entradas
            ? new object?[] { m.Data, m.Nome, Math.Abs(m.Quantidade), m.Unidade, m.Fornecedor, m.NotaFiscal, m.Motivo, Quem(m.UsuarioId), Valor(m.Quantidade, m.Custo, m.ConteudoMl) }
            : new object?[] { m.Data, m.Nome, Math.Abs(m.Quantidade), m.Unidade, NomeMotivo(m.MotivoTipo), m.Destino, m.Motivo, Quem(m.UsuarioId), Valor(m.Quantidade, m.Custo, m.ConteudoMl) })
            .ToList();
        var total = linhas.Sum(l => (decimal)l[8]!);
        var colunas = entradas
            ? new[] { Data("Data"), Texto("Produto"), Numero("Quantidade"), Texto("Unidade"), Texto("Fornecedor"), Texto("Nota fiscal"), Texto("Observação"), Texto("Responsável"), Reais("Valor (custo)") }
            : new[] { Data("Data"), Texto("Produto"), Numero("Quantidade"), Texto("Unidade"), Texto("Motivo"), Texto("Destino"), Texto("Observação"), Texto("Responsável"), Reais("Valor (custo)") };
        return new { titulo, periodo, colunas, linhas, resumo = $"{linhas.Count} lançamentos · {total.ToString("C", new System.Globalization.CultureInfo("pt-BR"))} pelo custo" };
    }

    private async Task<object> HistoricoAsync(string periodo, DateTime inicio, DateTime fim)
    {
        var movs = await Context.MovimentacoesEstoque.AsNoTracking()
            .Where(m => m.Data >= inicio && m.Data < fim)
            .OrderBy(m => m.Data).ThenBy(m => m.Id).Take(MaxLinhas)
            .Select(m => new { m.Data, Nome = m.Produto.Nome, m.Tipo, m.Quantidade, m.Unidade, m.SaldoDepois, m.VendaId, m.Motivo, m.UsuarioId })
            .ToListAsync();
        var nomes = await NomesAsync(movs.Select(m => m.UsuarioId));
        var linhas = movs.Select(m => new object?[]
        {
            m.Data, m.Nome, NomeDoTipo.TryGetValue(m.Tipo, out var t) ? t : m.Tipo, m.Quantidade, m.Unidade, m.SaldoDepois,
            m.VendaId is { } v ? $"Venda {v}" : m.Motivo, m.UsuarioId is { } u && nomes.TryGetValue(u, out var n) ? n : null,
        }).ToList();
        return new
        {
            titulo = "Histórico de movimentações", periodo,
            colunas = new[] { Data("Data"), Texto("Produto"), Texto("Tipo"), Numero("Quantidade"), Texto("Unidade"), Numero("Ficou"), Texto("Detalhe"), Texto("Responsável") },
            linhas,
            resumo = linhas.Count >= MaxLinhas ? $"mostrando as primeiras {MaxLinhas} movimentações; escolha um período menor" : $"{linhas.Count} movimentações",
        };
    }

    // Um inventário fechado por linha: quantos produtos, quantos com diferença, faltas, sobras e quem aprovou.
    private async Task<object> BalancoAsync(string periodo, DateTime inicio, DateTime fim)
    {
        var invs = await Context.Inventarios.AsNoTracking()
            .Where(i => i.Status == StatusInventario.Fechado && i.AprovadoEm >= inicio && i.AprovadoEm < fim)
            .OrderBy(i => i.AprovadoEm)
            .Select(i => new
            {
                i.Referencia, i.DataCorte, i.AprovadoEm, i.AprovadoPor,
                Produtos = i.Itens.Count,
                ComDiferenca = i.Itens.Count(x => x.Contagem != null && x.Contagem != x.SaldoSistema),
                Faltas = i.Itens.Where(x => x.Contagem < x.SaldoSistema).Sum(x => (x.Contagem!.Value - x.SaldoSistema) * x.CustoUnitario),
                Sobras = i.Itens.Where(x => x.Contagem > x.SaldoSistema).Sum(x => (x.Contagem!.Value - x.SaldoSistema) * x.CustoUnitario),
            }).ToListAsync();
        var nomes = await NomesAsync(invs.Select(i => i.AprovadoPor));
        var linhas = invs.Select(i => new object?[]
        {
            i.Referencia, i.DataCorte, i.AprovadoEm, i.AprovadoPor is { } u && nomes.TryGetValue(u, out var n) ? n : null,
            i.Produtos, i.ComDiferenca, Math.Round(i.Faltas, 2), Math.Round(i.Sobras, 2), Math.Round(i.Faltas + i.Sobras, 2),
        }).ToList();
        return new
        {
            titulo = "Balanço mensal", periodo,
            colunas = new[] { Texto("Mês"), Data("Data de corte"), Data("Aprovado em"), Texto("Aprovado por"), Numero("Produtos"), Numero("Com diferença"), Reais("Faltas"), Reais("Sobras"), Reais("Resultado") },
            linhas,
            resumo = linhas.Count == 0 ? "nenhum inventário aprovado no período" : $"{linhas.Count} inventários aprovados",
        };
    }

    private async Task<object> DivergenciasAsync(string periodo, DateTime inicio, DateTime fim)
    {
        var itens = await Context.ItensInventario.AsNoTracking()
            .Where(x => x.Inventario.Status == StatusInventario.Fechado && x.Inventario.AprovadoEm >= inicio && x.Inventario.AprovadoEm < fim
                        && x.Contagem != null && x.Contagem != x.SaldoSistema)
            .OrderBy(x => x.Inventario.AprovadoEm).ThenBy(x => x.NomeProduto).Take(MaxLinhas)
            .Select(x => new { x.Inventario.Referencia, x.NomeProduto, x.Unidade, x.SaldoSistema, Contagem = x.Contagem!.Value, x.CustoUnitario, x.Justificativa })
            .ToListAsync();
        var linhas = itens.Select(x => new object?[]
        {
            x.Referencia, x.NomeProduto, x.Unidade, x.SaldoSistema, x.Contagem, x.Contagem - x.SaldoSistema,
            Math.Round((x.Contagem - x.SaldoSistema) * x.CustoUnitario, 2), x.Justificativa,
        }).ToList();
        var total = linhas.Sum(l => (decimal)l[6]!);
        return new
        {
            titulo = "Divergências de inventário", periodo,
            colunas = new[] { Texto("Mês"), Texto("Produto"), Texto("Unidade"), Numero("Sistema"), Numero("Contado"), Numero("Diferença"), Reais("Valor"), Texto("Justificativa") },
            linhas,
            resumo = $"{linhas.Count} diferenças · resultado {total.ToString("C", new System.Globalization.CultureInfo("pt-BR"))}",
        };
    }

    // Conferência automática (etapa 6): o saldo de cada produto bate com o último registro do histórico?
    // Se não bate, o estoque mudou por um caminho que não deixou registro (ou o produto é de antes do histórico).
    public static (string Situacao, decimal? Diferenca) Conferir(decimal saldoAtual, decimal? saldoDoHistorico) =>
        saldoDoHistorico is not { } h ? ("sem histórico", null)
        : h == saldoAtual ? ("ok", 0m)
        : ("não bate", saldoAtual - h);

    private async Task<object> ConferenciaAsync()
    {
        var produtos = await Context.Produtos.AsNoTracking().Where(p => !p.Excluido && !p.EhCombo).OrderBy(p => p.Nome).ToListAsync();
        var ids = produtos.Select(p => p.Id).ToList();
        var ultimos = await Context.MovimentacoesEstoque.AsNoTracking()
            .Where(m => ids.Contains(m.ProdutoId))
            .GroupBy(m => m.ProdutoId)
            .Select(g => g.OrderByDescending(m => m.Data).ThenByDescending(m => m.Id).Select(m => new { m.ProdutoId, m.SaldoDepois, m.Data }).First())
            .ToListAsync();
        var porProduto = ultimos.ToDictionary(u => u.ProdutoId);
        var linhas = produtos.Select(p =>
        {
            var saldo = Kardex.Saldo(p);
            porProduto.TryGetValue(p.Id, out var u);
            var (situacao, diferenca) = Conferir(saldo, u?.SaldoDepois);
            return new object?[] { p.Nome, Kardex.Unidade(p), saldo, u?.SaldoDepois, diferenca, u?.Data, situacao };
        }).OrderBy(l => (string)l[6]! == "não bate" ? 0 : (string)l[6]! == "sem histórico" ? 1 : 2).ToList();
        var naoBate = linhas.Count(l => (string)l[6]! == "não bate");
        var semHistorico = linhas.Count(l => (string)l[6]! == "sem histórico");
        return new
        {
            titulo = "Conferência do saldo com o histórico",
            periodo = $"posição de {TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, Brasilia):dd/MM/yyyy HH:mm}",
            colunas = new[] { Texto("Produto"), Texto("Unidade"), Numero("Saldo agora"), Numero("Saldo pelo histórico"), Numero("Diferença"), Data("Último movimento"), Texto("Situação") },
            linhas,
            resumo = naoBate == 0
                ? $"tudo bate{(semHistorico > 0 ? $" · {semHistorico} produtos ainda sem histórico (começam a ter no primeiro movimento ou inventário)" : "")}"
                : $"{naoBate} produtos não batem: confira e acerte pelo inventário",
        };
    }
}
