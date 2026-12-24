namespace NexoGestao.Api.Domain;

// Um item dentro de um combo: "2 Jesus" dentro do combo "Saquinho + 2 Jesus + Folha".
public class ItemCombo
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public int ComboId { get; set; }
    public Produto Combo { get; set; } = null!;
    public int ProdutoId { get; set; }
    public Produto Produto { get; set; } = null!;
    public int Quantidade { get; set; }
    // Dose em ml dentro do copão (ex.: 60 ml de whisky). 0 = item por unidade (Quantidade manda).
    public int Ml { get; set; }
}
