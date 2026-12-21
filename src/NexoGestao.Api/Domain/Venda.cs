namespace NexoGestao.Api.Domain;

public class Venda
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public int? ClienteId { get; set; }
    public Cliente? Cliente { get; set; }
    public decimal Total { get; set; }
    // Desconto dado na hora (preço combinado num item e/ou desconto no total). Total já vem com ele descontado.
    public decimal Desconto { get; set; }
    public string FormaPagamento { get; set; } = string.Empty;
    public decimal? ValorRecebido { get; set; }
    public decimal? Troco { get; set; }
    public int? Parcelas { get; set; }
    public decimal? SaldoDevedor { get; set; }
    public DateTime Data { get; set; } = DateTime.UtcNow;
    // Caixa que estava aberto quando a venda foi registrada (marcado sozinho no AppDbContext).
    public int? CaixaId { get; set; }

    // Venda que veio do "Fechar conta" do salão: o serviço feito e quanto ele valeu (os itens são as comidas e bebidas).
    public string? ServicoNome { get; set; }
    public decimal? ValorServico { get; set; }

    // Venda cancelada: continua na lista com a marca, mas o estoque voltou e ela sai dos totais (caixa, relatórios).
    public bool Cancelada { get; set; }
    public DateTime? CanceladaEm { get; set; }

    public ICollection<ItemVenda> Itens { get; set; } = new List<ItemVenda>();
}
