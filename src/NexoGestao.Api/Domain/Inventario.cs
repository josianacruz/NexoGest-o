namespace NexoGestao.Api.Domain;

// Inventário mensal do Depósito (balanço): abre o mês, guarda o saldo do sistema na data de corte, a equipe conta
// sem ver esse saldo, a dona ou a gerente justifica as diferenças e aprova; só então o estoque é ajustado.
// Fechado (ou cancelado), não muda mais.
public enum StatusInventario
{
    Contagem,              // a equipe está contando (folha sem saldo)
    Conferencia,           // contagem enviada: dona/gerente vê as diferenças e escreve as justificativas
    AguardandoAprovacao,   // justificado e enviado para aprovar
    Fechado,               // aprovado: estoque ajustado, só leitura
    Cancelado,
}

public class Inventario
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public string Referencia { get; set; } = string.Empty; // mês do balanço, "2026-12"
    public DateTime DataCorte { get; set; } = DateTime.UtcNow;
    public StatusInventario Status { get; set; } = StatusInventario.Contagem;
    public string? AbertoPor { get; set; }
    public DateTime AbertoEm { get; set; } = DateTime.UtcNow;
    public string? ContagemEnviadaPor { get; set; }
    public DateTime? ContagemEnviadaEm { get; set; }
    public string? EnviadoParaAprovacaoPor { get; set; }
    public DateTime? EnviadoParaAprovacaoEm { get; set; }
    public string? AprovadoPor { get; set; }
    public DateTime? AprovadoEm { get; set; }
    public string? CanceladoPor { get; set; }
    public DateTime? CanceladoEm { get; set; }
    public List<ItemInventario> Itens { get; set; } = new();
}

public class ItemInventario
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public int InventarioId { get; set; }
    public Inventario Inventario { get; set; } = null!;
    public int ProdutoId { get; set; }
    public Produto Produto { get; set; } = null!;
    public string NomeProduto { get; set; } = string.Empty; // como estava no dia (o produto pode mudar de nome depois)
    public string Unidade { get; set; } = UnidadesMedida.Unidade;
    public int ConteudoEmbalagem { get; set; } // ml/g da garrafa ou do saco, para a folha pedir fechadas + aberta
    public decimal SaldoSistema { get; set; } // saldo na data de corte, na unidade do produto
    public decimal CustoUnitario { get; set; } // custo por unidade (ou por ml/g) no dia, para o valor da diferença
    public decimal? Contagem { get; set; }
    public string? ContadoPor { get; set; }
    public DateTime? ContadoEm { get; set; }
    public string? Justificativa { get; set; }
    public decimal? AjusteAplicado { get; set; }

    public decimal? Diferenca => Contagem is { } c ? c - SaldoSistema : null;
    public const int MaxJustificativa = 200;
}
