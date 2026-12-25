namespace NexoGestao.Api.Domain;

// Cada nota de fornecedor que já entrou pelo XML: a chave de 44 números impede dar entrada duas vezes e dobrar o estoque.
public class NotaFornecedorImportada
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public string Chave { get; set; } = string.Empty;
    public string? Fornecedor { get; set; }
    public string? Numero { get; set; }
    public decimal ValorTotal { get; set; }
    public string? UsuarioId { get; set; }
    public DateTime ImportadaEm { get; set; } = DateTime.UtcNow;
}
