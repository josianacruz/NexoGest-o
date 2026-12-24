namespace NexoGestao.Api.Domain;

// O que cada pessoa da loja pode ver e fazer (a trava fica em TenantControllerBase e o menu acompanha):
// - Dono/Gerente/Atendente: como sempre foi.
// - Caixa: vende, recebe, fecha comanda e acompanha entregas; não vê custo nem relatórios do dono.
// - Cozinha: só a tela da cozinha (pedidos, itens, observação e botão Pronto); sem preço, cliente ou caixa.
// O motoboy não é membro: ele recebe o link público da entrega dele (EntregaPublicaController).
// Valores novos no fim para não mudar o número dos papéis já gravados no banco.
public enum PapelUsuario
{
    Dono,
    Gerente,
    Atendente,
    Caixa,
    Cozinha
}

public class MembroEmpresa
{
    public int Id { get; set; }
    public string UsuarioId { get; set; } = string.Empty;
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public PapelUsuario Papel { get; set; }
}
