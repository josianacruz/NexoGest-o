namespace NexoGestao.Api.Domain;

public class Cliente
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public string Nome { get; set; } = string.Empty;
    public string? Telefone { get; set; }
    public string? Email { get; set; }
    // CPF (11) ou CNPJ (14), só os números. Opcional: serve para quem vende fiado ou emite nota.
    public string? Documento { get; set; }
    public DateTime DataCadastro { get; set; } = DateTime.UtcNow;
    // Aniversário só com dia e mês (sem ano): basta para a mensagem do mês e ninguém precisa contar a idade.
    public int? AniversarioDia { get; set; }
    public int? AniversarioMes { get; set; }
    // Excluir cliente = esconder (Ativo = false). Vendas, horários e contas antigas continuam no histórico com o nome dela.
    public bool Ativo { get; set; } = true;
    // Limite de fiado (depósito): o máximo que o cliente pode ficar devendo. Nulo = sem limite.
    public decimal? LimiteFiado { get; set; }
}
