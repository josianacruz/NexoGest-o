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
    public static readonly string[] Tipos = ["estoque", "entradas", "saidas", "estoque-baixo", "historico", "perdas", "balanco", "divergencias", "conferencia",
        "cascos-pendentes", "cascos-movimentos", "contas-a-pagar", "fiado", "notas-fornecedor"];
    private const int MaxLinhas = 2000;

    public RelatoriosDepositoController(AppDbContext context) : base(context) { }

    public record Coluna(string Nome, string Tipo); // Tipo: texto, numero, reais, data
    private static Coluna Texto(string n) => new(n, "texto");
    private static Coluna Numero(string n) => new(n, "numero");
    private static Coluna Reais(string n) => new(n, "reais");
    private static Coluna Data(string n) => new(n, "data");
    private static Coluna Dia(string n) => new(n, "dia"); // só a data, sem hora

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
        [TiposMovimentacao.Venda] = "Venda", [TiposMovimentacao.Estorno] = "Devolução (venda cancelada)", [TiposMovimentacao.Compra] = "Entrada",
        [TiposMovimentacao.Saida] = "Saída", [TiposMovimentacao.Conferencia] = "Inventário", [TiposMovimentacao.Ajuste] = "Ajuste",
    };

    // Ficha Kardex de um produto: tudo que entrou e saiu no período (entradas, saídas, vendas, devoluções, inventário),
    // com o saldo depois de cada movimento. Busca pelo código exato ou por parte do nome; com mais de um, devolve as opções.
    [HttpGet("kardex")]
    public async Task<IActionResult> FichaKardex(int empresaId, [FromQuery] string? produto = null, [FromQuery] int? produtoId = null,
        [FromQuery] DateOnly? de = null, [FromQuery] DateOnly? ate = null)
    {
        // A ficha também fica nos Relatórios do sistema: vale para loja com o Depósito ligado ou com Produtos.
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito) is null && await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos) is null)
            return Forbid();
        if (!DepositoController.PodeAutorizar(PapelAtual))
            return StatusCode(403, new { mensagem = "Só a dona ou a gerente vê os relatórios do depósito." });

        var (inicio, fim, d0, d1) = Periodo(de, ate, DateTime.UtcNow);
        var periodo = $"{d0:dd/MM/yyyy} a {d1:dd/MM/yyyy}";
        var colunas = new[] { Data("Data"), Texto("Movimento"), Numero("Entrou"), Numero("Saiu"), Texto("Unidade"), Numero("Saldo depois"), Texto("Detalhe"), Texto("Responsável") };
        object Vazio(string resumo, object? opcoes = null) => new { titulo = "Ficha Kardex", periodo, colunas, linhas = Array.Empty<object?[]>(), resumo, opcoes };

        var termo = Campos.Limpar(produto ?? "").Trim();
        Produto? p = null;
        var ativos = Context.Produtos.AsNoTracking().Where(x => !x.Excluido);
        if (produtoId is { } pid)
            p = await ativos.FirstOrDefaultAsync(x => x.Id == pid);
        else if (termo.Length > 0)
        {
            p = await ativos.FirstOrDefaultAsync(x => x.CodigoBarras == termo);
            if (p is null)
            {
                var minusculo = termo.ToLower();
                var achados = await ativos.Where(x => x.Nome.ToLower().Contains(minusculo) || (x.CodigoBarras != null && x.CodigoBarras.Contains(termo)))
                    .OrderBy(x => x.Nome).Take(20).Select(x => new { x.Id, x.Nome, Codigo = x.CodigoBarras, x.EhCombo }).ToListAsync();
                if (achados.Count == 0)
                    return Ok(Vazio($"Nenhum produto com o código ou nome \"{termo}\"."));
                if (achados.Count > 1)
                    return Ok(Vazio($"Achei {achados.Count} produtos com \"{termo}\". Escolha um.", achados));
                p = await ativos.FirstAsync(x => x.Id == achados[0].Id);
            }
        }
        else
            return Ok(await KardexDeTodosAsync(periodo, inicio, fim));
        if (p is null)
            return Ok(Vazio("Produto não encontrado."));

        var nomeProduto = p.CodigoBarras is { Length: > 0 } c ? $"{p.Nome} (código {c})" : p.Nome;
        if (p.EhCombo)
            return Ok(new
            {
                titulo = $"Ficha Kardex: {nomeProduto}", periodo, colunas, linhas = Array.Empty<object?[]>(),
                resumo = "Este produto é ficha técnica (combo/copão): ele não tem estoque próprio. Veja a ficha de cada insumo.",
                produto = new { p.Id, p.Nome, Codigo = p.CodigoBarras },
            });

        var movs = await Context.MovimentacoesEstoque.AsNoTracking()
            .Where(m => m.ProdutoId == p.Id && m.Data >= inicio && m.Data < fim)
            .OrderBy(m => m.Data).ThenBy(m => m.Id).Take(MaxLinhas)
            .Select(m => new { m.Data, m.Tipo, m.Quantidade, m.Unidade, m.SaldoDepois, m.VendaId, m.Fornecedor, m.NotaFiscal, m.MotivoTipo, m.Destino, m.Motivo, m.UsuarioId, m.ProdutoVendidoId })
            .ToListAsync();
        var anterior = await Context.MovimentacoesEstoque.AsNoTracking()
            .Where(m => m.ProdutoId == p.Id && m.Data < inicio)
            .OrderByDescending(m => m.Data).ThenByDescending(m => m.Id)
            .Select(m => (decimal?)m.SaldoDepois).FirstOrDefaultAsync();
        var ultimo = await Context.MovimentacoesEstoque.AsNoTracking().Where(m => m.ProdutoId == p.Id)
            .OrderByDescending(m => m.Data).Select(m => (DateTime?)m.Data).FirstOrDefaultAsync();
        var nomes = await NomesAsync(movs.Select(m => m.UsuarioId));
        var idsVendidos = movs.Where(m => m.ProdutoVendidoId != null && m.ProdutoVendidoId != p.Id).Select(m => m.ProdutoVendidoId!.Value).Distinct().ToList();
        var vendidos = await Context.Produtos.AsNoTracking().IgnoreQueryFilters().Where(x => idsVendidos.Contains(x.Id) && x.EmpresaId == p.EmpresaId)
            .ToDictionaryAsync(x => x.Id, x => x.Nome);

        var linhas = movs.Select(m =>
        {
            // Detalhe: venda (e por qual combo/copão), fornecedor e nota, motivo, destino e observação.
            var partes = new List<string?>
            {
                m.VendaId is { } v ? $"venda {v}" : null,
                m.ProdutoVendidoId is { } pv && vendidos.TryGetValue(pv, out var vn) ? $"pelo {vn}" : null,
                m.Fornecedor is { } f ? $"de {f}" : null,
                m.NotaFiscal is { } nf ? $"nota {nf}" : null,
                NomeMotivo(m.MotivoTipo),
                m.Destino is { } d ? $"para {d}" : null,
                m.Motivo,
            };
            return new object?[]
            {
                m.Data, NomeDoTipo.TryGetValue(m.Tipo, out var t) ? t : m.Tipo,
                m.Quantidade > 0 ? m.Quantidade : null, m.Quantidade < 0 ? -m.Quantidade : null,
                m.Unidade, m.SaldoDepois, string.Join(" · ", partes.Where(x => !string.IsNullOrWhiteSpace(x))),
                m.UsuarioId is { } u && nomes.TryGetValue(u, out var n) ? n : null,
            };
        }).ToList();

        var unidade = Kardex.Unidade(p);
        var br = new System.Globalization.CultureInfo("pt-BR");
        string Num(decimal v) => Math.Round(v, 2).ToString("0.##", br);
        var entrou = movs.Where(m => m.Quantidade > 0).Sum(m => m.Quantidade);
        var saiu = -movs.Where(m => m.Quantidade < 0).Sum(m => m.Quantidade);
        var resumo = movs.Count == 0
            ? $"Sem movimentação de estoque no período. Saldo agora: {Num(Kardex.Saldo(p))} {unidade}."
              + (ultimo is { } u0 ? $" Último movimento em {TimeZoneInfo.ConvertTimeFromUtc(u0, Brasilia):dd/MM/yyyy}." : " Ainda não tem nenhum movimento registrado.")
            : $"{movs.Count} movimentos · entrou {Num(entrou)} {unidade} · saiu {Num(saiu)} {unidade}"
              + (anterior is { } a ? $" · saldo no começo {Num(a)} {unidade}" : "")
              + $" · saldo agora {Num(Kardex.Saldo(p))} {unidade}";
        return Ok(new { titulo = $"Ficha Kardex: {nomeProduto}", periodo, colunas, linhas, resumo, produto = new { p.Id, p.Nome, Codigo = p.CodigoBarras } });
    }

    // Ficha Kardex sem produto: o que entrou e saiu de todos os produtos no período, um produto depois do outro.
    private async Task<object> KardexDeTodosAsync(string periodo, DateTime inicio, DateTime fim)
    {
        var movs = await Context.MovimentacoesEstoque.AsNoTracking()
            .Where(m => m.Data >= inicio && m.Data < fim)
            .OrderBy(m => m.Produto.Nome).ThenBy(m => m.ProdutoId).ThenBy(m => m.Data).ThenBy(m => m.Id).Take(MaxLinhas)
            .Select(m => new
            {
                m.ProdutoId, Nome = m.Produto.Nome, Codigo = m.Produto.CodigoBarras, m.Data, m.Tipo, m.Quantidade, m.Unidade, m.SaldoDepois,
                m.VendaId, m.Fornecedor, m.NotaFiscal, m.MotivoTipo, m.Destino, m.Motivo, m.UsuarioId,
            })
            .ToListAsync();
        var nomes = await NomesAsync(movs.Select(m => m.UsuarioId));
        var linhas = movs.Select(m =>
        {
            var partes = new List<string?>
            {
                m.VendaId is { } v ? $"venda {v}" : null, m.Fornecedor is { } f ? $"de {f}" : null, m.NotaFiscal is { } nf ? $"nota {nf}" : null,
                NomeMotivo(m.MotivoTipo), m.Destino is { } d ? $"para {d}" : null, m.Motivo,
            };
            return new object?[]
            {
                m.Codigo is { Length: > 0 } c ? $"{m.Nome} ({c})" : m.Nome, m.Data, NomeDoTipo.TryGetValue(m.Tipo, out var t) ? t : m.Tipo,
                m.Quantidade > 0 ? m.Quantidade : null, m.Quantidade < 0 ? -m.Quantidade : null, m.Unidade, m.SaldoDepois,
                string.Join(" · ", partes.Where(x => !string.IsNullOrWhiteSpace(x))),
                m.UsuarioId is { } u && nomes.TryGetValue(u, out var n) ? n : null,
            };
        }).ToList();
        var produtos = movs.Select(m => m.ProdutoId).Distinct().Count();
        return new
        {
            titulo = "Ficha Kardex: todos os produtos", periodo,
            colunas = new[] { Texto("Produto"), Data("Data"), Texto("Movimento"), Numero("Entrou"), Numero("Saiu"), Texto("Unidade"), Numero("Saldo depois"), Texto("Detalhe"), Texto("Responsável") },
            linhas,
            resumo = movs.Count == 0 ? "Nenhum produto teve movimentação de estoque no período."
                : (linhas.Count >= MaxLinhas ? $"mostrando os primeiros {MaxLinhas} movimentos; escolha um período menor ou um produto · " : "")
                  + $"{movs.Count} {(movs.Count == 1 ? "movimento" : "movimentos")} de {produtos} {(produtos == 1 ? "produto" : "produtos")}",
        };
    }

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
            "cascos-pendentes" => Ok(await CascosPendentesAsync()),
            "cascos-movimentos" => Ok(await CascosMovimentosAsync(periodo, inicio, fim)),
            "contas-a-pagar" => Ok(await ContasPagarAsync(periodo, d0, d1)),
            "fiado" => Ok(await FiadoAsync()),
            "notas-fornecedor" => Ok(await NotasFornecedorAsync(periodo, inicio, fim)),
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

    private static readonly System.Globalization.CultureInfo Br = new("pt-BR");
    private static string Reais(decimal v) => v.ToString("C", Br);
    private static DateOnly HojeEmBrasilia() => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, Brasilia));
    private static string Posicao() => $"posição de {TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, Brasilia):dd/MM/yyyy HH:mm}";

    // Quem está com casco da loja agora: por cliente e tipo, quantos deve, a garantia que ficou e se passou do prazo.
    private async Task<object> CascosPendentesAsync()
    {
        var movs = await Context.MovimentosCasco.AsNoTracking()
            .Select(m => new { m.ClienteId, ClienteNome = m.Cliente.Nome, m.Cliente.Telefone, m.TipoCascoId, TipoNome = m.TipoCasco.Nome, m.Tipo, m.Quantidade, m.Garantia, m.PrazoDevolucao, m.Data })
            .ToListAsync();
        var hoje = DateTime.UtcNow;
        var linhas = movs.GroupBy(m => new { m.ClienteId, m.TipoCascoId })
            .Select(g => new
            {
                Cliente = g.First().ClienteNome, g.First().Telefone, Tipo = g.First().TipoNome,
                Deve = g.Sum(m => m.Quantidade), Garantia = Math.Max(0, g.Sum(m => m.Garantia)),
                Levou = g.Where(m => m.Tipo == TiposMovimentoCasco.Levou).Max(m => (DateTime?)m.Data),
                Prazo = g.Where(m => m.Tipo == TiposMovimentoCasco.Levou && m.PrazoDevolucao != null).Min(m => m.PrazoDevolucao),
            })
            .Where(x => x.Deve > 0)
            .OrderBy(x => x.Prazo is { } p && p < hoje ? 0 : 1).ThenBy(x => x.Cliente).ThenBy(x => x.Tipo)
            .Select(x => new object?[]
            {
                x.Cliente, x.Telefone, x.Tipo, x.Deve, x.Garantia, x.Levou, x.Prazo,
                x.Prazo is not { } p ? "sem prazo" : p < hoje ? "passou do prazo" : "no prazo",
            }).ToList();
        var unidades = linhas.Sum(l => (int)l[3]!);
        var atrasados = linhas.Count(l => (string)l[7]! == "passou do prazo");
        return new
        {
            titulo = "Cascos com os clientes", periodo = Posicao(),
            colunas = new[] { Texto("Cliente"), Texto("Telefone"), Texto("Casco"), Numero("Deve"), Reais("Garantia com a loja"), Data("Último que levou"), Data("Prazo para devolver"), Texto("Situação") },
            linhas,
            resumo = linhas.Count == 0 ? "nenhum cliente com casco da loja"
                : $"{unidades} cascos com {linhas.Select(l => l[0]).Distinct().Count()} clientes · garantia com a loja {Reais(linhas.Sum(l => (decimal)l[4]!))}"
                  + (atrasados > 0 ? $" · {atrasados} passaram do prazo" : ""),
        };
    }

    // Caderno de cascos no período: cada vez que alguém levou ou devolveu.
    private async Task<object> CascosMovimentosAsync(string periodo, DateTime inicio, DateTime fim)
    {
        var movs = await Context.MovimentosCasco.AsNoTracking()
            .Where(m => m.Data >= inicio && m.Data < fim)
            .OrderBy(m => m.Data).ThenBy(m => m.Id).Take(MaxLinhas)
            .Select(m => new { m.Data, ClienteNome = m.Cliente.Nome, TipoNome = m.TipoCasco.Nome, m.Tipo, m.Quantidade, m.Garantia, m.FormaGarantia, m.Observacao, m.UsuarioId })
            .ToListAsync();
        var nomes = await NomesAsync(movs.Select(m => m.UsuarioId));
        var linhas = movs.Select(m => new object?[]
        {
            m.Data, m.ClienteNome, m.TipoNome, m.Tipo == TiposMovimentoCasco.Levou ? "Levou" : "Devolveu", Math.Abs(m.Quantidade),
            m.Garantia, m.Garantia == 0 ? null : m.FormaGarantia == "pix" ? "Pix" : m.FormaGarantia == "dinheiro" ? "Dinheiro" : m.FormaGarantia,
            m.Observacao, m.UsuarioId is { } u && nomes.TryGetValue(u, out var n) ? n : null,
        }).ToList();
        var levou = movs.Where(m => m.Quantidade > 0).Sum(m => m.Quantidade);
        var devolveu = -movs.Where(m => m.Quantidade < 0).Sum(m => m.Quantidade);
        return new
        {
            titulo = "Cascos que saíram e voltaram", periodo,
            colunas = new[] { Data("Data"), Texto("Cliente"), Texto("Casco"), Texto("Movimento"), Numero("Quantidade"), Reais("Garantia"), Texto("Forma"), Texto("Observação"), Texto("Responsável") },
            linhas,
            resumo = $"{linhas.Count} lançamentos · levaram {levou} · devolveram {devolveu} · garantia que ficou {Reais(movs.Sum(m => m.Garantia))}",
        };
    }

    // Contas a pagar que vencem no período (sem as canceladas): o que foi pago, o que está em aberto e o que atrasou.
    private async Task<object> ContasPagarAsync(string periodo, DateOnly de, DateOnly ate)
    {
        var contas = await Context.ContasPagar.AsNoTracking()
            .Where(c => !c.Cancelada && c.Vencimento >= de && c.Vencimento <= ate)
            .OrderBy(c => c.Vencimento).ThenBy(c => c.Id).Take(MaxLinhas)
            .ToListAsync();
        var hoje = HojeEmBrasilia();
        var nomeCategoria = new Dictionary<string, string>
        {
            [CategoriasContaPagar.Fornecedor] = "Fornecedor", [CategoriasContaPagar.Aluguel] = "Aluguel", [CategoriasContaPagar.ContasDaCasa] = "Luz, água, internet",
            [CategoriasContaPagar.Funcionarios] = "Funcionários", [CategoriasContaPagar.Impostos] = "Impostos", [CategoriasContaPagar.Outros] = "Outros",
        };
        string Situacao(ContaPagar c) => c.Paga ? "paga" : c.Vencimento < hoje ? "atrasada" : c.Vencimento == hoje ? "vence hoje" : "em aberto";
        var linhas = contas.Select(c => new object?[]
        {
            c.Vencimento.ToString("yyyy-MM-dd"), c.Descricao, c.Fornecedor, nomeCategoria.TryGetValue(c.Categoria, out var nc) ? nc : c.Categoria,
            c.TotalParcelas > 1 ? $"{c.Parcela} de {c.TotalParcelas}" : null, c.Documento, c.Valor, Situacao(c), c.PagaEm, c.FormaPagamento,
        }).ToList();
        var pago = contas.Where(c => c.Paga).Sum(c => c.Valor);
        var aberto = contas.Where(c => !c.Paga).Sum(c => c.Valor);
        var atrasado = contas.Where(c => !c.Paga && c.Vencimento < hoje).Sum(c => c.Valor);
        return new
        {
            titulo = "Contas a pagar", periodo,
            colunas = new[] { Dia("Vencimento"), Texto("Descrição"), Texto("Fornecedor"), Texto("Categoria"), Texto("Parcela"), Texto("Documento"), Reais("Valor"), Texto("Situação"), Data("Paga em"), Texto("Forma") },
            linhas,
            resumo = $"{linhas.Count} contas · total {Reais(pago + aberto)} · pago {Reais(pago)} · em aberto {Reais(aberto)}" + (atrasado > 0 ? $" · atrasado {Reais(atrasado)}" : ""),
        };
    }

    // Quem está devendo no fiado agora: quanto deve, o limite, quanto ainda pode comprar e a conta mais antiga.
    private async Task<object> FiadoAsync()
    {
        var abertas = await Context.ContasReceber.AsNoTracking()
            .Where(c => c.Status == StatusContaReceber.Pendente && c.ValorPendente > 0)
            .Select(c => new { c.ClienteId, Nome = c.Cliente.Nome, c.Cliente.Telefone, c.Cliente.LimiteFiado, c.ValorPendente, c.DataVencimento })
            .ToListAsync();
        var agora = DateTime.UtcNow;
        var linhas = abertas.GroupBy(c => c.ClienteId)
            .Select(g => new
            {
                g.First().Nome, g.First().Telefone, g.First().LimiteFiado, Deve = g.Sum(c => c.ValorPendente), Contas = g.Count(),
                Venc = g.Min(c => c.DataVencimento), Atrasado = g.Where(c => c.DataVencimento < agora).Sum(c => c.ValorPendente),
            })
            .OrderByDescending(x => x.Atrasado > 0).ThenByDescending(x => x.Deve)
            .Select(x => new object?[]
            {
                x.Nome, x.Telefone, x.Deve, x.Atrasado, x.LimiteFiado, x.LimiteFiado is { } l ? Math.Max(0, l - x.Deve) : null, x.Contas, x.Venc,
                x.LimiteFiado is { } lim && x.Deve > lim ? "acima do limite" : x.Atrasado > 0 ? "atrasado" : "em dia",
            }).ToList();
        return new
        {
            titulo = "Fiado por cliente", periodo = Posicao(),
            colunas = new[] { Texto("Cliente"), Texto("Telefone"), Reais("Deve"), Reais("Atrasado"), Reais("Limite"), Reais("Ainda pode comprar"), Numero("Contas abertas"), Data("Vencimento mais antigo"), Texto("Situação") },
            linhas,
            resumo = linhas.Count == 0 ? "ninguém devendo no fiado"
                : $"{linhas.Count} clientes devendo · total {Reais(linhas.Sum(l => (decimal)l[2]!))} · atrasado {Reais(linhas.Sum(l => (decimal)l[3]!))}",
        };
    }

    // Notas de fornecedor que entraram pelo XML no período.
    private async Task<object> NotasFornecedorAsync(string periodo, DateTime inicio, DateTime fim)
    {
        var notas = await Context.NotasFornecedorImportadas.AsNoTracking()
            .Where(n => n.ImportadaEm >= inicio && n.ImportadaEm < fim)
            .OrderBy(n => n.ImportadaEm).ThenBy(n => n.Id).Take(MaxLinhas)
            .ToListAsync();
        var nomes = await NomesAsync(notas.Select(n => n.UsuarioId));
        var linhas = notas.Select(n => new object?[]
        {
            n.ImportadaEm, n.Fornecedor, n.Numero, n.Chave, n.ValorTotal, n.UsuarioId is { } u && nomes.TryGetValue(u, out var nm) ? nm : null,
        }).ToList();
        return new
        {
            titulo = "Notas do fornecedor (entrada pelo XML)", periodo,
            colunas = new[] { Data("Entrou em"), Texto("Fornecedor"), Texto("Número"), Texto("Chave"), Reais("Valor da nota"), Texto("Responsável") },
            linhas,
            resumo = linhas.Count == 0 ? "nenhuma nota entrou pelo XML no período" : $"{linhas.Count} notas · {Reais(notas.Sum(n => n.ValorTotal))}",
        };
    }
}
