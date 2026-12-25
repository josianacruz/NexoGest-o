using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Caixas;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Deposito;

// Repetir: quantas contas iguais lançar, uma por mês (aluguel) ou em parcelas (boleto em 3x). 1 = só esta.
public record ContaPagarRequest(string? Descricao, decimal Valor, DateOnly Vencimento, string? Categoria = null, string? Fornecedor = null,
    string? Documento = null, string? Observacao = null, int Repetir = 1, bool Parcelado = false);
// TirarDoCaixa: pagou com dinheiro da gaveta, então sai do caixa aberto.
public record PagarContaRequest(string? Forma, bool TirarDoCaixa = false, DateOnly? Data = null);

// Contas a pagar (dentro do Depósito): boletos de fornecedor e despesas da loja, com vencimento,
// as que estão atrasadas e o que sobra no mês (o que entrou menos o que foi pago). Só a dona e a gerente.
[ApiController]
[Route("api/empresas/{empresaId:int}/deposito/contas-a-pagar")]
[Authorize]
public class ContasPagarController : TenantControllerBase
{
    public ContasPagarController(AppDbContext context) : base(context) { }

    private static readonly TimeZoneInfo Brasilia = TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo");
    public const decimal ValorMaximo = 10_000_000;
    public const int RepetirMaximo = 24;

    private static DateOnly Hoje() => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, Brasilia));

    private string? QuemFez =>
        User.FindFirstValue(ClaimTypes.Email) ?? User.FindFirstValue(JwtRegisteredClaimNames.Email);

    private static string? Limpo(string? texto, int max) =>
        string.IsNullOrWhiteSpace(texto) ? null : Campos.Limpar(texto) is { Length: > 0 } t ? t[..Math.Min(t.Length, max)] : null;

    private async Task<int?> AutorizarAsync(int empresaId)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        return empresa is not null && DepositoController.PodeAutorizar(PapelAtual) ? empresa : null;
    }

    private static object Linha(ContaPagar c, DateOnly hoje) => new
    {
        c.Id, c.Descricao, c.Fornecedor, c.Categoria, c.Documento, c.Valor, c.Vencimento, c.Paga, c.PagaEm, c.FormaPagamento,
        c.Parcela, c.TotalParcelas, c.Observacao,
        Atrasada = !c.Paga && c.Vencimento < hoje,
        VenceHoje = !c.Paga && c.Vencimento == hoje,
    };

    // Contas do mês (ano/mês do vencimento) mais as atrasadas de antes, e o resumo do mês.
    [HttpGet]
    public async Task<IActionResult> Listar(int empresaId, [FromQuery] int? ano = null, [FromQuery] int? mes = null)
    {
        var empresa = await AutorizarAsync(empresaId);
        if (empresa is null)
            return Forbid();
        var hoje = Hoje();
        var inicio = new DateOnly(ano is >= 2000 and <= 2100 ? ano.Value : hoje.Year, mes is >= 1 and <= 12 ? mes.Value : hoje.Month, 1);
        var fim = inicio.AddMonths(1);

        var contas = await Context.ContasPagar.AsNoTracking()
            .Where(c => !c.Cancelada && ((c.Vencimento >= inicio && c.Vencimento < fim) || (!c.Paga && c.Vencimento < inicio)))
            .OrderBy(c => c.Paga).ThenBy(c => c.Vencimento).ThenBy(c => c.Id)
            .ToListAsync();

        // O que entrou no mês (vendas e fiado recebido) e o que foi pago de contas no mês, pela data do pagamento.
        var inicioUtc = TimeZoneInfo.ConvertTimeToUtc(inicio.ToDateTime(TimeOnly.MinValue), Brasilia);
        var fimUtc = TimeZoneInfo.ConvertTimeToUtc(fim.ToDateTime(TimeOnly.MinValue), Brasilia);
        var entrou = await Context.Pagamentos.AsNoTracking().Where(p => p.Data >= inicioUtc && p.Data < fimUtc).SumAsync(p => (decimal?)p.Valor) ?? 0;
        var pagoNoMes = await Context.ContasPagar.AsNoTracking()
            .Where(c => !c.Cancelada && c.Paga && c.PagaEm >= inicioUtc && c.PagaEm < fimUtc).SumAsync(c => (decimal?)c.Valor) ?? 0;
        var doMes = contas.Where(c => c.Vencimento >= inicio).ToList();
        var fornecedores = await Context.ContasPagar.AsNoTracking()
            .Where(c => c.Fornecedor != null)
            .GroupBy(c => c.Fornecedor!)
            .OrderByDescending(g => g.Max(c => c.CriadaEm))
            .Select(g => g.Key).Take(20).ToListAsync();

        return Ok(new
        {
            ano = inicio.Year,
            mes = inicio.Month,
            contas = contas.Select(c => Linha(c, hoje)),
            resumo = new
            {
                aPagarNoMes = doMes.Where(c => !c.Paga).Sum(c => c.Valor),
                pagoNoMes,
                atrasado = contas.Where(c => !c.Paga && c.Vencimento < hoje).Sum(c => c.Valor),
                quantasAtrasadas = contas.Count(c => !c.Paga && c.Vencimento < hoje),
                venceEm7Dias = contas.Where(c => !c.Paga && c.Vencimento >= hoje && c.Vencimento <= hoje.AddDays(7)).Sum(c => c.Valor),
                entrouNoMes = entrou,
                // O que sobra: o que entrou no mês menos as contas do mês (pagas e as que ainda faltam pagar).
                sobraNoMes = entrou - pagoNoMes - doMes.Where(c => !c.Paga).Sum(c => c.Valor),
            },
            fornecedores,
        });
    }

    private static string? Validar(ContaPagarRequest r, out string descricao, out string categoria)
    {
        descricao = Campos.Limpar(r.Descricao);
        categoria = (r.Categoria ?? CategoriasContaPagar.Fornecedor).Trim().ToLowerInvariant();
        if (descricao.Length < 2)
            return "Escreva o que é a conta, por exemplo Boleto da Ambev ou Aluguel.";
        if (descricao.Length > ContaPagar.MaxDescricao)
            return $"A descrição pode ter até {ContaPagar.MaxDescricao} letras.";
        if (r.Valor <= 0 || r.Valor > ValorMaximo)
            return "Informe o valor da conta.";
        if (r.Vencimento.Year is < 2000 or > 2100)
            return "Confira a data de vencimento.";
        if (!CategoriasContaPagar.Todas.Contains(categoria))
            return "Escolha o tipo da conta.";
        if (r.Repetir is < 1 or > RepetirMaximo)
            return $"Pode repetir até {RepetirMaximo} vezes.";
        return null;
    }

    [HttpPost]
    public async Task<IActionResult> Criar(int empresaId, ContaPagarRequest request)
    {
        var empresa = await AutorizarAsync(empresaId);
        if (empresa is null)
            return Forbid();
        if (Validar(request, out var descricao, out var categoria) is { } erro)
            return BadRequest(new { mensagem = erro });

        var total = request.Repetir;
        var grupo = total > 1 ? Guid.NewGuid() : (Guid?)null;
        // Parcelado: o valor informado é o total, dividido nas parcelas (a última leva os centavos que sobram).
        var valorParcela = request.Parcelado && total > 1 ? decimal.Round(request.Valor / total, 2, MidpointRounding.ToZero) : decimal.Round(request.Valor, 2);
        var contas = new List<ContaPagar>();
        for (var i = 0; i < total; i++)
        {
            var valor = request.Parcelado && total > 1 && i == total - 1 ? decimal.Round(request.Valor, 2) - valorParcela * (total - 1) : valorParcela;
            contas.Add(new ContaPagar
            {
                EmpresaId = empresa.Value,
                Descricao = descricao,
                Fornecedor = Limpo(request.Fornecedor, ContaPagar.MaxFornecedor),
                Categoria = categoria,
                Documento = Limpo(request.Documento, ContaPagar.MaxDocumento),
                Observacao = Limpo(request.Observacao, ContaPagar.MaxObservacao),
                Valor = valor,
                Vencimento = request.Vencimento.AddMonths(i),
                Grupo = grupo,
                Parcela = i + 1,
                TotalParcelas = total,
                UsuarioId = UsuarioId,
            });
        }
        Context.ContasPagar.AddRange(contas);
        await Context.SaveChangesAsync();
        var hoje = Hoje();
        return Ok(contas.Select(c => Linha(c, hoje)));
    }

    [HttpPut("{contaId:int}")]
    public async Task<IActionResult> Mudar(int empresaId, int contaId, ContaPagarRequest request)
    {
        var empresa = await AutorizarAsync(empresaId);
        if (empresa is null)
            return Forbid();
        var conta = await Context.ContasPagar.FirstOrDefaultAsync(c => c.Id == contaId && c.EmpresaId == empresa.Value && !c.Cancelada);
        if (conta is null)
            return NotFound(new { mensagem = "Conta não encontrada." });
        if (conta.Paga)
            return Conflict(new { mensagem = "Essa conta já foi paga. Desfaça o pagamento para mudar." });
        if (Validar(request with { Repetir = 1 }, out var descricao, out var categoria) is { } erro)
            return BadRequest(new { mensagem = erro });
        conta.Descricao = descricao;
        conta.Categoria = categoria;
        conta.Fornecedor = Limpo(request.Fornecedor, ContaPagar.MaxFornecedor);
        conta.Documento = Limpo(request.Documento, ContaPagar.MaxDocumento);
        conta.Observacao = Limpo(request.Observacao, ContaPagar.MaxObservacao);
        conta.Valor = decimal.Round(request.Valor, 2);
        conta.Vencimento = request.Vencimento;
        await Context.SaveChangesAsync();
        return Ok(Linha(conta, Hoje()));
    }

    // Marcar como paga. Em dinheiro da gaveta, sai do caixa aberto (e precisa ter o dinheiro lá).
    [HttpPost("{contaId:int}/pagar")]
    public async Task<IActionResult> Pagar(int empresaId, int contaId, PagarContaRequest request)
    {
        var empresa = await AutorizarAsync(empresaId);
        if (empresa is null)
            return Forbid();
        var forma = request.Forma?.Trim().ToLowerInvariant();
        if (forma is null || !FormasContaPagar.Todas.Contains(forma))
            return BadRequest(new { mensagem = "Diga como pagou: dinheiro, Pix, boleto, cartão ou transferência." });
        var conta = await Context.ContasPagar.FirstOrDefaultAsync(c => c.Id == contaId && c.EmpresaId == empresa.Value && !c.Cancelada);
        if (conta is null)
            return NotFound(new { mensagem = "Conta não encontrada." });
        if (conta.Paga)
            return Ok(Linha(conta, Hoje()));

        var hoje = Hoje();
        var data = request.Data is { } d && d <= hoje && d.Year >= 2000 ? d : hoje;
        Caixa? caixa = null;
        if (request.TirarDoCaixa && forma == "dinheiro")
        {
            caixa = await CaixaUtil.AbertoAsync(Context, empresa.Value);
            if (caixa is null)
                return CaixaUtil.RespostaCaixaFechado();
            var resumo = await CaixaUtil.ResumoAsync(Context, caixa);
            if (conta.Valor > resumo.DinheiroEsperado)
                return BadRequest(new { mensagem = $"Só tem R$ {Campos.Reais(resumo.DinheiroEsperado)} em dinheiro no caixa." });
            var descricao = $"Conta paga: {conta.Descricao}";
            Context.MovimentosCaixa.Add(new MovimentoCaixa
            {
                EmpresaId = empresa.Value,
                CaixaId = caixa.Id,
                Tipo = TipoMovimentoCaixa.Sangria,
                Valor = conta.Valor,
                Descricao = descricao.Length <= MovimentoCaixa.MaxDescricao ? descricao : descricao[..MovimentoCaixa.MaxDescricao],
                Usuario = QuemFez,
            });
        }
        conta.Paga = true;
        conta.FormaPagamento = forma;
        // Pago hoje: hora de agora. Pago em outro dia: meio-dia daquele dia (no horário de Brasília).
        conta.PagaEm = data == hoje ? DateTime.UtcNow : TimeZoneInfo.ConvertTimeToUtc(data.ToDateTime(new TimeOnly(12, 0)), Brasilia);
        await Context.SaveChangesAsync();
        return Ok(Linha(conta, hoje));
    }

    // Marcou como paga sem querer. Se o dinheiro tinha saído da gaveta, a dona devolve pelo Caixa ("Pus dinheiro no caixa").
    [HttpPost("{contaId:int}/desfazer-pagamento")]
    public async Task<IActionResult> DesfazerPagamento(int empresaId, int contaId)
    {
        var empresa = await AutorizarAsync(empresaId);
        if (empresa is null)
            return Forbid();
        var conta = await Context.ContasPagar.FirstOrDefaultAsync(c => c.Id == contaId && c.EmpresaId == empresa.Value && !c.Cancelada);
        if (conta is null)
            return NotFound(new { mensagem = "Conta não encontrada." });
        conta.Paga = false;
        conta.PagaEm = null;
        conta.FormaPagamento = null;
        await Context.SaveChangesAsync();
        return Ok(Linha(conta, Hoje()));
    }

    // Cancelar: some da lista (não apaga do banco). Conta já paga não cancela: desfaça o pagamento antes.
    [HttpDelete("{contaId:int}")]
    public async Task<IActionResult> Cancelar(int empresaId, int contaId)
    {
        var empresa = await AutorizarAsync(empresaId);
        if (empresa is null)
            return Forbid();
        var conta = await Context.ContasPagar.FirstOrDefaultAsync(c => c.Id == contaId && c.EmpresaId == empresa.Value && !c.Cancelada);
        if (conta is null)
            return NotFound(new { mensagem = "Conta não encontrada." });
        if (conta.Paga)
            return Conflict(new { mensagem = "Essa conta já foi paga. Desfaça o pagamento antes de cancelar." });
        conta.Cancelada = true;
        await Context.SaveChangesAsync();
        return NoContent();
    }
}
