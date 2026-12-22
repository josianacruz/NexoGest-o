namespace NexoGestao.Api.Domain;

public class Cliente
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public string Nome { get; set; } = string.Empty;
    public string? Telefone { get; set; }
    public string? Email { get; set; }
    public DateTime DataCadastro { get; set; } = DateTime.UtcNow;
    // Aniversário só com dia e mês (sem ano): basta para a mensagem do mês e ninguém precisa contar a idade.
    public int? AniversarioDia { get; set; }
    public int? AniversarioMes { get; set; }
    // Excluir cliente = esconder (Ativo = false). Vendas, horários e contas antigas continuam no histórico com o nome dela.
    public bool Ativo { get; set; } = true;
}
