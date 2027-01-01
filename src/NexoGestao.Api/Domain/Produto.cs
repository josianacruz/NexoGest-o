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
    // Excluído pela dona: some das listas e do link, mas as vendas antigas continuam com ele no histórico.
    public bool Excluido { get; set; }

    // Código de barras (EAN/GTIN ou código interno da loja). Único dentro da empresa; nulo quando não tem.
    public const int MaxCodigoBarras = 32;
    public string? CodigoBarras { get; set; }

    // NCM: código fiscal de 8 números, exigido no cupom/nota. Opcional até a loja ligar a nota.
    public string? Ncm { get; set; }

    // Reforma tributária (IBS/CBS, 2027): CST-IBS/CBS (3 números) e cClassTrib (6 números). Opcionais; o contador indica.
    public string? CstIbsCbs { get; set; }
    public string? CClassTrib { get; set; }
    // CEST (7 números): a nota pede quando o produto tem substituição tributária do ICMS. Opcional; o contador indica.
    public string? Cest { get; set; }

    // Link público da Story (Interesses): token opaco, nunca o Id. Nulo até a
    // primeira geração; LinkStoryAtivo permite desativar sem perder o token.
    public string? LinkStoryToken { get; set; }
    public bool LinkStoryAtivo { get; set; } = true;
    public string? FotoUrl { get; set; }
    // Frase curta que aparece embaixo do nome no Story e na página do link (ex.: "Uma mensagem especial para quem você ama").
    public string? Frase { get; set; }

    // Combo (promoção com preço fechado): vende pelo próprio Preco, mas quem perde estoque são os itens de dentro.
    // O Estoque do combo em si não é usado (fica 0); o disponível vem dos itens (ver Produtos/Combos.cs).
    public bool EhCombo { get; set; }
    public List<ItemCombo> ItensCombo { get; set; } = new();
    // Mostrar o que vem dentro do combo na venda e na arte do Story ("Saquinho + Jesus + Folha"). A dona escolhe.
    public bool MostrarItensCombo { get; set; } = true;

    // Preço por quantidade ("2 por R$ 25"), em JSON validado pela API (Produtos/PrecoPorQuantidade.cs). Nulo = sem faixa.
    public string? FaixasPrecoJson { get; set; }

    // Detalhes que dependem do nicho (adicionais e tamanhos, cores e grade, duração), em JSON validado pela API.
    public string? AtributosJson { get; set; }

    // Copão/dose (depósito): garrafa com conteúdo em ml (ex.: whisky 1000). 0 = produto comum.
    // Estoque = garrafas fechadas; EstoqueMl = ml que sobrou na garrafa aberta. Custo por ml = Custo/ConteudoMl.
    public int ConteudoMl { get; set; }
    public decimal EstoqueMl { get; set; }

    // Unidade de controle: "un" (unidade), "ml" (garrafa) ou "g" (saco de gelo a granel, por ex.).
    // Em ml e g, ConteudoMl é o conteúdo da embalagem nessa unidade (saco de 5 kg = 5000) e EstoqueMl o que sobrou na aberta.
    public string UnidadeMedida { get; set; } = UnidadesMedida.Unidade;

    // Avisos de estoque no sininho (Produtos/AvisosDeEstoque.cs), para não repetir o mesmo aviso a cada venda:
    // o último nível avisado (0 normal, 1 no mínimo, 2 zerado, 3 negativo), que volta a 0 quando a loja repõe,
    // e quando avisou que o produto está parado (volta a nulo quando ele vende de novo).
    public int AvisoEstoqueNivel { get; set; }
    public DateTime? AvisoParadoEm { get; set; }
}
