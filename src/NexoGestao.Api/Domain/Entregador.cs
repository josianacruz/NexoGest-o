namespace NexoGestao.Api.Domain;

// Motoboy (ou entregador) cadastrado pela loja, com o WhatsApp para receber o link da entrega.
// É dado pessoal: fica só nesta empresa (filtro por empresa) e nunca aparece para o cliente nem no link do motoboy.
public class Entregador
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public string Nome { get; set; } = "";
    public string Telefone { get; set; } = ""; // só dígitos, com 55 na frente
    public bool Ativo { get; set; } = true; // "remover" só esconde: pedidos antigos continuam mostrando quem levou
    public DateTime CriadoEm { get; set; } = DateTime.UtcNow;
}
