namespace NexoGestao.Api.Domain;

// Em que pé está o vídeo de um produto do TikTok Shop.
public enum StatusProdutoAfiliado
{
    Ideia,
    VideoFeito,
    Postado,
}

// Produto do TikTok Shop que a afiliada quer divulgar. Os dados vêm dela (o que ela vê na Central de Afiliados do
// TikTok): o sistema não lê a página do TikTok, só o número do produto que está no próprio link.
public class ProdutoAfiliado
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;

    public string Nome { get; set; } = string.Empty;

    // Link do produto como ela colou (link curto vt.tiktok.com ou o endereço do produto) e o número do produto,
    // quando deu para descobrir. O número serve para não cadastrar o mesmo produto duas vezes.
    public string Link { get; set; } = string.Empty;
    public string? ProdutoTikTokId { get; set; }

    public string? ImagemUrl { get; set; }
    public string Nicho { get; set; } = "Outros";
    public decimal? Preco { get; set; }
    public decimal? ComissaoPercentual { get; set; }
    public int? Vendas { get; set; }

    // O que o anúncio mostra de verdade, um ponto por linha (ex.: "cintura alta"). Só isso entra na fala do vídeo.
    public string? Caracteristicas { get; set; }

    // Roteiro do vídeo, nas palavras da afiliada. Os 5 primeiros alimentam as sugestões de gancho; os 3 últimos,
    // quando preenchidos, são a fala final (ela edita como quiser) e os prompts do Flow seguem o que estiver aqui.
    public string? OQueE { get; set; }        // "essa regata básica de suplex"
    public string? ParaQuem { get; set; }     // "quer um básico que combina com tudo"
    public string? Problema { get; set; }     // "blusa que marca e perde a forma"
    public string? Beneficio { get; set; }    // conveniência: "não amassa e vai com tudo"
    public string? Experiencia { get; set; }  // experiência: "o tecido é fresquinho no corpo"
    public string? Oferta { get; set; }       // "tem frete grátis" (nunca o preço)
    public string? RoteiroGancho { get; set; }
    public string? RoteiroDesenvolvimento { get; set; }
    public string? RoteiroCta { get; set; }

    public StatusProdutoAfiliado Status { get; set; } = StatusProdutoAfiliado.Ideia;
    public DateTime? PostadoEm { get; set; }

    public DateTime DataCadastro { get; set; } = DateTime.UtcNow;
    public DateTime DataUltimaAtualizacao { get; set; } = DateTime.UtcNow;
}

public static class GeradorLimites
{
    public const int Campo = 200;
    public const int Fala = 400;
}
