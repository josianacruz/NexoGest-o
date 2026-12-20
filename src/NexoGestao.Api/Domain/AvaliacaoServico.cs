namespace NexoGestao.Api.Domain;

// As "etiquetas da caixinha": o pedido de avaliação por foto passa por estes estados, nesta ordem.
// Se um dia a dona quiser cobrar sinal, entra um estado novo entre Orcada e Agendada (ex.: AguardandoSinal).
public enum StatusAvaliacao { AguardandoAvaliacao, Orcada, Agendada, Recusada, Expirada }

// Pedido de avaliação por foto: a cliente manda fotos, a dona responde o valor e a duração, e a cliente marca o
// horário pelo link (token). É como mandar a foto do carro amassado pra oficina antes de levar.
public class AvaliacaoServico
{
    public const int MaxFotos = 3;
    public const int MaxComentario = 500;
    public const int MaxResposta = 500;
    public const int DiasValidadePadrao = 7;
    // "Preciso ver pessoalmente": a cliente marca sozinha uma visita curta, sem valor, para a dona olhar o cabelo.
    public const int MinutosVisitaPresencial = 30;
    public const int DiasGuardandoFotos = 30; // foto de pessoa é dado pessoal (LGPD): some depois disso

    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;

    // Código secreto do link da cliente (igual às Vagas): nunca o Id.
    public string Token { get; set; } = string.Empty;

    public int ClienteId { get; set; }
    public Cliente Cliente { get; set; } = null!;

    public int? ServicoId { get; set; }
    public string ServicoNome { get; set; } = string.Empty; // gravado na hora, como no Agendamento

    public string? Comentario { get; set; }
    public StatusAvaliacao Status { get; set; } = StatusAvaliacao.AguardandoAvaliacao;

    // Resposta da dona. O valor e a duração do agendamento saem SEMPRE daqui (do servidor), nunca da página.
    public decimal? ValorProposto { get; set; }
    public int? DuracaoMinutos { get; set; }
    public string? RespostaDona { get; set; }
    public DateTime? ValidaAte { get; set; }

    public int? AgendamentoId { get; set; }
    public DateTime DataCriacao { get; set; } = DateTime.UtcNow;
    public DateTime? DataResposta { get; set; }

    public ICollection<FotoAvaliacao> Fotos { get; set; } = new List<FotoAvaliacao>();
}

// Fotos do pedido. Ficam numa tabela só delas (não vão para a biblioteca da loja, MidiaLoja), para nunca aparecerem
// em Stories ou produtos. Só abrem por rota com login.
public class FotoAvaliacao
{
    public const int MaxBytes = 400 * 1024;

    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public int AvaliacaoId { get; set; }
    public AvaliacaoServico Avaliacao { get; set; } = null!;
    public string ContentType { get; set; } = "image/jpeg";
    public byte[] Dados { get; set; } = Array.Empty<byte>();
    public DateTime DataCriacao { get; set; } = DateTime.UtcNow;
}
