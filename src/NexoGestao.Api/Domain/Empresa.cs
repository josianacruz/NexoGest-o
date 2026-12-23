namespace NexoGestao.Api.Domain;

public class Empresa
{
    public int Id { get; set; }
    public string Nome { get; set; } = string.Empty;
    public string? Segmento { get; set; }
    public bool ComandasHabilitadas { get; set; } = true;
    public TipoNegocio? TipoNegocio { get; set; }
    public string? WhatsApp { get; set; } // só dígitos, com 55 na frente; aparece na página pública de agendamento
    public NichoLoja? Nicho { get; set; } // nulo = usa o padrão do TipoNegocio (ver Nichos.Efetivo)
    // Igual ao balcão de verdade: sem caixa aberto, não registra venda. A dona pode desligar na tela do Caixa.
    public bool ExigirCaixaAberto { get; set; } = true;
    public DateTime DataCriacao { get; set; } = DateTime.UtcNow;
    // Teste grátis (ver TesteGratis): até quando a loja usa de graça. Nulo = liberada (conta paga ou loja antiga).
    public DateTime? TesteAte { get; set; }
    // Bloqueio feito pela administradora (vale mesmo com teste em dia ou liberada).
    public bool Bloqueada { get; set; }
    // Quando foi mandado o aviso de "falta 1 dia" (para não mandar duas vezes).
    public DateTime? AvisoFimTesteEm { get; set; }
    // Loja de demonstração (para mostrar o sistema a quem ainda não é cliente): o ramo e o tipo de produto ficam fixos,
    // e Configurações não mostra essas escolhas. Só a administradora muda, pela Administração.
    public bool Demonstracao { get; set; }

    public ICollection<MembroEmpresa> Membros { get; set; } = new List<MembroEmpresa>();
    public ICollection<ModuloEmpresa> Modulos { get; set; } = new List<ModuloEmpresa>();
}
