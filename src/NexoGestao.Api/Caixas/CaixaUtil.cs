using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Caixas;

public sealed record LinhaDaForma(string Forma, decimal Valor);

public sealed record ResumoDoCaixa(
    int QuantidadeVendas,
    decimal TotalVendas,
    IReadOnlyList<LinhaDaForma> RecebidoPorForma,
    decimal TotalRecebido,
    decimal FiadoLancado,
    decimal Suprimentos,
    decimal Sangrias,
    decimal DinheiroEsperado,
    decimal TotalEntradas,
    decimal TotalSaidas,
    // Descontos dados nas vendas deste caixa (preço combinado e desconto no total).
    decimal Descontos = 0);

// Regras do caixa num lugar só: qual está aberto, se a venda pode passar e as contas do resumo.
public static class CaixaUtil
{
    public const string CodigoCaixaFechado = "caixa_fechado";
    public const string MensagemCaixaFechado = "O caixa está fechado. Abra o caixa para registrar vendas.";

    // Ordem e nomes em que as formas aparecem no resumo (o fiado fica à parte: ainda não entrou dinheiro).
    private static readonly (FormaPagamentoRecebido Forma, string Rotulo)[] Formas =
    {
        (FormaPagamentoRecebido.Dinheiro, "Dinheiro"),
        (FormaPagamentoRecebido.Pix, "Pix"),
        (FormaPagamentoRecebido.CartaoCredito, "Crédito"),
        (FormaPagamentoRecebido.CartaoDebito, "Débito"),
        (FormaPagamentoRecebido.TransferenciaBancaria, "Transferência"),
        (FormaPagamentoRecebido.Outros, "Outros"),
    };

    public static Task<Caixa?> AbertoAsync(AppDbContext context, int empresaId) =>
        context.Caixas.IgnoreQueryFilters().FirstOrDefaultAsync(c => c.EmpresaId == empresaId && c.FechadoEm == null);

    // A venda (ou o fechamento de comanda/conta) só passa com o caixa aberto, a não ser que a dona tenha desligado a regra.
    public static async Task<bool> BloqueiaVendaAsync(AppDbContext context, int empresaId)
    {
        var exige = await context.Empresas.Where(e => e.Id == empresaId).Select(e => e.ExigirCaixaAberto).FirstOrDefaultAsync();
        if (!exige)
            return false;
        return !await context.Caixas.IgnoreQueryFilters().AnyAsync(c => c.EmpresaId == empresaId && c.FechadoEm == null);
    }

    // 409 com um código fixo: a tela reconhece e mostra o botão "Abrir caixa agora".
    public static ObjectResult RespostaCaixaFechado() =>
        new ConflictObjectResult(new { mensagem = MensagemCaixaFechado, codigo = CodigoCaixaFechado });

    public static async Task<ResumoDoCaixa> ResumoAsync(AppDbContext context, Caixa caixa)
    {
        var vendas = await context.Vendas.IgnoreQueryFilters()
            .Where(v => v.EmpresaId == caixa.EmpresaId && v.CaixaId == caixa.Id && !v.Cancelada)
            .Select(v => new { v.Id, v.Total, v.Desconto })
            .ToListAsync();
        var pagamentos = await context.Pagamentos.IgnoreQueryFilters()
            .Where(p => p.EmpresaId == caixa.EmpresaId && p.CaixaId == caixa.Id)
            .Select(p => new { p.VendaId, p.ContaReceberId, p.Valor, p.FormaPagamento })
            .ToListAsync();
        var movimentos = await context.MovimentosCaixa.IgnoreQueryFilters()
            .Where(m => m.EmpresaId == caixa.EmpresaId && m.CaixaId == caixa.Id)
            .Select(m => new { m.Tipo, m.Valor })
            .ToListAsync();

        var porForma = Formas
            .Select(f => new LinhaDaForma(f.Rotulo, pagamentos.Where(p => p.FormaPagamento == f.Forma).Sum(p => p.Valor)))
            .Where(l => l.Valor != 0 || l.Forma is "Dinheiro" or "Pix" or "Crédito" or "Débito")
            .ToList();

        var totalVendas = vendas.Sum(v => v.Total);
        var idsVendas = vendas.Select(v => v.Id).ToHashSet();
        // Quanto das vendas deste caixa não foi pago na hora (ficou em Cobranças).
        var pagoNaHora = pagamentos.Where(p => p.ContaReceberId == null && idsVendas.Contains(p.VendaId)).Sum(p => p.Valor);
        var fiado = Math.Max(0, totalVendas - pagoNaHora);

        var recebido = pagamentos.Sum(p => p.Valor);
        var dinheiro = pagamentos.Where(p => p.FormaPagamento == FormaPagamentoRecebido.Dinheiro).Sum(p => p.Valor);
        var suprimentos = movimentos.Where(m => m.Tipo == TipoMovimentoCaixa.Suprimento).Sum(m => m.Valor);
        var sangrias = movimentos.Where(m => m.Tipo == TipoMovimentoCaixa.Sangria).Sum(m => m.Valor);

        return new ResumoDoCaixa(
            QuantidadeVendas: vendas.Count,
            TotalVendas: totalVendas,
            RecebidoPorForma: porForma,
            TotalRecebido: recebido,
            FiadoLancado: fiado,
            Suprimentos: suprimentos,
            Sangrias: sangrias,
            DinheiroEsperado: caixa.ValorAbertura + dinheiro + suprimentos - sangrias,
            TotalEntradas: recebido + suprimentos,
            TotalSaidas: sangrias,
            Descontos: vendas.Sum(v => v.Desconto));
    }
}
