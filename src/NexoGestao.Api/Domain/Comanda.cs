namespace NexoGestao.Api.Domain;

public enum StatusComanda
{
    Aberta,
    Fechada
}

// De onde veio a comanda: aberta no balcão pela dona ou pedida pelo próprio cliente no site.
public enum OrigemComanda
{
    Balcao,
    Site,
    // Valor novo no fim: pedido pelo QR Code da mesa, sem mudar os números já gravados.
    QrCodeMesa,
    AtendimentoInterno
}

// Como o cliente do site quer receber: comer no local (mesa), retirar no balcão ou entrega.
public enum ModoPedido
{
    NoLocal,
    Retirar,
    Entrega
}

// Em que pé está o pedido do site, como o cliente vê na página do pedido. A dona muda com um toque em Comandas.
// "Pronto" é "Saiu para entrega" quando o pedido é para entregar; na mesa ou na retirada é "Pronto".
public enum EtapaPedido
{
    Recebido,
    Preparando,
    Pronto,
    Entregue,
    // Pronto na bancada, esperando o motoboy (só entrega). Valor novo no fim para não
    // mudar o número das etapas já gravadas no banco.
    AguardandoMotoboy
}

public class Comanda
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public int Numero { get; set; }
    public string? NomeCliente { get; set; }
    public StatusComanda Status { get; set; } = StatusComanda.Aberta;
    public int? VendaId { get; set; }
    public Venda? Venda { get; set; }
    public DateTime DataAbertura { get; set; } = DateTime.UtcNow;

    // Só para pedidos feitos pelo site (Origem = Site). Na comanda do balcão ficam vazios.
    public OrigemComanda Origem { get; set; } = OrigemComanda.Balcao;
    public string? CodigoPublico { get; set; } // link de acompanhar do cliente: código aleatório, nunca o Id
    public string? Celular { get; set; }
    public ModoPedido? Modo { get; set; }
    public string? Mesa { get; set; }
    public string? Endereco { get; set; }
    public string? Observacao { get; set; }
    public bool PagarPorPix { get; set; }
    public bool ClienteAvisouPix { get; set; } // o cliente tocou em "Já paguei": a loja ainda confere no banco

    // Etapas e entrega (só pedido do site). O motoboy recebe um link com CodigoEntregador: código aleatório, sem login,
    // que deixa de mostrar o endereço quando o pedido é entregue ou depois de algumas horas.
    public EtapaPedido Etapa { get; set; } = EtapaPedido.Recebido;
    public DateTime? PreparandoEm { get; set; }
    public DateTime? SaiuEm { get; set; }
    public DateTime? EntregueEm { get; set; }
    public string? Entregador { get; set; }
    public int? EntregadorId { get; set; } // quando a loja escolheu um entregador cadastrado (Entregadores)
    public Entregador? EntregadorCadastrado { get; set; }
    public string? CodigoEntregador { get; set; }

    public ICollection<ItemComanda> Itens { get; set; } = new List<ItemComanda>();
}
