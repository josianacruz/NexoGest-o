namespace NexoGestao.Api.Domain;

// Caixa do dia: abre com o troco (dinheiro que já está na gaveta), recebe as vendas e os recebimentos enquanto
// está aberto, guarda as retiradas (sangria) e os reforços (suprimento) e fecha com o dinheiro contado.
// Só um caixa aberto por empresa de cada vez (índice único filtrado no AppDbContext).
public class Caixa
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;

    public DateTime AbertoEm { get; set; } = DateTime.UtcNow;
    public string? AbertoPor { get; set; }
    public decimal ValorAbertura { get; set; }
    public string? ObservacaoAbertura { get; set; }

    public DateTime? FechadoEm { get; set; }
    public string? FechadoPor { get; set; }
    // Dinheiro que a pessoa contou na gaveta ao fechar, e o que o sistema esperava (guardado no fechamento).
    public decimal? ValorContado { get; set; }
    public decimal? DinheiroEsperado { get; set; }
    public string? ObservacaoFechamento { get; set; }

    public ICollection<MovimentoCaixa> Movimentos { get; set; } = new List<MovimentoCaixa>();

    public const int MaxObservacao = 500;
}

public enum TipoMovimentoCaixa
{
    // Dinheiro que entra na gaveta sem ser venda (ex.: mais troco).
    Suprimento,
    // Dinheiro que sai da gaveta (ex.: pagar um fornecedor, levar para o banco).
    Sangria,
}

public class MovimentoCaixa
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public int CaixaId { get; set; }
    public Caixa Caixa { get; set; } = null!;
    public TipoMovimentoCaixa Tipo { get; set; }
    public decimal Valor { get; set; }
    public string Descricao { get; set; } = string.Empty;
    public string? Usuario { get; set; }
    public DateTime Data { get; set; } = DateTime.UtcNow;

    public const int MaxDescricao = 200;
}
