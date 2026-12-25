namespace NexoGestao.Api.Domain;

// Conta a pagar da loja (boleto de fornecedor, aluguel, luz, funcionário...): quanto, quando vence e se já foi paga.
// Cancelar não apaga: a conta some da lista, mas fica no histórico.
public class ContaPagar
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public string Descricao { get; set; } = string.Empty;
    public string? Fornecedor { get; set; }
    public string Categoria { get; set; } = CategoriasContaPagar.Fornecedor;
    // Número do boleto ou da nota, se a dona quiser guardar.
    public string? Documento { get; set; }
    public decimal Valor { get; set; }
    public DateOnly Vencimento { get; set; }
    public bool Paga { get; set; }
    public DateTime? PagaEm { get; set; }
    public string? FormaPagamento { get; set; }
    public bool Cancelada { get; set; }
    // Contas lançadas juntas (repetir todo mês ou parcelas) têm o mesmo grupo, para a tela mostrar "2 de 6".
    public Guid? Grupo { get; set; }
    public int Parcela { get; set; } = 1;
    public int TotalParcelas { get; set; } = 1;
    public string? Observacao { get; set; }
    public string? UsuarioId { get; set; }
    public DateTime CriadaEm { get; set; } = DateTime.UtcNow;

    public const int MaxDescricao = 120;
    public const int MaxFornecedor = 120;
    public const int MaxDocumento = 60;
    public const int MaxObservacao = 200;
}

public static class CategoriasContaPagar
{
    public const string Fornecedor = "fornecedor";
    public const string Aluguel = "aluguel";
    public const string ContasDaCasa = "contas"; // luz, água, internet, gás
    public const string Funcionarios = "funcionarios";
    public const string Impostos = "impostos";
    public const string Outros = "outros";
    public static readonly string[] Todas = { Fornecedor, Aluguel, ContasDaCasa, Funcionarios, Impostos, Outros };
}

public static class FormasContaPagar
{
    public static readonly string[] Todas = { "dinheiro", "pix", "boleto", "cartao", "transferencia" };
}
