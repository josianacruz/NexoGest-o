namespace NexoGestao.Api.Domain;

// Registro de acessos que só a administradora vê (tela Novos clientes > Acessos): quem criou conta, quem cadastrou
// loja, quem entrou e quando. "Abriu o cadastro" é só contagem: não guarda nada de quem visitou.
public enum TipoAcesso
{
    AbriuCadastro,
    ContaCriada,
    LojaCadastrada,
    Login,
    // Entrada que pediu código por ser num aparelho novo (o código foi conferido).
    AparelhoNovo,
    // Muitas senhas erradas seguidas vindas do mesmo IP (possível ataque). Guarda o IP, sem e-mail.
    AcessoSuspeito,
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
    // De onde veio a entrada (auditoria de segurança, etapa 2). Só a administradora vê. Guardado 180 dias.
    public string? Ip { get; set; }
    public string? Aparelho { get; set; }
    public string? Cidade { get; set; }
    public string? Estado { get; set; }
    public string? Pais { get; set; }
}
