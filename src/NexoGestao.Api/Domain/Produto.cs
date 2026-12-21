namespace NexoGestao.Api.Domain;

public class Produto
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public string Nome { get; set; } = string.Empty;
    public string? Categoria { get; set; }
    public decimal Preco { get; set; }
    public decimal Custo { get; set; }
    public int Estoque { get; set; }
    public int EstoqueMinimo { get; set; }
    public bool Ativo { get; set; } = true;

    // Código de barras (EAN/GTIN ou código interno da loja). Único dentro da empresa; nulo quando não tem.
    public const int MaxCodigoBarras = 32;
    public string? CodigoBarras { get; set; }

    // Link público da Story (Interesses): token opaco, nunca o Id. Nulo até a
    // primeira geração; LinkStoryAtivo permite desativar sem perder o token.
    public string? LinkStoryToken { get; set; }
    public bool LinkStoryAtivo { get; set; } = true;
    public string? FotoUrl { get; set; }

    // Detalhes que dependem do nicho (adicionais e tamanhos, cores e grade, duração), em JSON validado pela API.
    public string? AtributosJson { get; set; }
}
