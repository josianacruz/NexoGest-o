namespace NexoGestao.Api.Domain;

// Lista de espera da agenda: quem quer um horário que hoje está cheio. Quando um horário vaga (a cliente cancelou ou
// remarcou), o sistema oferece a vaga para a primeira da lista que cabe nele, UMA pessoa por vez.
public enum StatusEspera { Esperando, Oferecida, EntrouNoLugar, Saiu }

public class EsperaAgenda
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public int ClienteId { get; set; }
    public Cliente Cliente { get; set; } = null!;

    // O serviço que ela quer (nome, duração e valor gravados na hora, igual ao agendamento).
    public int? ServicoId { get; set; }
    public string ServicoNome { get; set; } = string.Empty;
    public int DuracaoMinutos { get; set; }
    public decimal Valor { get; set; }

    // Dia que ela aceita (nulo = qualquer dia) e a faixa de horário (nulo = qualquer hora), no formato "09:00".
    public DateTime? Dia { get; set; }
    public string? HoraDe { get; set; }
    public string? HoraAte { get; set; }

    public StatusEspera Status { get; set; } = StatusEspera.Esperando;
    // Ordem de chegada: quem entrou antes recebe a vaga antes.
    public DateTime DataCriacao { get; set; } = DateTime.UtcNow;
    public DateTime? DataSaida { get; set; }

    public const int MaxServicoNome = 120;
}

// A vaga oferecida para uma pessoa da lista. Só uma fica "Aguardando" por horário: se ela não pode ou não responde
// no prazo, a vaga passa para a próxima.
public enum StatusOferta { Aguardando, Aceita, Recusada, SemResposta, Cancelada }

public class OfertaDeVaga
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public int EsperaId { get; set; }
    public EsperaAgenda Espera { get; set; } = null!;

    // O horário que vagou (de quem cancelou) e o horário oferecido.
    public int? AgendamentoCanceladoId { get; set; }
    public DateTime DataHora { get; set; }

    // Código secreto do link da cliente (nunca o Id).
    public string Token { get; set; } = string.Empty;
    public StatusOferta Status { get; set; } = StatusOferta.Aguardando;
    public DateTime CriadaEm { get; set; } = DateTime.UtcNow;
    // Horas no relógio de Brasília (igual à agenda e ao caixa do salão).
    // A dona tocou em "Enviar": o prazo para responder começa a contar daí.
    public DateTime? EnviadaEm { get; set; }
    public DateTime? ExpiraEm { get; set; }
    public DateTime? RespondidaEm { get; set; }
    public int? AgendamentoNovoId { get; set; }
}
