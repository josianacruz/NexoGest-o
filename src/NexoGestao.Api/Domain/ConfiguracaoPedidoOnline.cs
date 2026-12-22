namespace NexoGestao.Api.Domain;

// Chave Pix: o tipo diz como ler o que a dona digitou (11 números podem ser CPF ou celular).
public enum TipoChavePix
{
    Cpf,
    Cnpj,
    Celular,
    Email,
    Aleatoria
}

// Pedido pelo site da lanchonete, restaurante ou bar. Uma linha por empresa; começa desligado.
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

    // Pix da própria loja: o QR Code sai com o valor do pedido e o dinheiro cai direto na conta da loja, sem taxa.
    // A loja confere no banco se caiu antes de fechar a comanda.
    public TipoChavePix? TipoChavePix { get; set; }
    public string? ChavePix { get; set; }
    public string? NomeRecebedor { get; set; }
    public string? CidadeRecebedor { get; set; }

    public bool TemPix => TipoChavePix is not null && !string.IsNullOrWhiteSpace(ChavePix)
        && !string.IsNullOrWhiteSpace(NomeRecebedor) && !string.IsNullOrWhiteSpace(CidadeRecebedor);
}
