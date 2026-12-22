namespace NexoGestao.Api.Domain;

// Pedido pelo site da lanchonete, restaurante ou bar. Uma linha por empresa; começa desligado.
// O Pix do pedido usa a chave Pix da loja (ConfiguracaoPix), a mesma do caixa, das comandas e das cobranças.
public class ConfiguracaoPedidoOnline
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public bool Ativo { get; set; }
    public bool AceitaNoLocal { get; set; } = true;
    public bool AceitaRetirar { get; set; } = true;
    public bool AceitaEntrega { get; set; }
    public string? Aviso { get; set; } // ex.: "Entrega só no bairro Centro" ou "Taxa de entrega R$ 5 combinada no WhatsApp"
}
