namespace NexoGestao.Api.Domain;

// Uma linha do kardex: tudo que entra ou sai do estoque de um produto (venda, estorno, compra, conferência, ajuste).
// Quantidade negativa = saiu, positiva = entrou, na unidade do produto: "un" conta unidades;
// "ml"/"g" conta o total em ml ou g (1 garrafa de 1000 ml que sai = -1000).
public class MovimentacaoEstoque
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public int ProdutoId { get; set; }
    public Produto Produto { get; set; } = null!;
    // O produto vendido que puxou a baixa (o copão, quando o insumo é o whisky). Nulo em compra/ajuste.
    public int? ProdutoVendidoId { get; set; }
    public int? VendaId { get; set; }
    public Venda? Venda { get; set; }
    public string Tipo { get; set; } = TiposMovimentacao.Venda;
    public decimal Quantidade { get; set; }
    public string Unidade { get; set; } = UnidadesMedida.Unidade;
    // Saldo do produto logo depois do movimento, na mesma unidade.
    public decimal SaldoDepois { get; set; }
    public DateTime Data { get; set; } = DateTime.UtcNow;
    public string? UsuarioId { get; set; }
    public string? Motivo { get; set; }

    // Entrada de mercadoria (Depósito): de quem veio e a nota fiscal, se tiver.
    public string? Fornecedor { get; set; }
    public string? NotaFiscal { get; set; }
    // Saída de mercadoria (Depósito): para onde foi e o tipo do motivo (perda, avaria, consumo, vencido, outro).
    public string? Destino { get; set; }
    public string? MotivoTipo { get; set; }
    // Chave de cada envio da tela: o mesmo envio repetido (toque duplo, internet voltando) não lança duas vezes.
    public string? ChaveEnvio { get; set; }

    public const int MaxMotivo = 200;
    public const int MaxFornecedor = 120;
    public const int MaxNotaFiscal = 60;
    public const int MaxDestino = 120;
}

public static class MotivosDeSaida
{
    public const string Perda = "perda";
    public const string Avaria = "avaria";
    public const string Consumo = "consumo";
    public const string Vencido = "vencido";
    public const string Outro = "outro";
    public static readonly string[] Todos = { Perda, Avaria, Consumo, Vencido, Outro };
}

public static class TiposMovimentacao
{
    public const string Venda = "venda";
    public const string Estorno = "estorno";
    public const string Compra = "compra";
    public const string Conferencia = "conferencia";
    public const string Ajuste = "ajuste";
    public const string Saida = "saida";
}

public static class UnidadesMedida
{
    public const string Unidade = "un";
    public const string Ml = "ml";
    public const string Grama = "g";
    public static readonly string[] Todas = { Unidade, Ml, Grama };
}
