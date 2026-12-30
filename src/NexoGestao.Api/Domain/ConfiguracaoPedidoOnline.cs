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
    public string? Aviso { get; set; }
    // Primeiro pedido de cada mesa pelo QR Code espera a equipe tocar em "Aceitar" (evita pedido de quem não está lá).
    public bool ConfirmarPrimeiroPedidoDaMesa { get; set; } = true;
    // Link do cardápio com o nome da loja (site/deposito-mg). Gerado do nome quando liga; a dona pode trocar. Único.
    public string? LinkDaLoja { get; set; }
    public string? CorCardapio { get; set; } // cor do cardápio escolhida pela dona, "#RRGGBB"; sem cor, o cardápio sugere pela foto do produto // ex.: "Entrega só no bairro Centro" ou "Taxa de entrega R$ 5 combinada no WhatsApp"
}
