namespace NexoGestao.Api.Domain;

// Conta do salão: o que a cliente consome no atendimento (o serviço e as comidas e bebidas).
// Todo horário do dia já tem a sua conta (aberta sozinha); quem chega sem horário ganha uma "Nova conta" com o nome.
// Ao fechar, vira uma Venda (Relatórios) com o pagamento e a baixa no estoque.
public class ContaAtendimento
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public int? AgendamentoId { get; set; }
    public Agendamento? Agendamento { get; set; }
    public int? ClienteId { get; set; }
    public Cliente? Cliente { get; set; }
    public string Nome { get; set; } = string.Empty;
    public string? Telefone { get; set; }
    // Dia e hora de Brasília, gravados como os horários da agenda.
    public DateTime DataAbertura { get; set; }
    public DateTime? FechadaEm { get; set; }
    public string? FormaPagamento { get; set; }
    public int? VendaId { get; set; }
    public Venda? Venda { get; set; }

    public ICollection<ItemConta> Itens { get; set; } = new List<ItemConta>();
}

public class ItemConta
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public int ContaAtendimentoId { get; set; }
    public ContaAtendimento Conta { get; set; } = null!;
    public int ProdutoId { get; set; }
    public Produto Produto { get; set; } = null!;
    public string Nome { get; set; } = string.Empty;
    public int Quantidade { get; set; }
    public decimal PrecoUnitario { get; set; }
    public DateTime DataCriacao { get; set; } = DateTime.UtcNow;
}
