using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Afiliados;

public record SalvarProdutoAfiliadoRequest(
    string? Link,
    string? Nome,
    string? ImagemUrl,
    string? Nicho,
    decimal? Preco,
    decimal? ComissaoPercentual,
    int? Vendas,
    string? Caracteristicas);

public record MudarStatusAfiliadoRequest(string? Status);

public record SalvarRoteiroRequest(
    string? OQueE,
    string? ParaQuem,
    string? Problema,
    string? Beneficio,
    string? Oferta,
    string? Gancho,
    string? Desenvolvimento,
    string? Cta,
    string? Experiencia = null);

public record SugerirRoteiroRequest(string? OQueE, string? ParaQuem, string? Problema, string? Beneficio, string? Oferta, string? Estilo, string? Experiencia = null);

// Afiliada do TikTok Shop: lista de produtos por nicho (o que ela vê na Central de Afiliados do TikTok), o roteiro
// de cada vídeo (gancho, desenvolvimento e chamada para o carrinho) e os prompts prontos para o Flow.
// O sistema não lê a página do TikTok: só o número do produto que vem no próprio link.
[ApiController]
[Route("api/empresas/{empresaId:int}/afiliados")]
[Authorize]
public class AfiliadosController : TenantControllerBase
{
    private readonly ResolvedorLinkTikTok _resolvedor;

    public AfiliadosController(AppDbContext context, ResolvedorLinkTikTok resolvedor) : base(context)
    {
        _resolvedor = resolvedor;
    }

    private static readonly TimeZoneInfo Brasilia = TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo");

    [HttpGet("resumo")]
    public async Task<IActionResult> Resumo(int empresaId)
    {
        if (await ObterEmpresaDonoAsync(empresaId, Modulo.Afiliados) is null)
            return Forbid();

        var agoraBr = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, Brasilia);
        var inicioDoDia = TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(agoraBr.Date, DateTimeKind.Unspecified), Brasilia);
        var postadosHoje = await Context.ProdutosAfiliados.CountAsync(p => p.Status == StatusProdutoAfiliado.Postado && p.PostadoEm >= inicioDoDia);

        return Ok(new
        {
            Nichos = GeradorConteudoTikTok.Nichos.Select(n => n.Nome),
            PostadosHoje = postadosHoje,
        });
    }

    [HttpGet("produtos")]
    public async Task<IActionResult> Listar(int empresaId, [FromQuery] string? nicho, [FromQuery] string? ordem)
    {
        if (await ObterEmpresaDonoAsync(empresaId, Modulo.Afiliados) is null)
            return Forbid();

        var consulta = Context.ProdutosAfiliados.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(nicho))
        {
            var n = GeradorConteudoTikTok.NormalizarNicho(nicho);
            consulta = consulta.Where(p => p.Nicho == n);
        }

        var lista = await consulta.Select(p => new
        {
            p.Id,
            p.Nome,
            p.Link,
            p.ProdutoTikTokId,
            p.ImagemUrl,
            p.Nicho,
            p.Preco,
            p.ComissaoPercentual,
            p.Vendas,
            p.Caracteristicas,
            Status = p.Status.ToString(),
            p.PostadoEm,
            p.DataCadastro,
        }).ToListAsync();

        // "Campeão" = muita venda e bom ganho por venda. Ordenação na memória (lista pequena por empresa).
        static decimal Ganho(decimal? preco, decimal? comissao) => Math.Round((preco ?? 0) * (comissao ?? 0) / 100m, 2);
        var comGanho = lista.Select(p => new
        {
            p.Id, p.Nome, p.Link, p.ProdutoTikTokId, p.ImagemUrl, p.Nicho, p.Preco, p.ComissaoPercentual, p.Vendas,
            p.Caracteristicas, p.Status, p.PostadoEm, p.DataCadastro,
            GanhoPorVenda = p.Preco is null || p.ComissaoPercentual is null ? (decimal?)null : Ganho(p.Preco, p.ComissaoPercentual),
        });

        comGanho = ordem switch
        {
            "ganho" => comGanho.OrderByDescending(p => p.GanhoPorVenda ?? -1).ThenByDescending(p => p.Vendas ?? -1),
            "recentes" => comGanho.OrderByDescending(p => p.DataCadastro),
            _ => comGanho.OrderByDescending(p => p.Vendas ?? -1).ThenByDescending(p => p.GanhoPorVenda ?? -1),
        };
        return Ok(comGanho.ToList());
    }

    [HttpPost("produtos")]
    public async Task<IActionResult> Criar(int empresaId, SalvarProdutoAfiliadoRequest request, CancellationToken ct)
    {
        var empresa = await ObterEmpresaDonoAsync(empresaId, Modulo.Afiliados);
        if (empresa is null)
            return Forbid();

        var (erro, link) = Validar(request);
        if (erro is not null)
            return BadRequest(new { mensagem = erro });

        var numero = LinkTikTok.NumeroDoProduto(link!) ?? (LinkTikTok.EhCurto(link!) ? await _resolvedor.NumeroDoProdutoAsync(link!, ct) : null);
        var linkTexto = link!.ToString();
        if (await Context.ProdutosAfiliados.AnyAsync(p => (numero != null && p.ProdutoTikTokId == numero) || p.Link == linkTexto, ct))
            return Conflict(new { mensagem = "Esse produto já está na sua lista." });

        var produto = new ProdutoAfiliado { EmpresaId = empresa.Value, Link = linkTexto, ProdutoTikTokId = numero };
        Aplicar(produto, request);
        Context.ProdutosAfiliados.Add(produto);
        try
        {
            await Context.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            return Conflict(new { mensagem = "Esse produto já está na sua lista." });
        }

        return Ok(new { produto.Id, produto.ProdutoTikTokId });
    }

    [HttpPut("produtos/{produtoId:int}")]
    public async Task<IActionResult> Atualizar(int empresaId, int produtoId, SalvarProdutoAfiliadoRequest request, CancellationToken ct)
    {
        if (await ObterEmpresaDonoAsync(empresaId, Modulo.Afiliados) is null)
            return Forbid();

        var produto = await Context.ProdutosAfiliados.FirstOrDefaultAsync(p => p.Id == produtoId, ct);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });

        var (erro, link) = Validar(request);
        if (erro is not null)
            return BadRequest(new { mensagem = erro });

        var linkTexto = link!.ToString();
        if (linkTexto != produto.Link)
        {
            var numero = LinkTikTok.NumeroDoProduto(link) ?? (LinkTikTok.EhCurto(link) ? await _resolvedor.NumeroDoProdutoAsync(link, ct) : null);
            if (await Context.ProdutosAfiliados.AnyAsync(p => p.Id != produtoId && ((numero != null && p.ProdutoTikTokId == numero) || p.Link == linkTexto), ct))
                return Conflict(new { mensagem = "Esse link já é de outro produto da sua lista." });
            produto.Link = linkTexto;
            produto.ProdutoTikTokId = numero;
        }

        Aplicar(produto, request);
        await Context.SaveChangesAsync(ct);
        return Ok(new { produto.Id });
    }

    [HttpPut("produtos/{produtoId:int}/status")]
    public async Task<IActionResult> MudarStatus(int empresaId, int produtoId, MudarStatusAfiliadoRequest request)
    {
        if (await ObterEmpresaDonoAsync(empresaId, Modulo.Afiliados) is null)
            return Forbid();
        if (!Enum.TryParse<StatusProdutoAfiliado>(request.Status, ignoreCase: true, out var status) || !Enum.IsDefined(status))
            return BadRequest(new { mensagem = "Situação inválida. Use Ideia, VideoFeito ou Postado." });

        var produto = await Context.ProdutosAfiliados.FirstOrDefaultAsync(p => p.Id == produtoId);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });

        if (status == StatusProdutoAfiliado.Postado && produto.Status != StatusProdutoAfiliado.Postado)
            produto.PostadoEm = DateTime.UtcNow;
        else if (status != StatusProdutoAfiliado.Postado)
            produto.PostadoEm = null;
        produto.Status = status;
        produto.DataUltimaAtualizacao = DateTime.UtcNow;
        await Context.SaveChangesAsync();
        return Ok(new { produto.Id, Status = produto.Status.ToString(), produto.PostadoEm });
    }

    [HttpDelete("produtos/{produtoId:int}")]
    public async Task<IActionResult> Excluir(int empresaId, int produtoId)
    {
        if (await ObterEmpresaDonoAsync(empresaId, Modulo.Afiliados) is null)
            return Forbid();

        var produto = await Context.ProdutosAfiliados.FirstOrDefaultAsync(p => p.Id == produtoId);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });

        Context.ProdutosAfiliados.Remove(produto);
        await Context.SaveChangesAsync();
        return NoContent();
    }

    // Roteiro e prompts do vídeo: a fala salva (ou a sugestão do estilo pedido) e os prompts do Flow que seguem a fala.
    [HttpGet("produtos/{produtoId:int}/conteudo")]
    public async Task<IActionResult> Conteudo(int empresaId, int produtoId, [FromQuery] string? estilo = null)
    {
        if (await ObterEmpresaDonoAsync(empresaId, Modulo.Afiliados) is null)
            return Forbid();

        var produto = await Context.ProdutosAfiliados.AsNoTracking().FirstOrDefaultAsync(p => p.Id == produtoId);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });

        return Ok(GeradorConteudoTikTok.Gerar(produto, estilo));
    }

    // Sugestão de gancho, desenvolvimento e CTA a partir do que ela digitou (sem salvar), no estilo escolhido.
    [HttpPost("produtos/{produtoId:int}/roteiro/sugestao")]
    public async Task<IActionResult> Sugerir(int empresaId, int produtoId, SugerirRoteiroRequest r)
    {
        if (await ObterEmpresaDonoAsync(empresaId, Modulo.Afiliados) is null)
            return Forbid();

        var produto = await Context.ProdutosAfiliados.AsNoTracking().FirstOrDefaultAsync(p => p.Id == produtoId);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });

        var campos = AutoRoteiro.Completar(produto, new CamposRoteiro(Corta(r.OQueE), Corta(r.ParaQuem), Corta(r.Problema), Corta(r.Beneficio), Corta(r.Oferta), Corta(r.Experiencia)));
        return Ok(new
        {
            Sugestao = GeradorConteudoTikTok.Sugerir(produto, campos, r.Estilo),
            Estilos = GeradorConteudoTikTok.Estilos(produto, campos),
        });
    }

    // Salva os campos e a fala final (o que ela editou). Fala em branco volta a seguir a sugestão.
    [HttpPut("produtos/{produtoId:int}/roteiro")]
    public async Task<IActionResult> SalvarRoteiro(int empresaId, int produtoId, SalvarRoteiroRequest r)
    {
        if (await ObterEmpresaDonoAsync(empresaId, Modulo.Afiliados) is null)
            return Forbid();

        var produto = await Context.ProdutosAfiliados.FirstOrDefaultAsync(p => p.Id == produtoId);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });

        foreach (var (texto, max, nome) in new[]
        {
            (r.OQueE, GeradorLimites.Campo, "O que é"), (r.ParaQuem, GeradorLimites.Campo, "Para quem"), (r.Problema, GeradorLimites.Campo, "Dor"),
            (r.Beneficio, GeradorLimites.Campo, "Conveniência"), (r.Experiencia, GeradorLimites.Campo, "Experiência"), (r.Oferta, GeradorLimites.Campo, "Oferta"), (r.Cta, GeradorLimites.Campo, "CTA"),
            (r.Gancho, GeradorLimites.Fala, "Gancho"), (r.Desenvolvimento, GeradorLimites.Fala, "Desenvolvimento"),
        })
        {
            if ((texto?.Trim().Length ?? 0) > max)
                return BadRequest(new { mensagem = $"{nome}: até {max} letras." });
        }

        produto.OQueE = Corta(r.OQueE);
        produto.ParaQuem = Corta(r.ParaQuem);
        produto.Problema = Corta(r.Problema);
        produto.Beneficio = Corta(r.Beneficio);
        produto.Experiencia = Corta(r.Experiencia);
        produto.Oferta = Corta(r.Oferta);
        produto.RoteiroGancho = Corta(r.Gancho);
        produto.RoteiroDesenvolvimento = Corta(r.Desenvolvimento);
        produto.RoteiroCta = Corta(r.Cta);
        produto.DataUltimaAtualizacao = DateTime.UtcNow;
        await Context.SaveChangesAsync();

        return Ok(GeradorConteudoTikTok.Gerar(produto));
    }

    private static string? Corta(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim()[..Math.Min(s.Trim().Length, GeradorLimites.Fala)];

    private static (string? Erro, Uri? Link) Validar(SalvarProdutoAfiliadoRequest r)
    {
        var link = LinkTikTok.Extrair(r.Link);
        if (link is null)
            return ("Cole o link do produto do TikTok Shop (o do botão Compartilhar, que começa com https://vt.tiktok.com/ ou https://www.tiktok.com/).", null);
        if (link.ToString().Length > 500)
            return ("Esse link é comprido demais. Use o link curto do botão Compartilhar.", null);
        if (string.IsNullOrWhiteSpace(r.Nome) && AutoRoteiro.LerTextoColado(r.Link).Nome is null)
            return ("Escreva o nome do produto. O TikTok não deixa o sistema abrir a página, e o texto colado veio só com o link.", null);
        if ((r.Nome?.Trim().Length ?? 0) > 200)
            return ("O nome pode ter até 200 letras.", null);
        if (!string.IsNullOrWhiteSpace(r.ImagemUrl))
        {
            if (!Uri.TryCreate(r.ImagemUrl.Trim(), UriKind.Absolute, out var img) || img.Scheme != Uri.UriSchemeHttps || r.ImagemUrl.Trim().Length > 500)
                return ("O endereço da foto precisa começar com https:// (ou deixe em branco).", null);
        }
        if (r.Preco is < 0 or > 1_000_000)
            return ("Preço inválido.", null);
        if (r.ComissaoPercentual is < 0 or > 100)
            return ("A comissão vai de 0 a 100%.", null);
        if (r.Vendas is < 0)
            return ("Vendas não pode ser negativo.", null);
        if ((r.Caracteristicas?.Length ?? 0) > 2000)
            return ("Os pontos do anúncio podem ter até 2000 letras.", null);
        return (null, link);
    }

    private static void Aplicar(ProdutoAfiliado p, SalvarProdutoAfiliadoRequest r)
    {
        var (nomeColado, precoColado) = AutoRoteiro.LerTextoColado(r.Link);
        p.Nome = string.IsNullOrWhiteSpace(r.Nome) ? nomeColado! : r.Nome.Trim();
        p.ImagemUrl = string.IsNullOrWhiteSpace(r.ImagemUrl) ? null : r.ImagemUrl.Trim();
        p.Preco = r.Preco ?? precoColado;
        p.Caracteristicas = string.IsNullOrWhiteSpace(r.Caracteristicas) ? null : r.Caracteristicas.Trim();
        // Nicho em branco ou "Outros": descobre pelo nome ("regata" vira Moda feminina).
        p.Nicho = AutoRoteiro.DetectarNicho(p.Nome, p.Caracteristicas, r.Nicho);
        p.ComissaoPercentual = r.ComissaoPercentual;
        p.Vendas = r.Vendas;
        p.DataUltimaAtualizacao = DateTime.UtcNow;
    }
}
