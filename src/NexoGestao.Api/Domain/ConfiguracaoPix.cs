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

// Pix da própria loja, um por empresa. Vale em todo lugar onde o cliente paga: venda no caixa, fiado,
// comanda, conta do salão, atendimento da agenda, cobrança e pedido pelo site.
// O QR Code sai com o valor certo e o dinheiro cai direto na conta da loja, sem taxa e sem empresa no meio.
// O sistema não fica sabendo sozinho que caiu: quem recebe confere no app do banco.
public class ConfiguracaoPix
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public TipoChavePix TipoChavePix { get; set; }
    public string ChavePix { get; set; } = "";
    public string NomeRecebedor { get; set; } = "";
    public string CidadeRecebedor { get; set; } = "";
}
