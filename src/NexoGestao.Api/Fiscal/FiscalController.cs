using System.Security.Cryptography.X509Certificates;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Fiscal;

public record FiscalRequest(
    bool Habilitado,
    string? Ambiente,
    string? Cnpj,
    string? InscricaoEstadual,
    string? RazaoSocial,
    string? RegimeTributario,
    int? Serie,
    string? CscId,
    // Segredos: só chegam quando a dona digita/envia de novo; vazio mantém o que já está guardado.
    string? Csc,
    string? TokenProvedor,
    string? CertificadoBase64,
    string? CertificadoSenha,
    string? CertificadoNome,
    bool RemoverSegredos = false);

public record EmitirNotaRequest(int? Modelo = null, string? DocumentoCliente = null);

// Nota fiscal da loja (NFC-e/NF-e via provedor), preparada e desligada por padrão.
// Configurar é só da dona; emitir depois da venda é da equipe do balcão.
[ApiController]
[Route("api/empresas/{empresaId:int}/fiscal")]
[Authorize]
public class FiscalController : TenantControllerBase
{
    private static readonly string[] Regimes = { "SimplesNacional", "Mei", "LucroPresumido", "LucroReal" };
    private readonly SegredoFiscal _cofre;
    private readonly IProvedorFiscal _provedor;

    private readonly Reforma.ConferenciaFiscal? _conferencia;

    public FiscalController(AppDbContext context, SegredoFiscal cofre, IProvedorFiscal provedor, Reforma.ConferenciaFiscal? conferencia = null) : base(context)
    {
        _conferencia = conferencia;
        _cofre = cofre;
        _provedor = provedor;
    }

    [HttpGet]
    public async Task<IActionResult> Obter(int empresaId)
    {
        var autorizada = await ObterEmpresaDonoAsync(empresaId);
        if (autorizada is null)
            return Forbid();
        var cfg = await Context.ConfiguracoesFiscais.AsNoTracking().FirstOrDefaultAsync(c => c.EmpresaId == autorizada.Value);
        return Ok(Resposta(cfg));
    }

    [HttpPut]
    public async Task<IActionResult> Salvar(int empresaId, FiscalRequest request)
    {
        var autorizada = await ObterEmpresaDonoAsync(empresaId);
        if (autorizada is null)
            return Forbid();

        var cnpj = SoDigitos(request.Cnpj);
        if (cnpj.Length > 0 && !CnpjValido(cnpj))
            return BadRequest(new { mensagem = "Esse CNPJ não parece certo. Confira os números." });
        var ie = SoDigitos(request.InscricaoEstadual);
        if (ie.Length is > 0 and (< 2 or > 14))
            return BadRequest(new { mensagem = "Confira a inscrição estadual da loja." });
        if (!string.IsNullOrWhiteSpace(request.RegimeTributario) && !Regimes.Contains(request.RegimeTributario))
            return BadRequest(new { mensagem = "Escolha o regime da loja (Simples, MEI, Lucro Presumido ou Lucro Real)." });
        if (request.Serie is < 1 or > 999)
            return BadRequest(new { mensagem = "A série da nota vai de 1 a 999." });
        if (!string.IsNullOrWhiteSpace(request.Ambiente) && !Enum.TryParse<AmbienteFiscal>(request.Ambiente, out _))
            return BadRequest(new { mensagem = "Ambiente inválido." });

        var querGuardarSegredo = !string.IsNullOrWhiteSpace(request.Csc)
            || !string.IsNullOrWhiteSpace(request.TokenProvedor)
            || !string.IsNullOrWhiteSpace(request.CertificadoBase64);
        if (querGuardarSegredo && !_cofre.Pronto)
            return BadRequest(new { mensagem = "O cofre de segredos ainda não foi configurado no servidor (Fiscal__ChaveCriptografia). Sem ele, o sistema não guarda CSC, certificado nem token." });

        var cfg = await Context.ConfiguracoesFiscais.FirstOrDefaultAsync(c => c.EmpresaId == autorizada.Value);
        var nova = cfg is null;
        if (cfg is null)
        {
            cfg = new ConfiguracaoFiscal { EmpresaId = autorizada.Value };
            Context.ConfiguracoesFiscais.Add(cfg);
        }

        cfg.Ambiente = Enum.TryParse<AmbienteFiscal>(request.Ambiente, out var ambiente) ? ambiente : cfg.Ambiente;
        cfg.Cnpj = cnpj.Length == 0 ? null : cnpj;
        cfg.InscricaoEstadual = ie.Length == 0 ? null : ie;
        cfg.RazaoSocial = Limpar(request.RazaoSocial, 120);
        cfg.RegimeTributario = string.IsNullOrWhiteSpace(request.RegimeTributario) ? null : request.RegimeTributario;
        cfg.Serie = request.Serie ?? cfg.Serie;
        cfg.CscId = Limpar(request.CscId, 20);

        if (request.RemoverSegredos)
        {
            cfg.CscCriptografado = null;
            cfg.CertificadoCriptografado = null;
            cfg.CertificadoNome = null;
            cfg.CertificadoValidoAte = null;
            cfg.TokenProvedorCriptografado = null;
        }
        if (!string.IsNullOrWhiteSpace(request.Csc))
            cfg.CscCriptografado = _cofre.Proteger(request.Csc.Trim());
        if (!string.IsNullOrWhiteSpace(request.TokenProvedor))
            cfg.TokenProvedorCriptografado = _cofre.Proteger(request.TokenProvedor.Trim());
        if (!string.IsNullOrWhiteSpace(request.CertificadoBase64))
        {
            if (string.IsNullOrEmpty(request.CertificadoSenha))
                return BadRequest(new { mensagem = "Informe a senha do certificado A1." });
            byte[] arquivo;
            try
            {
                arquivo = Convert.FromBase64String(request.CertificadoBase64);
            }
            catch (FormatException)
            {
                return BadRequest(new { mensagem = "Esse arquivo de certificado não foi reconhecido. Envie o arquivo .pfx do certificado A1." });
            }
            if (arquivo.Length == 0 || arquivo.Length > 200_000)
                return BadRequest(new { mensagem = "Esse arquivo de certificado não foi reconhecido. Envie o arquivo .pfx do certificado A1." });
            try
            {
                using var certificado = X509CertificateLoader.LoadPkcs12(arquivo, request.CertificadoSenha);
                cfg.CertificadoValidoAte = certificado.NotAfter.ToUniversalTime();
            }
            catch (Exception e) when (e is System.Security.Cryptography.CryptographicException or ArgumentException)
            {
                return BadRequest(new { mensagem = "Não consegui abrir o certificado. Confira o arquivo .pfx e a senha." });
            }
            cfg.CertificadoCriptografado = _cofre.Proteger(JsonSerializer.Serialize(new
            {
                arquivoBase64 = request.CertificadoBase64,
                senha = request.CertificadoSenha,
            }));
            cfg.CertificadoNome = Limpar(request.CertificadoNome, 80) ?? "certificado.pfx";
        }

        // Ligar só com tudo pronto: senão a loja acha que emite e o cupom falha no balcão.
        cfg.Habilitado = request.Habilitado;
        var faltando = Faltando(cfg);
        if (cfg.Habilitado && faltando.Count > 0)
        {
            if (nova)
                Context.ConfiguracoesFiscais.Remove(cfg);
            return BadRequest(new { mensagem = "Para ligar a nota, ainda falta: " + string.Join(", ", faltando) + ".", faltando });
        }

        cfg.AtualizadoEm = DateTime.UtcNow;
        await Context.SaveChangesAsync();
        return Ok(Resposta(cfg));
    }

    [HttpGet("/api/empresas/{empresaId:int}/vendas/{vendaId:int}/nota")]
    public async Task<IActionResult> StatusDaNota(int empresaId, int vendaId)
    {
        var autorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Vendas);
        if (autorizada is null)
            return Forbid();
        var nota = await Context.NotasFiscaisVenda.AsNoTracking().FirstOrDefaultAsync(n => n.VendaId == vendaId);
        return Ok(RespostaNota(nota, vendaId));
    }

    [HttpPost("/api/empresas/{empresaId:int}/vendas/{vendaId:int}/nota")]
    public async Task<IActionResult> Emitir(int empresaId, int vendaId, EmitirNotaRequest request, CancellationToken ct)
    {
        var autorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Vendas);
        if (autorizada is null)
            return Forbid();

        var modelo = request.Modelo ?? 65;
        if (modelo is not (65 or 55))
            return BadRequest(new { mensagem = "Modelo inválido: 65 é o cupom (NFC-e) e 55 é a NF-e." });

        var venda = await Context.Vendas.Include(v => v.Itens).Include(v => v.Cliente)
            .FirstOrDefaultAsync(v => v.Id == vendaId);
        if (venda is null)
            return NotFound(new { mensagem = "Venda não encontrada." });
        if (venda.Cancelada)
            return BadRequest(new { mensagem = "Venda cancelada não emite cupom." });

        var nota = await Context.NotasFiscaisVenda.FirstOrDefaultAsync(n => n.VendaId == vendaId);
        if (nota?.Status == StatusNotaFiscal.Autorizada)
            return Ok(RespostaNota(nota, vendaId)); // tocar de novo não emite outro cupom
        if (nota is null)
        {
            nota = new NotaFiscalVenda { EmpresaId = autorizada.Value, VendaId = vendaId };
            Context.NotasFiscaisVenda.Add(nota);
        }
        nota.Modelo = modelo;
        nota.Tentativas++;
        nota.AtualizadoEm = DateTime.UtcNow;

        // Combo fechado sai desmembrado nos componentes (ver Fiscal/ItensDaNota.cs): carrega os itens dos combos vendidos.
        var vendidosIds = venda.Itens.Select(i => i.ProdutoId).Distinct().ToList();
        var itensCombo = (await Context.ItensCombo.AsNoTracking().Where(c => vendidosIds.Contains(c.ComboId)).ToListAsync())
            .GroupBy(c => c.ComboId).ToDictionary(g => g.Key, g => g.ToList());
        var produtoIds = vendidosIds.Concat(itensCombo.Values.SelectMany(l => l.Select(c => c.ProdutoId))).Distinct().ToList();
        var produtos = await Context.Produtos.AsNoTracking().Where(p => produtoIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id);
        var semNcm = venda.Itens.Where(i => !produtos.ContainsKey(i.ProdutoId)).Select(_ => "produto")
            .Concat(ItensDaNota.ProdutosDoCupom(venda.Itens, produtos, itensCombo).Where(p => SoDigitos(p.Ncm).Length != 8).Select(p => p.Nome))
            .Distinct()
            .ToList();
        if (semNcm.Count > 0)
        {
            nota.Status = StatusNotaFiscal.Pendente;
            nota.Mensagem = "Falta o NCM (código fiscal de 8 números) em: " + string.Join(", ", semNcm) + ". Cadastre no produto e tente de novo.";
            await Context.SaveChangesAsync();
            return StatusCode(422, RespostaNota(nota, vendaId));
        }

        var cfg = await Context.ConfiguracoesFiscais.AsNoTracking().FirstOrDefaultAsync(c => c.EmpresaId == autorizada.Value);
        var faltando = cfg is null ? new List<string> { "configurar a nota em Configurações" } : Faltando(cfg);
        if (cfg is null || !cfg.Habilitado || faltando.Count > 0)
        {
            nota.Status = StatusNotaFiscal.NaoEmitida;
            nota.Mensagem = cfg is { Habilitado: true }
                ? "A nota está ligada, mas ainda falta: " + string.Join(", ", faltando) + "."
                : "A nota fiscal está desligada nesta loja. Ligue em Configurações quando contratar o provedor.";
            await Context.SaveChangesAsync();
            return StatusCode(409, RespostaNota(nota, vendaId));
        }

        // Antes de mandar: confere o cadastro fiscal de cada item (NCM na tabela oficial e vigente, CEST, códigos da
        // reforma quando já valem para o regime da loja). Só segura a nota por erro que a Sefaz recusaria.
        if (_conferencia is not null)
        {
            var hoje = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-3));
            var problemas = new List<string>();
            foreach (var prod in ItensDaNota.ProdutosDoCupom(venda.Itens, produtos, itensCombo).DistinctBy(x => x.Id))
            {
                var c = await _conferencia.ConferirAsync(prod, cfg, hoje, ct);
                problemas.AddRange(c.Avisos.Where(a => a.Nivel == Reforma.NivelAviso.Erro).Select(a => $"{prod.Nome}: {a.Texto}"));
            }
            if (problemas.Count > 0)
            {
                nota.Status = StatusNotaFiscal.Pendente;
                nota.Mensagem = "Arrume antes de emitir: " + string.Join(" ", problemas.Take(5)) + (problemas.Count > 5 ? $" (e mais {problemas.Count - 5})" : "");
                if (nota.Mensagem.Length > 500) nota.Mensagem = nota.Mensagem[..497] + "...";
                await Context.SaveChangesAsync();
                return StatusCode(422, RespostaNota(nota, vendaId));
            }
        }

        var token = _cofre.Revelar(cfg.TokenProvedorCriptografado);
        var csc = _cofre.Revelar(cfg.CscCriptografado);
        string? certificadoBase64 = null;
        string? certificadoSenha = null;
        var certificadoGuardado = _cofre.Revelar(cfg.CertificadoCriptografado);
        if (certificadoGuardado is not null)
        {
            try
            {
                using var doc = JsonDocument.Parse(certificadoGuardado);
                certificadoBase64 = doc.RootElement.GetProperty("arquivoBase64").GetString();
                certificadoSenha = doc.RootElement.GetProperty("senha").GetString();
            }
            catch (Exception e) when (e is JsonException or KeyNotFoundException)
            {
                // Certificado guardado ilegível cai no aviso abaixo, sem derrubar a venda.
            }
        }
        if (token is null || csc is null || certificadoBase64 is null)
        {
            nota.Status = StatusNotaFiscal.Pendente;
            nota.Mensagem = "Não consegui abrir os segredos fiscais guardados. Confira a configuração da nota.";
            await Context.SaveChangesAsync();
            return StatusCode(409, RespostaNota(nota, vendaId));
        }

        var pedido = new PedidoDeNota(
            modelo,
            cfg.Ambiente == AmbienteFiscal.Homologacao,
            cfg.Cnpj!,
            cfg.InscricaoEstadual!,
            cfg.RazaoSocial,
            cfg.RegimeTributario,
            cfg.Serie,
            cfg.CscId,
            csc,
            certificadoBase64,
            certificadoSenha,
            SoDigitos(request.DocumentoCliente) is { Length: > 0 } docCliente ? docCliente : venda.Cliente?.Documento,
            venda.Total,
            venda.Desconto,
            venda.FormaPagamento,
            ItensDaNota.Montar(venda.Itens, produtos, itensCombo, cfg),
            cfg.RegimeRegularIbsCbs);

        var resultado = await _provedor.EmitirAsync(token, pedido, ct);
        nota.Status = resultado.Status;
        nota.Mensagem = resultado.Mensagem;
        nota.Numero = resultado.Numero ?? nota.Numero;
        nota.Serie = cfg.Serie;
        nota.ChaveAcesso = resultado.ChaveAcesso ?? nota.ChaveAcesso;
        nota.Protocolo = resultado.Protocolo ?? nota.Protocolo;
        nota.UrlDanfe = resultado.UrlDanfe ?? nota.UrlDanfe;
        nota.UrlXml = resultado.UrlXml ?? nota.UrlXml;
        nota.AtualizadoEm = DateTime.UtcNow;
        await Context.SaveChangesAsync();
        return Ok(RespostaNota(nota, vendaId));
    }

    private List<string> Faltando(ConfiguracaoFiscal cfg)
    {
        var faltando = new List<string>();
        if (!_cofre.Pronto) faltando.Add("configurar o cofre no servidor");
        if (!CnpjValido(cfg.Cnpj ?? "")) faltando.Add("CNPJ da loja");
        if (string.IsNullOrWhiteSpace(cfg.InscricaoEstadual)) faltando.Add("inscrição estadual");
        if (string.IsNullOrWhiteSpace(cfg.RegimeTributario)) faltando.Add("regime da loja");
        if (string.IsNullOrWhiteSpace(cfg.CscId) || cfg.CscCriptografado is null) faltando.Add("CSC da Sefaz");
        if (cfg.CertificadoCriptografado is null) faltando.Add("certificado A1");
        else if (cfg.CertificadoValidoAte is { } validade && validade < DateTime.UtcNow) faltando.Add("certificado A1 vencido, renovar");
        if (cfg.TokenProvedorCriptografado is null) faltando.Add("token do provedor de nota");
        return faltando;
    }

    private object Resposta(ConfiguracaoFiscal? cfg) => new
    {
        habilitado = cfg?.Habilitado ?? false,
        provedor = cfg?.Provedor ?? "BrasilNFe",
        ambiente = (cfg?.Ambiente ?? AmbienteFiscal.Homologacao).ToString(),
        cnpj = cfg?.Cnpj,
        inscricaoEstadual = cfg?.InscricaoEstadual,
        razaoSocial = cfg?.RazaoSocial,
        regimeTributario = cfg?.RegimeTributario,
        serie = cfg?.Serie ?? 1,
        cscId = cfg?.CscId,
        temCsc = cfg?.CscCriptografado is not null,
        temCertificado = cfg?.CertificadoCriptografado is not null,
        certificadoNome = cfg?.CertificadoNome,
        certificadoValidoAte = cfg?.CertificadoValidoAte,
        temTokenProvedor = cfg?.TokenProvedorCriptografado is not null,
        cofrePronto = _cofre.Pronto,
        faltando = cfg is null
            ? new List<string> { "CNPJ da loja", "inscrição estadual", "regime da loja", "CSC da Sefaz", "certificado A1", "token do provedor de nota" }
            : Faltando(cfg),
    };

    private static object RespostaNota(NotaFiscalVenda? n, int vendaId) => new
    {
        vendaId,
        modelo = n?.Modelo ?? 65,
        status = (n?.Status ?? StatusNotaFiscal.NaoEmitida).ToString(),
        numero = n?.Numero,
        serie = n?.Serie,
        chaveAcesso = n?.ChaveAcesso,
        protocolo = n?.Protocolo,
        urlDanfe = n?.UrlDanfe,
        urlXml = n?.UrlXml,
        mensagem = n?.Mensagem,
        tentativas = n?.Tentativas ?? 0,
        atualizadoEm = n?.AtualizadoEm,
    };

    private static string SoDigitos(string? texto) => new((texto ?? "").Where(char.IsDigit).ToArray());
    private static string? Limpar(string? texto, int max)
    {
        var limpo = (texto ?? "").Trim();
        if (limpo.Length == 0) return null;
        return limpo.Length > max ? limpo[..max] : limpo;
    }

    // Dígitos verificadores do CNPJ, para não guardar número trocado.
    public static bool CnpjValido(string cnpj)
    {
        if (cnpj.Length != 14 || cnpj.All(c => c == cnpj[0]))
            return false;
        int Digito(int tamanho)
        {
            var soma = 0;
            var peso = tamanho - 7;
            for (var i = 0; i < tamanho; i++)
            {
                soma += (cnpj[i] - '0') * peso--;
                if (peso < 2) peso = 9;
            }
            var resto = soma % 11;
            return resto < 2 ? 0 : 11 - resto;
        }
        return Digito(12) == cnpj[12] - '0' && Digito(13) == cnpj[13] - '0';
    }
}
