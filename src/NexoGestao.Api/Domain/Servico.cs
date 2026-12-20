namespace NexoGestao.Api.Domain;

public class Servico
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public string Nome { get; set; } = string.Empty;
    public int DuracaoMinutos { get; set; }
    public decimal Preco { get; set; }
    public bool Ativo { get; set; } = true;
    public bool PermiteAutoagendamento { get; set; } = false;

    // Cliente precisa mandar foto antes (ex.: cabelo para química): na página de agendar, em vez dos horários,
    // aparece o envio de fotos. A dona responde o valor e só então a cliente escolhe o horário (ver AvaliacaoServico).
    public bool ExigeAvaliacao { get; set; } = false;
}
