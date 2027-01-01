namespace NexoGestao.Api.Domain;

// Pedido pelo site da lanchonete, restaurante ou bar. Uma linha por empresa; começa desligado.
// O Pix do pedido usa a chave Pix da loja (ConfiguracaoPix), a mesma do caixa, das comandas e das cobranças.
public class ConfiguracaoPedidoOnline
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public bool Ativo { get; set; }
    public bool AceitaNoLocal { get; set; } = true;
    public bool AceitaRetirar { get; set; } = true;
    public bool AceitaEntrega { get; set; }
    public string? Aviso { get; set; }
    // Primeiro pedido de cada mesa pelo QR Code espera a equipe tocar em "Aceitar" (evita pedido de quem não está lá).
    public bool ConfirmarPrimeiroPedidoDaMesa { get; set; } = true;
    // Link do cardápio com o nome da loja (site/deposito-mg). Gerado do nome quando liga; a dona pode trocar. Único.
    public string? LinkDaLoja { get; set; }
    // Entrega: pedido mínimo (só a soma dos itens), taxa por bairro (JSON [{bairro, taxa}]) e a taxa para os bairros
    // fora da lista (sem valor com lista = não entrega fora; sem lista = taxa única para todos, ou sem taxa).
    public decimal? PedidoMinimo { get; set; }
    public string? TaxasPorBairroJson { get; set; }
    public decimal? TaxaOutrosBairros { get; set; }
    // Horário de funcionamento (JSON [{dia, abre, fecha}], 0 = domingo). Sem valor: recebe a qualquer hora.
    public string? HorariosJson { get; set; }
    // Bebida alcoólica: o cliente confirma que tem 18 anos ou mais antes de mandar o pedido.
    public bool ConfirmarIdade { get; set; }
    // Quanto tempo a entrega costuma levar ("30 a 45 min"): o cliente vê a previsão na página do pedido. Sem valor: não mostra.
    public int? TempoEntregaMin { get; set; }
    public int? TempoEntregaMax { get; set; }
    // Fidelidade: a cada FidelidadePedidos pedidos pelo site (pelo mesmo celular), o próximo ganha FidelidadeDesconto reais.
    public bool FidelidadeAtiva { get; set; }
    public int FidelidadePedidos { get; set; } = 10;
    public decimal FidelidadeDesconto { get; set; }
    public string? CorCardapio { get; set; } // cor do cardápio escolhida pela dona, "#RRGGBB"; sem cor, o cardápio sugere pela foto do produto // ex.: "Entrega só no bairro Centro" ou "Taxa de entrega R$ 5 combinada no WhatsApp"
}
