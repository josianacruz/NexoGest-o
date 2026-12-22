namespace NexoGestao.Api.Domain;

// Registro de acessos que só a administradora vê (tela Novos clientes > Acessos): quem criou conta, quem cadastrou
// loja, quem entrou e quando. "Abriu o cadastro" é só contagem: não guarda nada de quem visitou.
public enum TipoAcesso
{
    AbriuCadastro,
    ContaCriada,
    LojaCadastrada,
    Login,
}

public class RegistroAcesso
{
    public long Id { get; set; }
    public TipoAcesso Tipo { get; set; }
    public DateTime Data { get; set; } = DateTime.UtcNow;
    public string? UsuarioId { get; set; }
    public string? Email { get; set; }
    public string? Nome { get; set; }
    public int? EmpresaId { get; set; }
    public string? EmpresaNome { get; set; }
}
