using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Produtos;

// Avisos de estoque no sininho de cada loja, sem pesar o sistema:
//  - na hora da venda/saída (junto do mesmo salvamento, sem varredura): produto chegou no mínimo, zerou ou ficou negativo;
//  - uma vez por dia (AvisosDeEstoqueService): produtos parados há 30 dias ou mais, num aviso só por loja.
// Não repete: o produto guarda o último nível avisado e só avisa de novo depois que a loja repõe.
// Só para lojas com o módulo Produtos ligado (trava por ramo).
public static class AvisosDeEstoque
{
    public const int Normal = 0, NoMinimo = 1, Zerado = 2, Negativo = 3;
    public const int DiasParado = 30;

    // Nível do estoque pelo saldo (na unidade do produto: unidades, ou ml/g nos fracionados).
    public static int Nivel(Produto p, decimal saldo)
    {
        if (saldo < 0) return Negativo;
        if (saldo == 0) return Zerado;
        var limite = Kardex.EmFracao(p) ? p.EstoqueMinimo * (decimal)p.ConteudoMl : p.EstoqueMinimo;
        if (p.EstoqueMinimo > 0 && saldo <= limite) return NoMinimo;
        return Normal;
    }

    // Chamado pelo AppDbContext antes de salvar, quando o salvamento tem linhas novas no kardex.
    // Nunca derruba a venda: se algo der errado aqui, só deixa de avisar.
    public static async Task AvaliarAsync(AppDbContext context, IReadOnlyList<MovimentacaoEstoque> novas, CancellationToken ct)
    {
        try
        {
            // O último saldo de cada produto neste salvamento, e se houve saída (só saída avisa) ou venda (tira o "parado").
            var porProduto = new Dictionary<int, (int EmpresaId, decimal Saldo, bool Saiu, bool Vendeu)>();
            foreach (var m in novas)
            {
                if (m.ProdutoId <= 0) continue;
                var antes = porProduto.GetValueOrDefault(m.ProdutoId);
                porProduto[m.ProdutoId] = (m.EmpresaId, m.SaldoDepois, antes.Saiu || m.Quantidade < 0, antes.Vendeu || m.Tipo == TiposMovimentacao.Venda);
            }
            if (porProduto.Count == 0) return;

            var ids = porProduto.Keys.ToList();
            var produtos = await context.Produtos.IgnoreQueryFilters().Where(p => ids.Contains(p.Id)).ToListAsync(ct);
            var empresas = produtos.Select(p => p.EmpresaId).Distinct().ToList();
            var comProdutos = await EmpresasComModuloAsync(context, empresas, Modulo.Produtos, ct);

            foreach (var p in produtos)
            {
                var (empresaId, saldo, saiu, vendeu) = porProduto[p.Id];
                if (empresaId != p.EmpresaId || p.EhCombo) continue;
                if (vendeu && p.AvisoParadoEm != null) p.AvisoParadoEm = null;

                var nivel = Nivel(p, saldo);
                if (nivel > p.AvisoEstoqueNivel && saiu && p.Ativo && !p.Excluido && comProdutos.Contains(p.EmpresaId))
                {
                    var (titulo, texto) = TextoDoNivel(p, nivel, saldo);
                    context.Notificacoes.Add(new Notificacao
                    {
                        EmpresaId = p.EmpresaId,
                        Tipo = TiposNotificacao.Estoque,
                        ProdutoId = p.Id,
                        Titulo = titulo,
                        ServicoNome = p.Nome,
                        Texto = texto,
                        DataHoraAgendamento = DateTime.UtcNow,
                    });
                }
                if (nivel != p.AvisoEstoqueNivel) p.AvisoEstoqueNivel = nivel;
            }
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // Aviso é extra: a venda continua normalmente.
        }
    }

    public static (string Titulo, string Texto) TextoDoNivel(Produto p, int nivel, decimal saldo) => nivel switch
    {
        Negativo => ($"{p.Nome}: estoque negativo",
            $"O sistema mostra {TextoSaldo(p, saldo)}. Vendeu mais do que estava cadastrado: confira a contagem e acerte o estoque."),
        Zerado => ($"{p.Nome} acabou", "O estoque chegou a zero. Repor?"),
        _ => ($"{p.Nome} está acabando",
            $"Restam {TextoSaldo(p, saldo)} e o mínimo cadastrado é {TextoMinimo(p)}. Repor?"),
    };

    private static string TextoSaldo(Produto p, decimal saldo) =>
        Kardex.EmFracao(p) ? $"{Math.Round(saldo):0} {Kardex.Unidade(p)}" : $"{saldo:0} un";

    private static string TextoMinimo(Produto p) =>
        Kardex.EmFracao(p) ? $"{p.EstoqueMinimo * p.ConteudoMl} {Kardex.Unidade(p)}" : $"{p.EstoqueMinimo} un";

    // Empresas (da lista) com o módulo liberado, pela mesma regra da API: sem configuração de módulos, tudo liberado
    // menos os de ligação explícita; com configuração, só os ligados.
    public static async Task<HashSet<int>> EmpresasComModuloAsync(AppDbContext context, IReadOnlyCollection<int> empresas, Modulo modulo, CancellationToken ct = default)
    {
        if (empresas.Count == 0) return new();
        var linhas = await context.ModulosEmpresa.IgnoreQueryFilters()
            .Where(m => empresas.Contains(m.EmpresaId))
            .Select(m => new { m.EmpresaId, m.Modulo, m.Habilitado })
            .ToListAsync(ct);
        var liberadas = new HashSet<int>();
        foreach (var empresaId in empresas)
        {
            var daEmpresa = linhas.Where(l => l.EmpresaId == empresaId).ToList();
            var liberado = daEmpresa.Count == 0
                ? !ModulosPadrao.SoComLigacaoExplicita.Contains(modulo)
                : daEmpresa.Any(l => l.Modulo == modulo && l.Habilitado);
            if (liberado) liberadas.Add(empresaId);
        }
        return liberadas;
    }

    // A checagem de uma vez por dia: produtos com estoque que não vendem há 30 dias ou mais.
    // Um aviso por loja (com os nomes), e cada produto só entra de novo depois de voltar a vender.
    // Retorna quantas lojas foram avisadas.
    public static async Task<int> AvisarParadosAsync(AppDbContext context, DateTime agora, CancellationToken ct = default)
    {
        var empresas = (await context.Empresas.IgnoreQueryFilters()
                .Select(e => new { e.Id, e.TesteAte, e.Bloqueada })
                .ToListAsync(ct))
            .Where(e => !TesteGratis.Bloqueia(TesteGratis.Situacao(e.TesteAte, e.Bloqueada, agora)))
            .Select(e => e.Id)
            .ToList();
        var ativas = (await EmpresasComModuloAsync(context, empresas, Modulo.Produtos, ct)).ToList();
        if (ativas.Count == 0) return 0;

        var limite = agora.AddDays(-DiasParado);
        // Uma consulta só. A referência é a última venda (pelo kardex, que inclui itens vendidos dentro de combo,
        // ou pelos itens das vendas antigas); se nunca vendeu, a primeira entrada no estoque. Sem nenhuma das duas, não dá
        // para saber há quanto tempo está parado, então fica de fora.
        var candidatos = await context.Produtos.IgnoreQueryFilters()
            .Where(p => ativas.Contains(p.EmpresaId) && p.Ativo && !p.Excluido && !p.EhCombo
                        && p.AvisoParadoEm == null && (p.Estoque > 0 || p.EstoqueMl > 0))
            .Select(p => new
            {
                p.Id,
                p.EmpresaId,
                p.Nome,
                UltimaSaidaVenda = context.MovimentacoesEstoque.IgnoreQueryFilters()
                    .Where(m => m.EmpresaId == p.EmpresaId && m.ProdutoId == p.Id && m.Tipo == TiposMovimentacao.Venda)
                    .Max(m => (DateTime?)m.Data),
                UltimoItemVendido = context.ItensVenda.IgnoreQueryFilters()
                    .Where(i => i.ProdutoId == p.Id && !i.Venda.Cancelada)
                    .Max(i => (DateTime?)i.Venda.Data),
                PrimeiraEntrada = context.MovimentacoesEstoque.IgnoreQueryFilters()
                    .Where(m => m.EmpresaId == p.EmpresaId && m.ProdutoId == p.Id && m.Quantidade > 0)
                    .Min(m => (DateTime?)m.Data),
            })
            .ToListAsync(ct);

        var parados = candidatos
            .Select(c => new Parado(c.Id, c.EmpresaId, c.Nome,
                Maior(c.UltimaSaidaVenda, c.UltimoItemVendido) ?? c.PrimeiraEntrada ?? DateTime.MaxValue,
                c.UltimaSaidaVenda != null || c.UltimoItemVendido != null))
            .Where(c => c.Desde < limite)
            .ToList();
        if (parados.Count == 0) return 0;

        foreach (var loja in parados.GroupBy(p => p.EmpresaId))
        {
            var lista = loja.OrderBy(p => p.Desde).ToList();
            string titulo, texto;
            if (lista.Count == 1)
            {
                var p = lista[0];
                titulo = $"{p.Nome} parado há {(int)(agora - p.Desde).TotalDays} dias";
                texto = p.Vendeu
                    ? $"Sem vender desde {Dia(p.Desde)}. Uma promoção ou um combo pode ajudar a girar."
                    : $"Está no estoque desde {Dia(p.Desde)} e ainda não vendeu. Uma promoção ou um combo pode ajudar a girar.";
            }
            else
            {
                titulo = $"{lista.Count} produtos parados há {DiasParado} dias ou mais";
                var nomes = lista.Take(5).Select(p => $"{p.Nome} ({(p.Vendeu ? "sem vender desde" : "parado desde")} {Dia(p.Desde)})").ToList();
                texto = string.Join(", ", nomes) + (lista.Count > 5 ? $" e mais {lista.Count - 5}." : ".");
            }
            if (texto.Length > Notificacao.MaxTexto) texto = texto[..(Notificacao.MaxTexto - 1)] + "…";
            context.Notificacoes.Add(new Notificacao
            {
                EmpresaId = loja.Key,
                Tipo = TiposNotificacao.Estoque,
                ProdutoId = lista.Count == 1 ? lista[0].Id : null,
                Titulo = titulo,
                ServicoNome = lista.Count == 1 ? lista[0].Nome : string.Empty,
                Texto = texto,
                DataHoraAgendamento = agora,
            });
        }

        var idsParados = parados.Select(p => p.Id).ToList();
        var marcar = await context.Produtos.IgnoreQueryFilters().Where(p => idsParados.Contains(p.Id)).ToListAsync(ct);
        foreach (var p in marcar) p.AvisoParadoEm = agora;
        await context.SaveChangesAsync(ct);
        return parados.Select(p => p.EmpresaId).Distinct().Count();
    }

    private record Parado(int Id, int EmpresaId, string Nome, DateTime Desde, bool Vendeu);

    // Data no horário de Brasília (UTC-3), como a loja vê.
    private static string Dia(DateTime utc) => utc.AddHours(-3).ToString("dd/MM");

    private static DateTime? Maior(DateTime? a, DateTime? b) => a is null ? b : b is null ? a : (a > b ? a : b);
}

// Roda a checagem dos parados uma vez por dia, de manhã (horário de Brasília). Acorda de hora em hora só para ver o
// relógio, sem tocar no banco; o banco Neon só é consultado na checagem do dia.
public class AvisosDeEstoqueService : BackgroundService
{
    private readonly IServiceScopeFactory _escopos;
    private readonly ILogger<AvisosDeEstoqueService> _log;
    private DateOnly? _ultimoDia;

    public AvisosDeEstoqueService(IServiceScopeFactory escopos, ILogger<AvisosDeEstoqueService> log)
    {
        _escopos = escopos;
        _log = log;
    }

    public static bool HoraDeChecar(DateTime agoraUtc, DateOnly? ultimoDia)
    {
        var local = agoraUtc.AddHours(-3);
        return local.Hour >= 8 && ultimoDia != DateOnly.FromDateTime(local);
    }

    protected override async Task ExecuteAsync(CancellationToken parar)
    {
        try
        {
            await Task.Delay(TimeSpan.FromMinutes(3), parar);
            using var relogio = new PeriodicTimer(TimeSpan.FromHours(1));
            do
            {
                var agora = DateTime.UtcNow;
                if (!HoraDeChecar(agora, _ultimoDia)) continue;
                _ultimoDia = DateOnly.FromDateTime(agora.AddHours(-3));
                try
                {
                    using var escopo = _escopos.CreateScope();
                    var n = await AvisosDeEstoque.AvisarParadosAsync(escopo.ServiceProvider.GetRequiredService<AppDbContext>(), agora, parar);
                    if (n > 0)
                        _log.LogInformation("Estoque parado: aviso no sininho para {Lojas} loja(s).", n);
                }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    _log.LogWarning(e, "Falha na checagem de estoque parado; tenta de novo amanhã.");
                }
            } while (await relogio.WaitForNextTickAsync(parar));
        }
        catch (OperationCanceledException) { }
    }
}
