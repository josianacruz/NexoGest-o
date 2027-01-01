using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Fiscal.Reforma;

namespace NexoGestao.Api.Fiscal;

// O que a venda manda para o provedor de nota. Montado a partir da venda já gravada,
// para o cupom sair com os mesmos itens e valores que a cliente pagou.
// Desconto e Acrescimo: a parte do combo rateada neste item (combo desmembrado); Combo: o nome do combo de onde veio.
// Cest e Tributos: reforma tributária (IBS/CBS) e substituição tributária; ficam vazios quando a loja não tem.
public record ItemDaNota(string Nome, string Ncm, string? CodigoBarras, int Quantidade, decimal PrecoUnitario,
    decimal Desconto = 0, decimal Acrescimo = 0, string? Combo = null, string? Cest = null, TributosDoItem? Tributos = null);
public record PedidoDeNota(
    int Modelo,
    bool Homologacao,
    string Cnpj,
    string InscricaoEstadual,
    string? RazaoSocial,
    string? RegimeTributario,
    int Serie,
    string? CscId,
    string? Csc,
    string? CertificadoBase64,
    string? CertificadoSenha,
    string? DocumentoCliente,
    decimal Total,
    decimal Desconto,
    string FormaPagamento,
    List<ItemDaNota> Itens,
    bool RegimeRegularIbsCbs = false); // Simples que paga IBS/CBS por fora do DAS (tpRegimeIBSCBS = 1)

public record ResultadoDaNota(
    StatusNotaFiscal Status,
    string? Mensagem,
    string? Numero = null,
    string? ChaveAcesso = null,
    string? Protocolo = null,
    string? UrlDanfe = null,
    string? UrlXml = null);

public interface IProvedorFiscal
{
    Task<ResultadoDaNota> EmitirAsync(string token, PedidoDeNota pedido, CancellationToken ct);
}

// Ligação com a Brasil NFe (NFC-e modelo 65 e NF-e modelo 55 na mesma API).
// Preparada e desligada: só é chamada quando a loja ligou a nota e completou a configuração.
// Antes de valer com cliente real, conferir em homologação o formato exato que a conta contratada
// espera (campos fiscais por item, como CFOP e tributos, entram nessa rodada com o contador da loja).
public class BrasilNFeProvedor : IProvedorFiscal
{
    private readonly HttpClient _http;
    private readonly string _endpoint;

    public BrasilNFeProvedor(HttpClient http, IConfiguration config)
    {
        _http = http;
        _endpoint = config["Fiscal:BrasilNFe:Endpoint"] ?? "https://api.brasilnfe.com.br/services/Fiscal/EnviarNotaFiscal";
    }

    public async Task<ResultadoDaNota> EmitirAsync(string token, PedidoDeNota pedido, CancellationToken ct)
    {
        var corpo = new
        {
            ModeloDocumento = pedido.Modelo,
            Ambiente = pedido.Homologacao ? "Homologacao" : "Producao",
            Emitente = new
            {
                Cnpj = pedido.Cnpj,
                InscricaoEstadual = pedido.InscricaoEstadual,
                RazaoSocial = pedido.RazaoSocial,
                RegimeTributario = pedido.RegimeTributario,
                RegimeRegularIbsCbs = pedido.RegimeRegularIbsCbs,
                Serie = pedido.Serie,
                CscId = pedido.CscId,
                Csc = pedido.Csc,
                CertificadoBase64 = pedido.CertificadoBase64,
                CertificadoSenha = pedido.CertificadoSenha,
            },
            Destinatario = new { Documento = pedido.DocumentoCliente },
            Total = pedido.Total,
            Desconto = pedido.Desconto,
            FormaPagamento = pedido.FormaPagamento,
            Itens = pedido.Itens.Select(i => new
            {
                i.Nome,
                i.Ncm,
                CodigoBarras = i.CodigoBarras,
                i.Quantidade,
                i.PrecoUnitario,
                Desconto = i.Desconto,
                OutrasDespesas = i.Acrescimo,
                i.Cest,
                // Reforma tributária: grupo IBSCBS do item (NT 2025.002; Simples pela NT 2026.005). Nomes seguem as tags
                // da nota; conferir em homologação o formato exato que a conta contratada espera.
                IbsCbs = i.Tributos is not { } t ? null : new
                {
                    t.Cst,
                    t.CClassTrib,
                    CAtivSN = t.CAtivSN,
                    gIBSCBS = t.Regular is not { } r ? null : new
                    {
                        vBC = r.Base,
                        pIBSUF = r.PIbsUf,
                        vIBSUF = r.VIbsUf,
                        pIBSMun = r.PIbsMun,
                        vIBSMun = r.VIbsMun,
                        vIBS = r.VIbs,
                        pCBS = r.PCbs,
                        vCBS = r.VCbs,
                    },
                    gTribSN = t.Simples is not { } sn ? null : new
                    {
                        pIBSSN = sn.PIbsSn,
                        vIBSSN = sn.VIbsSn,
                        pCBSSN = sn.PCbsSn,
                        vCBSSN = sn.VCbsSn,
                    },
                },
            }),
            // Totais do IBS/CBS (grupo IBSCBSTot), somados dos itens.
            IbsCbsTotal = new
            {
                vBCIBSCBS = pedido.Itens.Sum(i => i.Tributos?.Regular?.Base ?? 0),
                vIBS = pedido.Itens.Sum(i => i.Tributos?.Regular?.VIbs ?? 0),
                vCBS = pedido.Itens.Sum(i => i.Tributos?.Regular?.VCbs ?? 0),
                vIBSSN = pedido.Itens.Sum(i => i.Tributos?.Simples?.VIbsSn ?? 0),
                vCBSSN = pedido.Itens.Sum(i => i.Tributos?.Simples?.VCbsSn ?? 0),
            },
        };

        using var requisicao = new HttpRequestMessage(HttpMethod.Post, _endpoint)
        {
            Content = new StringContent(JsonSerializer.Serialize(corpo), Encoding.UTF8, "application/json"),
        };
        requisicao.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        HttpResponseMessage resposta;
        try
        {
            resposta = await _http.SendAsync(requisicao, ct);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
        {
            return new ResultadoDaNota(StatusNotaFiscal.Pendente, "Não consegui falar com o provedor da nota. Tente emitir de novo em alguns minutos.");
        }

        var texto = await resposta.Content.ReadAsStringAsync(ct);
        JsonElement raiz = default;
        var leu = false;
        try
        {
            raiz = JsonDocument.Parse(texto).RootElement;
            leu = true;
        }
        catch (JsonException)
        {
            // Resposta fora do formato esperado: vira pendente com aviso, nunca "autorizada" no escuro.
        }

        string? Campo(params string[] nomes)
        {
            if (!leu || raiz.ValueKind != JsonValueKind.Object)
                return null;
            foreach (var nome in nomes)
                if (raiz.TryGetProperty(nome, out var v) && v.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(v.GetString()))
                    return v.GetString();
            return null;
        }

        var chave = Campo("ChaveAcesso", "chaveAcesso", "Chave", "chave");
        var mensagem = Campo("Mensagem", "mensagem", "Erro", "erro", "Motivo", "motivo");
        if (resposta.IsSuccessStatusCode && chave is not null)
        {
            return new ResultadoDaNota(
                StatusNotaFiscal.Autorizada,
                mensagem ?? "Cupom autorizado.",
                Campo("Numero", "numero"),
                chave,
                Campo("Protocolo", "protocolo"),
                Campo("UrlDanfe", "urlDanfe", "Danfe", "danfe"),
                Campo("UrlXml", "urlXml", "Xml", "xml"));
        }

        return new ResultadoDaNota(
            resposta.IsSuccessStatusCode ? StatusNotaFiscal.Pendente : StatusNotaFiscal.Rejeitada,
            mensagem ?? "O provedor não autorizou o cupom. Confira a configuração fiscal e tente de novo.");
    }
}
