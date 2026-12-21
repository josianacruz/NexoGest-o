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
}
