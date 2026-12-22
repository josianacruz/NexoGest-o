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

    // Roteiro e prompts do vídeo. "versao" troca o gancho e a chamada (0 a 3) para testar qual abertura funciona melhor.
    [HttpGet("produtos/{produtoId:int}/conteudo")]
    public async Task<IActionResult> Conteudo(int empresaId, int produtoId, [FromQuery] int versao = 0)
    {
        if (await ObterEmpresaDonoAsync(empresaId, Modulo.Afiliados) is null)
            return Forbid();

        var produto = await Context.ProdutosAfiliados.AsNoTracking().FirstOrDefaultAsync(p => p.Id == produtoId);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });

        return Ok(GeradorConteudoTikTok.Gerar(produto, versao));
    }

    private static (string? Erro, Uri? Link) Validar(SalvarProdutoAfiliadoRequest r)
    {
        var link = LinkTikTok.Extrair(r.Link);
        if (link is null)
            return ("Cole o link do produto do TikTok Shop (o do botão Compartilhar, que começa com https://vt.tiktok.com/ ou https://www.tiktok.com/).", null);
        if (link.ToString().Length > 500)
            return ("Esse link é comprido demais. Use o link curto do botão Compartilhar.", null);
        if (string.IsNullOrWhiteSpace(r.Nome))
            return ("Escreva o nome do produto (o TikTok não deixa o sistema ler a página, então o nome vem de você).", null);
        if (r.Nome.Trim().Length > 200)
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
        p.Nome = r.Nome!.Trim();
        p.ImagemUrl = string.IsNullOrWhiteSpace(r.ImagemUrl) ? null : r.ImagemUrl.Trim();
        p.Nicho = GeradorConteudoTikTok.NormalizarNicho(r.Nicho);
        p.Preco = r.Preco;
        p.ComissaoPercentual = r.ComissaoPercentual;
        p.Vendas = r.Vendas;
        p.Caracteristicas = string.IsNullOrWhiteSpace(r.Caracteristicas) ? null : r.Caracteristicas.Trim();
        p.DataUltimaAtualizacao = DateTime.UtcNow;
    }
}
