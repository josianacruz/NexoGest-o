namespace NexoGestao.Api.Domain;

// Registro de cada nota de fornecedor já dada entrada pelo XML: a chave de 44 números
// impede importar a mesma nota duas vezes e dobrar o estoque.
public class NotaFornecedorImportada
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public string Chave { get; set; } = string.Empty;
    public string? Fornecedor { get; set; }
    public string? Numero { get; set; }
    public decimal ValorTotal { get; set; }
    public DateTime ImportadaEm { get; set; }
}
