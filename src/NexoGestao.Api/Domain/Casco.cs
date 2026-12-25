namespace NexoGestao.Api.Domain;

// Cascos e vasilhames (depósito de bebidas): garrafa retornável ou garrafão que o cliente leva cheio e devolve vazio.
// Cada loja cadastra os seus tipos (ex.: "Casco 600 ml", "Garrafão 20 L") com o valor da garantia de cada um.
public class TipoCasco
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public string Nome { get; set; } = string.Empty;
    // Quanto a loja cobra de garantia por unidade, quando o cliente leva sem deixar um vazio no lugar. 0 = sem garantia.
    public decimal ValorGarantia { get; set; }
    public bool Ativo { get; set; } = true;
    public DateTime CriadoEm { get; set; } = DateTime.UtcNow;

    public const int MaxNome = 60;
}

// Uma linha do caderno de cascos: o cliente levou (quantidade positiva) ou devolveu (negativa).
// O que o cliente ainda deve é a soma das quantidades daquele cliente e daquele tipo.
public class MovimentoCasco
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public int TipoCascoId { get; set; }
    public TipoCasco TipoCasco { get; set; } = null!;
    public int ClienteId { get; set; }
    public Cliente Cliente { get; set; } = null!;
    public string Tipo { get; set; } = TiposMovimentoCasco.Levou;
    public int Quantidade { get; set; }
    // Garantia que entrou (positiva, quando levou) ou que voltou para o cliente (negativa, quando devolveu).
    public decimal Garantia { get; set; }
    // "dinheiro" ou "pix": a garantia em dinheiro entra (ou sai) da gaveta do caixa aberto.
    public string? FormaGarantia { get; set; }
    // Até quando o cliente combinou devolver (só no "levou"). Nulo = sem prazo.
    public DateTime? PrazoDevolucao { get; set; }
    public string? Observacao { get; set; }
    public string? UsuarioId { get; set; }
    public DateTime Data { get; set; } = DateTime.UtcNow;
    // Mesmo envio repetido (toque duplo, internet voltando) não lança duas vezes.
    public string? ChaveEnvio { get; set; }

    public const int MaxObservacao = 200;
}

public static class TiposMovimentoCasco
{
    public const string Levou = "levou";
    public const string Devolveu = "devolveu";
}
