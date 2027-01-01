using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Fiscal.Reforma;

public record PadraoReformaRequest(string? CstIbsCbsPadrao, string? CClassTribPadrao, string? CAtivSN, bool? RegimeRegularIbsCbs,
    decimal? AliquotaIbsSimples, decimal? AliquotaCbsSimples);

// Aplica o mesmo CST/cClassTrib (e, se vier, CEST) em vários produtos de uma vez: os escolhidos, todos os que estão
// sem código, ou todos de um NCM. Só mexe nos produtos da própria loja.
public record LoteReformaRequest(string Cst, string CClassTrib, List<int>? ProdutoIds = null, bool SemCodigo = false, string? Ncm = null);

// Planilha que o contador devolveu preenchida (o mesmo arquivo que baixou, em CSV).
public record PlanilhaReformaRequest(string Conteudo);

// Reforma tributária (IBS/CBS) e NCM da loja: painel com o que falta, padrão da loja, classificação em lote e a
// planilha para o contador. Tudo filtrado pela loja de quem chama (EmpresaId conferido no servidor); as tabelas
// oficiais de NCM e cClassTrib são só leitura e iguais para todas as lojas.
[ApiController]
[Authorize]
[Route("api/empresas/{empresaId:int}/fiscal/reforma")]
public class ReformaController : TenantControllerBase
{
    private readonly ConferenciaFiscal _conferencia;
    private readonly CatalogoNcm _ncm;

    public ReformaController(AppDbContext context, ConferenciaFiscal conferencia, CatalogoNcm ncm) : base(context)
    {
        _conferencia = conferencia;
        _ncm = ncm;
    }

    private static DateOnly Hoje => DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-3)); // dia em Brasília

    private async Task<int?> LojaAsync(int empresaId)
    {
        var id = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos);
        return id is null || PapelAtual == PapelUsuario.Caixa ? null : id;
    }

    // Produtos que vão para a nota com o próprio cadastro: tira os combos fechados (saem desmembrados nos itens).
    private async Task<List<Produto>> ProdutosDaNotaAsync(int empresaId, CancellationToken ct)
    {
        var produtos = await Context.Produtos.AsNoTracking().Where(p => p.EmpresaId == empresaId && p.Ativo).OrderBy(p => p.Nome).ToListAsync(ct);
        var comboIds = produtos.Where(p => p.EhCombo).Select(p => p.Id).ToList();
        var itensCombo = (await Context.ItensCombo.AsNoTracking().Where(c => comboIds.Contains(c.ComboId)).ToListAsync(ct))
            .GroupBy(c => c.ComboId).ToDictionary(g => g.Key, g => g.ToList());
        return produtos.Where(p => !ItensDaNota.Desmembra(p, itensCombo)).ToList();
    }

    private Task<ConfiguracaoFiscal?> ConfiguracaoAsync(int empresaId, CancellationToken ct) =>
        Context.ConfiguracoesFiscais.AsNoTracking().FirstOrDefaultAsync(c => c.EmpresaId == empresaId, ct);

    [HttpGet]
    public async Task<IActionResult> Painel(int empresaId, CancellationToken ct)
    {
        var loja = await LojaAsync(empresaId);
        if (loja is null)
            return Forbid();
        var hoje = Hoje;
        var cfg = await ConfiguracaoAsync(loja.Value, ct);
        var conferencias = new List<ConferenciaDoProduto>();
        foreach (var p in await ProdutosDaNotaAsync(loja.Value, ct))
            conferencias.Add(await _conferencia.ConferirAsync(p, cfg, hoje, ct));

        var prazo = PrazosReforma.DaLoja(cfg?.RegimeTributario, hoje);
        var aliquotas = AliquotasReforma.DoAno(hoje.Year);
        var versao = await Context.TabelasNcmVersao.AsNoTracking().FirstOrDefaultAsync(ct);
        return Ok(new
        {
            prazo = new { prazo.Regime, prazo.PrecisaCodigos, desde = prazo.Desde?.ToString("yyyy-MM-dd"), prazo.JaValendo, prazo.Texto },
            aliquotas = new { aliquotas.Ano, aliquotas.Cbs, aliquotas.IbsUf, aliquotas.IbsMun, aliquotas.Ibs, aliquotas.Confirmada, fonte = AliquotasReforma.Fonte },
            loja = new
            {
                cstIbsCbsPadrao = cfg?.CstIbsCbsPadrao,
                cClassTribPadrao = cfg?.CClassTribPadrao,
                cClassTribPadraoNome = TabelaClassTrib.Achar(cfg?.CClassTribPadrao)?.Nome,
                cAtivSN = cfg?.CAtivSN,
                regimeRegularIbsCbs = cfg?.RegimeRegularIbsCbs ?? false,
                aliquotaIbsSimples = cfg?.AliquotaIbsSimples,
                aliquotaCbsSimples = cfg?.AliquotaCbsSimples,
                avisos = ConferenciaFiscal.ConferirLoja(cfg, hoje).Select(Aviso),
            },
            atividadesSimples = PrazosReforma.AtividadesSimples.Select(a => new { codigo = a.Key, nome = a.Value }),
            tabelaNcm = new
            {
                carregada = (versao?.Quantidade ?? 0) > 0,
                vigencia = versao?.Vigencia,
                ato = versao?.Ato,
                quantidade = versao?.Quantidade ?? 0,
                importadoEm = versao?.ImportadoEm,
            },
            resumo = new
            {
                total = conferencias.Count,
                prontos = conferencias.Count(c => c.Pronto && c.Avisos.Count == 0),
                comErro = conferencias.Count(c => !c.Pronto),
                paraConferir = conferencias.Count(c => c.Pronto && c.Avisos.Count > 0),
                semNcm = conferencias.Count(c => c.Ncm is null),
                semClassTrib = conferencias.Count(c => c.CClassTrib is null),
            },
            produtos = conferencias
                .OrderBy(c => c.Pronto ? c.Avisos.Count == 0 ? 2 : 1 : 0)
                .ThenBy(c => c.Nome)
                .Select(Resposta),
        });
    }

    private static object Aviso(AvisoFiscal a) => new { nivel = a.Nivel == NivelAviso.Erro ? "erro" : "atencao", a.Campo, a.Texto, a.ComoResolver };

    private static object Resposta(ConferenciaDoProduto c) => new
    {
        c.ProdutoId,
        c.Nome,
        ncm = c.Ncm,
        ncmFormatado = c.Ncm is { Length: 8 } n ? CatalogoNcm.Formatar(n) : c.Ncm,
        c.NcmDescricao,
        c.Cest,
        c.Cst,
        c.CClassTrib,
        c.CClassTribNome,
        c.UsaPadraoDaLoja,
        c.Pronto,
        avisos = c.Avisos.Select(Aviso),
    };

    [HttpGet("produtos/{produtoId:int}")]
    public async Task<IActionResult> ConferirProduto(int empresaId, int produtoId, CancellationToken ct)
    {
        var loja = await LojaAsync(empresaId);
        if (loja is null)
            return Forbid();
        var p = await Context.Produtos.AsNoTracking().FirstOrDefaultAsync(x => x.Id == produtoId && x.EmpresaId == loja.Value, ct);
        if (p is null)
            return NotFound(new { mensagem = "Produto não encontrado." });
        var cfg = await ConfiguracaoAsync(loja.Value, ct);
        var conferencia = await _conferencia.ConferirAsync(p, cfg, Hoje, ct);
        var sugestoes = await _ncm.BuscarAsync(p.Nome, 5, ct);
        return Ok(new { conferencia = Resposta(conferencia), sugestoesNcm = sugestoes });
    }

    [HttpPut("padrao")]
    public async Task<IActionResult> SalvarPadrao(int empresaId, PadraoReformaRequest request, CancellationToken ct)
    {
        var loja = await ObterEmpresaDonoAsync(empresaId);
        if (loja is null)
            return Forbid();

        var cClassTrib = CodigosReforma.Normalizar(request.CClassTribPadrao, CodigosReforma.TamanhoClassTrib);
        var cst = CodigosReforma.Normalizar(request.CstIbsCbsPadrao, CodigosReforma.TamanhoCst) ?? cClassTrib?[..3];
        if (cClassTrib is not null && !TabelaClassTrib.Combina(cst, cClassTrib))
            return BadRequest(new { mensagem = "Esse cClassTrib não existe ou não combina com o CST. Escolha na lista." });
        if (cClassTrib is null && CodigosReforma.Invalido(request.CClassTribPadrao, CodigosReforma.TamanhoClassTrib))
            return BadRequest(new { mensagem = CodigosReforma.ErroClassTrib });
        var cAtiv = string.IsNullOrWhiteSpace(request.CAtivSN) ? null : request.CAtivSN.Trim();
        if (cAtiv is not null && !PrazosReforma.AtividadesSimples.ContainsKey(cAtiv))
            return BadRequest(new { mensagem = "Código de atividade do Simples inválido. Use 01, 02, 03, 04 ou 90." });
        foreach (var a in new[] { request.AliquotaIbsSimples, request.AliquotaCbsSimples })
            if (a is < 0 or > 30)
                return BadRequest(new { mensagem = "A alíquota do Simples fica entre 0% e 30%. Confira com o contador." });

        var cfg = await Context.ConfiguracoesFiscais.FirstOrDefaultAsync(c => c.EmpresaId == loja.Value, ct);
        if (cfg is null)
        {
            cfg = new ConfiguracaoFiscal { EmpresaId = loja.Value };
            Context.ConfiguracoesFiscais.Add(cfg);
        }
        cfg.CClassTribPadrao = cClassTrib;
        cfg.CstIbsCbsPadrao = cClassTrib is null ? null : cst;
        cfg.CAtivSN = cAtiv;
        if (request.RegimeRegularIbsCbs is { } rr)
            cfg.RegimeRegularIbsCbs = rr;
        cfg.AliquotaIbsSimples = request.AliquotaIbsSimples is { } ai ? decimal.Round(ai, 4) : null;
        cfg.AliquotaCbsSimples = request.AliquotaCbsSimples is { } ac ? decimal.Round(ac, 4) : null;
        cfg.AtualizadoEm = DateTime.UtcNow;
        await Context.SaveChangesAsync(ct);
        return Ok(new { mensagem = "Padrão da loja salvo." });
    }

    [HttpPost("lote")]
    public async Task<IActionResult> AplicarEmLote(int empresaId, LoteReformaRequest request, CancellationToken ct)
    {
        var loja = await LojaAsync(empresaId);
        if (loja is null)
            return Forbid();
        var cClassTrib = CodigosReforma.Normalizar(request.CClassTrib, CodigosReforma.TamanhoClassTrib);
        var cst = CodigosReforma.Normalizar(request.Cst, CodigosReforma.TamanhoCst) ?? cClassTrib?[..3];
        if (cClassTrib is null || !TabelaClassTrib.Combina(cst, cClassTrib))
            return BadRequest(new { mensagem = "Escolha um cClassTrib da lista (ele já traz o CST certo)." });
        var ncm = new string((request.Ncm ?? "").Where(char.IsAsciiDigit).ToArray());
        var ids = request.ProdutoIds?.Distinct().ToList() ?? new();
        if (ids.Count == 0 && !request.SemCodigo && ncm.Length != 8)
            return BadRequest(new { mensagem = "Escolha os produtos, ou marque \"todos sem código\", ou informe um NCM." });

        var consulta = Context.Produtos.Where(p => p.EmpresaId == loja.Value);
        if (ids.Count > 0)
            consulta = consulta.Where(p => ids.Contains(p.Id));
        if (request.SemCodigo)
            consulta = consulta.Where(p => p.CClassTrib == null);
        if (ncm.Length == 8)
            consulta = consulta.Where(p => p.Ncm == ncm);
        var produtos = await consulta.ToListAsync(ct);
        foreach (var p in produtos)
        {
            p.CstIbsCbs = cst;
            p.CClassTrib = cClassTrib;
        }
        await Context.SaveChangesAsync(ct);
        return Ok(new { alterados = produtos.Count, mensagem = produtos.Count == 1 ? "1 produto atualizado." : $"{produtos.Count} produtos atualizados." });
    }

    public static readonly string[] ColunasPlanilha =
    {
        "Codigo", "Produto", "Codigo de barras", "NCM", "Descricao oficial do NCM", "CEST", "CST IBS/CBS", "cClassTrib",
        "Nome do cClassTrib", "Usa padrao da loja", "Situacao", "Avisos", "Sugestao de NCM pelo nome",
    };

    [HttpGet("planilha")]
    public async Task<IActionResult> Planilha(int empresaId, CancellationToken ct)
    {
        var loja = await LojaAsync(empresaId);
        if (loja is null)
            return Forbid();
        var cfg = await ConfiguracaoAsync(loja.Value, ct);
        var hoje = Hoje;
        var sb = new StringBuilder();
        sb.AppendLine(string.Join(';', ColunasPlanilha));
        foreach (var p in await ProdutosDaNotaAsync(loja.Value, ct))
        {
            var c = await _conferencia.ConferirAsync(p, cfg, hoje, ct);
            string? sugestao = null;
            if (c.Ncm is null || c.NcmDescricao is null || c.Avisos.Any(a => a.Campo == "ncm"))
                sugestao = (await _ncm.BuscarAsync(p.Nome, 1, ct)).Select(s => $"{s.Formatado} {s.DescricaoItem} (sugestão, confirmar)").FirstOrDefault();
            var situacao = !c.Pronto ? "Falta arrumar" : c.Avisos.Count > 0 ? "Conferir" : "Pronto";
            sb.AppendLine(string.Join(';', new[]
            {
                p.Id.ToString(), p.Nome, p.CodigoBarras, c.Ncm, c.NcmDescricao, c.Cest, c.Cst, c.CClassTrib, c.CClassTribNome,
                c.UsaPadraoDaLoja ? "sim" : "nao", situacao, string.Join(" | ", c.Avisos.Select(a => a.Texto)), sugestao,
            }.Select(Celula)));
        }
        var bytes = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(sb.ToString())).ToArray();
        return File(bytes, "text/csv; charset=utf-8", $"produtos-fiscal-{hoje:yyyy-MM-dd}.csv");
    }

    // CSV para o Excel brasileiro (;). Texto que começa com = + - @ ganha um ' na frente, para a planilha não rodar fórmula.
    public static string Celula(string? texto)
    {
        var t = (texto ?? "").Replace("\r", " ").Replace("\n", " ");
        if (t.Length > 0 && "=+-@".Contains(t[0]))
            t = "'" + t;
        return t.Contains(';') || t.Contains('"') ? "\"" + t.Replace("\"", "\"\"") + "\"" : t;
    }

    public static List<string> LerLinha(string linha)
    {
        var campos = new List<string>();
        var atual = new StringBuilder();
        var aspas = false;
        for (var i = 0; i < linha.Length; i++)
        {
            var ch = linha[i];
            if (aspas)
            {
                if (ch == '"' && i + 1 < linha.Length && linha[i + 1] == '"') { atual.Append('"'); i++; }
                else if (ch == '"') aspas = false;
                else atual.Append(ch);
            }
            else if (ch == '"') aspas = true;
            else if (ch == ';' || ch == ',' && !linha.Contains(';')) { campos.Add(atual.ToString()); atual.Clear(); }
            else atual.Append(ch);
        }
        campos.Add(atual.ToString());
        return campos.Select(c => c.Trim().TrimStart('\'')).ToList();
    }

    [HttpPost("planilha")]
    public async Task<IActionResult> ImportarPlanilha(int empresaId, PlanilhaReformaRequest request, CancellationToken ct)
    {
        var loja = await LojaAsync(empresaId);
        if (loja is null)
            return Forbid();
        var texto = (request.Conteudo ?? "").TrimStart('\uFEFF');
        if (texto.Length > 2_000_000)
            return BadRequest(new { mensagem = "Planilha grande demais." });
        var linhas = texto.Split('\n').Select(l => l.TrimEnd('\r')).Where(l => l.Trim().Length > 0).ToList();
        if (linhas.Count < 2)
            return BadRequest(new { mensagem = "A planilha está vazia." });

        var cabecalho = LerLinha(linhas[0]).Select(TextoFiscal.Normalizar).ToList();
        int Coluna(string nome) => cabecalho.IndexOf(TextoFiscal.Normalizar(nome));
        var cCodigo = Coluna("Codigo");
        var cNcm = Coluna("NCM");
        var cCest = Coluna("CEST");
        var cCst = Coluna("CST IBS/CBS");
        var cClass = Coluna("cClassTrib");
        if (cCodigo < 0)
            return BadRequest(new { mensagem = "Use a planilha que o sistema gerou (falta a coluna Codigo)." });

        var produtos = await Context.Produtos.Where(p => p.EmpresaId == loja.Value).ToDictionaryAsync(p => p.Id, ct);
        var erros = new List<string>();
        var alterados = 0;
        for (var i = 1; i < linhas.Count; i++)
        {
            var campos = LerLinha(linhas[i]);
            string? Campo(int indice) => indice >= 0 && indice < campos.Count ? campos[indice] : null;
            if (!int.TryParse(Campo(cCodigo), out var id) || !produtos.TryGetValue(id, out var p))
            {
                erros.Add($"Linha {i + 1}: produto não encontrado nesta loja.");
                continue;
            }
            var ncm = new string((Campo(cNcm) ?? "").Where(char.IsAsciiDigit).ToArray());
            var cest = new string((Campo(cCest) ?? "").Where(char.IsAsciiDigit).ToArray());
            var classTrib = new string((Campo(cClass) ?? "").Where(char.IsAsciiDigit).ToArray());
            var cst = new string((Campo(cCst) ?? "").Where(char.IsAsciiDigit).ToArray());
            if (ncm.Length is > 0 and not 8) { erros.Add($"Linha {i + 1} ({p.Nome}): NCM precisa de 8 números."); continue; }
            if (cest.Length is > 0 and not 7) { erros.Add($"Linha {i + 1} ({p.Nome}): CEST precisa de 7 números."); continue; }
            if (classTrib.Length > 0)
            {
                if (cst.Length == 0) cst = classTrib.Length >= 3 ? classTrib[..3] : cst;
                if (!TabelaClassTrib.Combina(cst, classTrib)) { erros.Add($"Linha {i + 1} ({p.Nome}): cClassTrib {classTrib} não existe ou não combina com o CST {cst}."); continue; }
            }
            var mudou = false;
            if (cNcm >= 0 && ncm.Length == 8 && p.Ncm != ncm) { p.Ncm = ncm; mudou = true; }
            if (cCest >= 0 && cest.Length == 7 && p.Cest != cest) { p.Cest = cest; mudou = true; }
            if (cClass >= 0 && classTrib.Length == 6 && p.CClassTrib != classTrib) { p.CClassTrib = classTrib; p.CstIbsCbs = cst; mudou = true; }
            if (mudou) alterados++;
        }
        await Context.SaveChangesAsync(ct);
        return Ok(new { alterados, erros = erros.Take(50), mensagem = $"{alterados} produto(s) atualizado(s)." + (erros.Count > 0 ? $" {erros.Count} linha(s) com problema." : "") });
    }
}

// Tabelas oficiais (iguais para todas as lojas): busca de NCM e de cClassTrib. Precisa estar logada, mas não lê
// nada de loja nenhuma.
[ApiController]
[Authorize]
[Route("api/fiscal")]
public class TabelasFiscaisController : ControllerBase
{
    private readonly CatalogoNcm _ncm;
    private readonly AppDbContext _db;

    public TabelasFiscaisController(CatalogoNcm ncm, AppDbContext db)
    {
        _ncm = ncm;
        _db = db;
    }

    [HttpGet("ncm")]
    public async Task<IActionResult> BuscarNcm([FromQuery] string? busca, CancellationToken ct)
    {
        if ((busca ?? "").Trim().Length < 2)
            return Ok(new { carregada = await _ncm.CarregadoAsync(ct), itens = Array.Empty<NcmAchado>() });
        return Ok(new { carregada = await _ncm.CarregadoAsync(ct), itens = await _ncm.BuscarAsync(busca, 12, ct) });
    }

    [HttpGet("ncm/{codigo}")]
    public async Task<IActionResult> Ncm(string codigo, CancellationToken ct)
    {
        var digitos = new string(codigo.Where(char.IsAsciiDigit).ToArray());
        var n = await _ncm.AcharAsync(digitos, ct);
        if (n is null)
            return Ok(new { carregada = await _ncm.CarregadoAsync(ct), existe = false });
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-3));
        return Ok(new
        {
            carregada = true,
            existe = true,
            codigo = n.Codigo,
            formatado = CatalogoNcm.Formatar(n.Codigo),
            n.Descricao,
            n.DescricaoItem,
            vigente = CatalogoNcm.Vigente(n, hoje),
            fim = n.Fim?.ToString("yyyy-MM-dd"),
        });
    }

    [HttpGet("classtrib")]
    public IActionResult BuscarClassTrib([FromQuery] string? busca) =>
        Ok(new
        {
            fonte = TabelaClassTrib.Fonte,
            itens = TabelaClassTrib.Buscar(busca, 40).Select(c => new
            {
                c.Codigo,
                c.Cst,
                cstNome = TabelaClassTrib.NomeDoCst(c.Cst),
                c.Nome,
                c.ReducaoIbs,
                c.ReducaoCbs,
            }),
        });

    // Só a administradora máster: baixar a tabela do NCM agora (em vez de esperar a semana).
    [HttpPost("ncm/atualizar")]
    public async Task<IActionResult> AtualizarNcm([FromServices] AtualizadorNcm atualizador, CancellationToken ct)
    {
        if (!AdminMaster.Eh(User, HttpContext.RequestServices.GetService<IConfiguration>()))
            return Forbid();
        var (ok, mensagem) = await atualizador.AtualizarAsync(ct);
        return ok ? Ok(new { mensagem }) : StatusCode(502, new { mensagem });
    }

    [HttpGet("ncm-versao")]
    public async Task<IActionResult> VersaoNcm(CancellationToken ct)
    {
        var v = await _db.TabelasNcmVersao.AsNoTracking().FirstOrDefaultAsync(ct);
        return Ok(new { v?.Vigencia, v?.Ato, quantidade = v?.Quantidade ?? 0, v?.ImportadoEm, v?.UltimaTentativa, v?.UltimoErro });
    }
}
