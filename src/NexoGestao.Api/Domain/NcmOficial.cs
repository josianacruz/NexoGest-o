namespace NexoGestao.Api.Domain;

// Tabela oficial do NCM (Siscomex/Receita), a MESMA para todas as lojas: só leitura, sem EmpresaId e sem nenhum
// dado de loja. Só os códigos de 8 números (os que vão na nota). Descricao = caminho completo, do capítulo ao item
// ("Bebidas... › Cerveja de malte"), para a busca achar pelo nome e para mostrar ao contador.
public class NcmOficial
{
    public string Codigo { get; set; } = ""; // 8 números, sem pontos
    public string Descricao { get; set; } = "";
    public string DescricaoItem { get; set; } = ""; // só a última parte ("Cerveja de malte")
    public DateOnly? Inicio { get; set; }
    public DateOnly? Fim { get; set; } // 31/12/9999 = vigente
}

// Uma linha só: de quando é a tabela carregada e como foi a última tentativa de atualizar.
public class TabelaNcmVersao
{
    public int Id { get; set; }
    public string? Vigencia { get; set; } // ex.: "Vigente em 31/12/2026"
    public string? Ato { get; set; } // ex.: "Resolução Gecex nº 948/2026"
    public int Quantidade { get; set; }
    public DateTime? ImportadoEm { get; set; }
    public DateTime? UltimaTentativa { get; set; }
    public string? UltimoErro { get; set; }
}
