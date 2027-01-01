namespace NexoGestao.Api.Domain;

// Nota fiscal preparada, mas desligada por padrão: nenhuma loja emite (nem gasta com provedor)
// enquanto a dona não ligar aqui e completar CNPJ, inscrição estadual, CSC, certificado A1 e token do provedor.
public enum AmbienteFiscal
{
    Homologacao,
    Producao,
}

public enum StatusNotaFiscal
{
    NaoEmitida,
    Pendente,
    Autorizada,
    Rejeitada,
    Cancelada,
}

// Configuração fiscal de uma loja. Segredos (CSC, certificado A1 com senha e token do provedor)
// ficam somente criptografados (ver Fiscal/SegredoFiscal) e nunca voltam para a tela.
public class ConfiguracaoFiscal
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;

    // Desligado por padrão. Ligar exige a configuração completa (a API confere).
    public bool Habilitado { get; set; }
    public string Provedor { get; set; } = "BrasilNFe";
    public AmbienteFiscal Ambiente { get; set; } = AmbienteFiscal.Homologacao;

    public string? Cnpj { get; set; } // só dígitos
    public string? InscricaoEstadual { get; set; } // só dígitos
    public string? RazaoSocial { get; set; }
    // SimplesNacional, Mei, LucroPresumido ou LucroReal (texto fechado validado na API).
    public string? RegimeTributario { get; set; }
    public int Serie { get; set; } = 1;

    // Reforma tributária (IBS/CBS). Padrão da loja: vale para os produtos sem código próprio. O contador indica.
    public string? CstIbsCbsPadrao { get; set; } // 3 números
    public string? CClassTribPadrao { get; set; } // 6 números
    // Simples Nacional (NT 2026.005): código de atividade (cAtivSN: 01, 02, 03, 04 ou 90), se a loja escolheu pagar
    // o IBS/CBS por fora do DAS (regime regular) e as alíquotas efetivas do IBS e da CBS dentro do DAS, em %.
    public string? CAtivSN { get; set; }
    public bool RegimeRegularIbsCbs { get; set; }
    public decimal? AliquotaIbsSimples { get; set; }
    public decimal? AliquotaCbsSimples { get; set; }

    // CSC da Sefaz: o identificador pode aparecer na tela; o código em si é segredo.
    public string? CscId { get; set; }
    public string? CscCriptografado { get; set; }

    // Certificado A1 (.pfx) + senha, juntos e criptografados. Nome e validade são só para a dona reconhecer.
    public string? CertificadoCriptografado { get; set; }
    public string? CertificadoNome { get; set; }
    public DateTime? CertificadoValidoAte { get; set; }

    // Token da conta no provedor de nota (ex.: Brasil NFe), criptografado.
    public string? TokenProvedorCriptografado { get; set; }

    public DateTime AtualizadoEm { get; set; } = DateTime.UtcNow;
}

// O cupom/nota de uma venda: uma linha por venda, com o status que a tela mostra depois de vender.
public class NotaFiscalVenda
{
    public int Id { get; set; }
    public int EmpresaId { get; set; }
    public Empresa Empresa { get; set; } = null!;
    public int VendaId { get; set; }
    public Venda Venda { get; set; } = null!;

    public int Modelo { get; set; } = 65; // 65 = NFC-e (cupom do consumidor), 55 = NF-e
    public StatusNotaFiscal Status { get; set; } = StatusNotaFiscal.NaoEmitida;
    public string? Numero { get; set; }
    public int? Serie { get; set; }
    public string? ChaveAcesso { get; set; }
    public string? Protocolo { get; set; }
    public string? UrlDanfe { get; set; }
    public string? UrlXml { get; set; }
    // Motivo em português simples quando falta algo ou o provedor/Sefaz recusa.
    public string? Mensagem { get; set; }
    public int Tentativas { get; set; }
    public DateTime CriadoEm { get; set; } = DateTime.UtcNow;
    public DateTime AtualizadoEm { get; set; } = DateTime.UtcNow;
}
