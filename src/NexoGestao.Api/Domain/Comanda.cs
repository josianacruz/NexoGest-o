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

    public ICollection<ItemComanda> Itens { get; set; } = new List<ItemComanda>();
}
