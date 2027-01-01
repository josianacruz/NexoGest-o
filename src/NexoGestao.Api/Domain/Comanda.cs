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
    Site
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
// O que a mesa pediu pelo celular, para acender na tela de Comandas.
public enum ChamadoMesa
{
    Garcom,
    Conta
}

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
    public string? Bairro { get; set; } // bairro escolhido na lista da loja (a taxa vem dele)
    public decimal TaxaEntrega { get; set; } // entra no total da comanda e da venda
    // Fidelidade: desconto que o cliente ganhou por juntar pedidos (sai do total; a loja confirma ao fechar).
    public decimal DescontoFidelidade { get; set; }
    public bool ConfirmouIdade { get; set; } // o cliente marcou "tenho 18 anos ou mais" ao pedir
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

    // Onde o motoboy está agora: só enquanto o pedido está a caminho e só se ele tocou em "Mostrar onde estou".
    // Guarda apenas o último ponto (sem histórico) e apaga quando entrega, quando para de mostrar ou quando o pedido volta.
    public double? LatitudeMotoboy { get; set; }
    public double? LongitudeMotoboy { get; set; }
    public DateTime? LocalizacaoEm { get; set; }

    public void ApagarLocalizacao()
    {
        LatitudeMotoboy = null;
        LongitudeMotoboy = null;
        LocalizacaoEm = null;
    }

    // Mesa pelo QR Code (só pedido do site com Modo NoLocal e mesa). Cada pedido novo da mesma mesa entra nesta mesma
    // comanda enquanto ela está aberta, em vez de abrir outra: a mesa tem uma conta só.
    public int PedidosNaMesa { get; set; } // quantos pedidos do site entraram nesta comanda (0 = comanda do balcão)
    public bool AguardandoAceite { get; set; } // primeiro pedido da mesa: a equipe confirma que é de verdade
    public DateTime? GarcomChamadoEm { get; set; } // o cliente tocou em "Chamar o garçom"
    public DateTime? ContaPedidaEm { get; set; } // o cliente tocou em "Pedir a conta" (aparece o Pix do total, se a loja tem)
    public DateTime? ChamadoAtendidoEm { get; set; } // a equipe tocou em "Já atendi": o aviso some até um chamado novo
    public string? UltimaChaveDoPedido { get; set; } // chave do último envio: toque duplo não soma os itens duas vezes

    public ICollection<ItemComanda> Itens { get; set; } = new List<ItemComanda>();
}
