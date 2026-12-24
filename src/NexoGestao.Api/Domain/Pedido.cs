namespace NexoGestao.Api.Domain;

// Etapa 1 da reestruturação da lanchonete: o Pedido é uma entidade própria, ligada à comanda
// quando aplicável (uma comanda pode ter vários pedidos). Ele é só operacional: estoque e caixa
// continuam saindo da comanda/venda de sempre, sem duplicar baixa nem recebimento.
// Origem (de onde veio) e Modalidade (como o cliente recebe) são campos separados, assim como
// os três status independentes: produção, destino e pagamento.
public enum StatusProducao
{
    Recebido,
    Preparando,
    Pronto,
    Cancelado
}

public enum StatusDestino
{
    AguardandoExpedicao,
    AguardandoServicoMesa,
    Servido,
    AguardandoRetirada,
    Retirado,
    AguardandoEntregador,
    Coletado,
    SaiuParaEntrega,
    Entregue,
    Cancelado
}

public enum StatusPagamentoPedido
{
    Pendente,
    Pago,
    Parcial,
    Estornado
}

public class Pedido
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public int? ComandaId { get; set; }
    public Comanda? Comanda { get; set; }
    public int Numero { get; set; }
    public OrigemComanda Origem { get; set; } = OrigemComanda.Balcao;
    public ModoPedido Modalidade { get; set; } = ModoPedido.NoLocal;
    public StatusProducao Producao { get; set; } = StatusProducao.Recebido;
    public StatusDestino Destino { get; set; } = StatusDestino.AguardandoExpedicao;
    public StatusPagamentoPedido Pagamento { get; set; } = StatusPagamentoPedido.Pendente;
    public string? NomeCliente { get; set; }
    public string? Celular { get; set; }
    public string? Mesa { get; set; }
    public string? Endereco { get; set; }
    public string? Observacao { get; set; }
    public DateTime CriadoEm { get; set; } = DateTime.UtcNow;
    public DateTime AtualizadoEm { get; set; } = DateTime.UtcNow;

    public ICollection<ItemPedido> Itens { get; set; } = new List<ItemPedido>();
    public ICollection<HistoricoPedido> Historico { get; set; } = new List<HistoricoPedido>();
}

// Fotografia do item no momento do pedido (nome e preço), para o pedido não mudar
// se o produto for editado depois. Não baixa estoque: quem baixa é o fechamento da comanda.
public class ItemPedido
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public int PedidoId { get; set; }
    public Pedido Pedido { get; set; } = null!;
    public int? ProdutoId { get; set; }
    public string Nome { get; set; } = string.Empty;
    public int Quantidade { get; set; }
    public decimal PrecoUnitario { get; set; }
    public string? Observacao { get; set; }
}

// Histórico imutável (só acrescenta): o AppDbContext recusa alterar ou apagar um registro daqui.
public class HistoricoPedido
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public int PedidoId { get; set; }
    public Pedido Pedido { get; set; } = null!;
    public string Campo { get; set; } = string.Empty; // Criacao, Producao, Destino ou Pagamento
    public string? De { get; set; }
    public string Para { get; set; } = string.Empty;
    public string? UsuarioId { get; set; }
    public DateTime CriadoEm { get; set; } = DateTime.UtcNow;
}
