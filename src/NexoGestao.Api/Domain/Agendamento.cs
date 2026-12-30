namespace NexoGestao.Api.Domain;

public enum StatusAgendamento
{
    Agendado,
    Confirmado,
    Concluido,
    Cancelado,
    Faltou
}

public enum OrigemAgendamento { Manual, Autoagendamento, HorarioVago, Avaliacao, ListaDeEspera }

// O que a cliente fez pelo link do lembrete (a última resposta vale).
public enum RespostaLembrete { Confirmou, Remarcou, Cancelou }

public class Agendamento
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public int ClienteId { get; set; }
    public Cliente Cliente { get; set; } = null!;

    // Referência opcional ao serviço cadastrado (pra pré-preencher o formulário),
    // mas nome/duração/valor ficam gravados aqui também — igual ao preço da venda,
    // o agendamento guarda o que valia na hora, mesmo que o serviço mude depois.
    public int? ServicoId { get; set; }
    public Servico? Servico { get; set; }
    public string ServicoNome { get; set; } = string.Empty;

    public DateTime DataHora { get; set; }
    public int DuracaoMinutos { get; set; }
    public decimal Valor { get; set; }
    public string? Observacao { get; set; }
    public StatusAgendamento Status { get; set; } = StatusAgendamento.Agendado;
    public DateTime DataCriacao { get; set; } = DateTime.UtcNow;

    // Preenchidos só quando o atendimento é concluído — se ValorRecebido ficar
    // abaixo de Valor, o restante vira uma CobrancaAgendamento.
    public decimal? ValorRecebido { get; set; }
    public string? FormaPagamento { get; set; }

    // Marcado com "Chegou" — some com o destaque de atraso na tela.
    public DateTime? HoraChegada { get; set; }

    public OrigemAgendamento Origem { get; set; } = OrigemAgendamento.Manual;

    // Link do lembrete do dia anterior (a cliente confirma, remarca ou cancela sem login). Código secreto e aleatório,
    // nunca o Id; nasce na primeira vez que a dona abre os lembretes de amanhã.
    public string? TokenLembrete { get; set; }
    // A dona tocou em "Avisar" e o WhatsApp abriu com a mensagem (o envio em si é ela quem confirma no celular).
    public DateTime? LembreteEnviadoEm { get; set; }
    public RespostaLembrete? RespostaCliente { get; set; }
    public DateTime? RespostaClienteEm { get; set; }

    // Entrou pela lista de espera no lugar de quem cancelou: o horário de quem saiu (para a agenda mostrar
    // "Ana cancelou, Carla entrou no lugar").
    public int? EntrouNoLugarDeId { get; set; }
}
