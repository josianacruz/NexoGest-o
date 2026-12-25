namespace NexoGestao.Api.Domain;

// Registro simples e denormalizado (guarda o nome do cliente/serviço na hora,
// igual outras entidades do sistema) pra não depender do agendamento ainda existir.
public class Notificacao
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public string Titulo { get; set; } = string.Empty;
    public string ClienteNome { get; set; } = string.Empty;
    public string ServicoNome { get; set; } = string.Empty;
    public DateTime DataHoraAgendamento { get; set; }
    public int? AgendamentoId { get; set; }
    public bool Lida { get; set; } = false;
    public DateTime DataCriacao { get; set; } = DateTime.UtcNow;

    // "agenda" (agendamento, avaliação, pedido do cardápio) ou "estoque" (produto acabando, negativo ou parado).
    // Cada tipo só aparece para a loja que tem o módulo dele ligado (Agenda ou Produtos).
    public string Tipo { get; set; } = TiposNotificacao.Agenda;
    // Aviso de estoque: o produto do aviso (nulo no resumo de vários parados) e a frase explicando o que fazer.
    public int? ProdutoId { get; set; }
    public string? Texto { get; set; }

    public const int MaxTexto = 400;
}

public static class TiposNotificacao
{
    public const string Agenda = "agenda";
    public const string Estoque = "estoque";
}
