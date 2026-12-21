using System.Security.Cryptography;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Produtos;

public record CriarProdutoRequest(string Nome, string? Categoria, decimal Preco, decimal Custo, int Estoque, int EstoqueMinimo, string? FotoUrl = null, AtributosProduto? Atributos = null, string? CodigoBarras = null);
// CodigoBarras: null mantém o que está gravado (telas antigas não mandam o campo); "" apaga.
public record AtualizarProdutoRequest(string Nome, string? Categoria, decimal Preco, decimal Custo, int Estoque, int EstoqueMinimo, string? FotoUrl = null, AtributosProduto? Atributos = null, bool? Ativo = null, string? CodigoBarras = null);
public record AtivarLinkStoryRequest(bool Ativo);

[ApiController]
[Route("api/empresas/{empresaId:int}/produtos")]
[Authorize]
public class ProdutosController : TenantControllerBase
{
    public ProdutosController(AppDbContext context) : base(context) { }

    [HttpPost]
    public async Task<IActionResult> Criar(int empresaId, CriarProdutoRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos);
        if (empresaAutorizada is null)
            return Forbid();

        if (string.IsNullOrWhiteSpace(request.Nome))
            return BadRequest(new { mensagem = "O nome do produto é obrigatório." });

        if (request.Preco < 0 || request.Custo < 0)
            return BadRequest(new { mensagem = "Preço e custo não podem ser negativos." });

        if (request.Estoque < 0 || request.EstoqueMinimo < 0)
            return BadRequest(new { mensagem = "Estoque e estoque mínimo não podem ser negativos." });

        var (erroAtributos, atributosJson) = AtributosProdutoRegras.Sanitizar(request.Atributos);
        if (erroAtributos is not null)
            return BadRequest(new { mensagem = erroAtributos });

        var codigo = CodigoDeBarras.Normalizar(request.CodigoBarras);
        if (CodigoDeBarras.Validar(codigo) is { } erroCodigo)
            return BadRequest(new { mensagem = erroCodigo });
        if (await ProdutoComCodigoAsync(codigo, ignorarId: null) is { } dono)
            return CodigoEmUso(codigo!, dono);

        var produto = new Produto
        {
            EmpresaId = empresaAutorizada.Value,
            Nome = request.Nome,
            Categoria = request.Categoria,
            Preco = request.Preco,
            Custo = request.Custo,
            Estoque = request.Estoque,
            EstoqueMinimo = request.EstoqueMinimo,
            FotoUrl = request.FotoUrl,
            AtributosJson = atributosJson,
            CodigoBarras = codigo,
        };
        Context.Produtos.Add(produto);
        if (!await SalvarSemCodigoRepetidoAsync())
            return CodigoEmUsoGenerico();

        return Ok(new { produto.Id, produto.Nome, produto.Preco, produto.CodigoBarras });
    }

    [HttpGet]
    public async Task<IActionResult> Listar(int empresaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos);
        if (empresaAutorizada is null)
            return Forbid();

        var linhas = await Context.Produtos
            .OrderBy(p => p.Nome)
            .Select(p => new
            {
                p.Id, p.Nome, p.Categoria, p.Preco, p.Custo, p.Estoque, p.EstoqueMinimo, p.Ativo,
                p.FotoUrl, p.LinkStoryToken, p.LinkStoryAtivo, p.AtributosJson, p.CodigoBarras,
            })
            .ToListAsync();

        return Ok(linhas.Select(p => new
        {
            p.Id, p.Nome, p.Categoria, p.Preco, p.Custo, p.Estoque, p.EstoqueMinimo, p.Ativo,
            p.FotoUrl, p.LinkStoryToken, p.LinkStoryAtivo, p.CodigoBarras,
            Atributos = AtributosProdutoRegras.Ler(p.AtributosJson),
        }));
    }

    [HttpPut("{produtoId:int}")]
    public async Task<IActionResult> Atualizar(int empresaId, int produtoId, AtualizarProdutoRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos);
        if (empresaAutorizada is null)
            return Forbid();

        if (string.IsNullOrWhiteSpace(request.Nome))
            return BadRequest(new { mensagem = "O nome do produto é obrigatório." });

        if (request.Preco < 0 || request.Custo < 0)
            return BadRequest(new { mensagem = "Preço e custo não podem ser negativos." });

        if (request.Estoque < 0 || request.EstoqueMinimo < 0)
            return BadRequest(new { mensagem = "Estoque e estoque mínimo não podem ser negativos." });

        var (erroAtributos, atributosJson) = AtributosProdutoRegras.Sanitizar(request.Atributos);
        if (erroAtributos is not null)
            return BadRequest(new { mensagem = erroAtributos });

        var produto = await Context.Produtos.FirstOrDefaultAsync(p => p.Id == produtoId);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });

        if (request.CodigoBarras is not null)
        {
            var codigo = CodigoDeBarras.Normalizar(request.CodigoBarras);
            if (CodigoDeBarras.Validar(codigo) is { } erroCodigo)
                return BadRequest(new { mensagem = erroCodigo });
            if (await ProdutoComCodigoAsync(codigo, ignorarId: produto.Id) is { } dono)
                return CodigoEmUso(codigo!, dono);
            produto.CodigoBarras = codigo;
        }

        produto.Nome = request.Nome;
        produto.Categoria = request.Categoria;
        produto.Preco = request.Preco;
        produto.Custo = request.Custo;
        produto.Estoque = request.Estoque;
        produto.EstoqueMinimo = request.EstoqueMinimo;
        produto.FotoUrl = request.FotoUrl;
        // Quem ainda não manda "atributos" (versões antigas da tela) não apaga o que já estava cadastrado.
        if (request.Atributos is not null)
            produto.AtributosJson = atributosJson;
        // "Tirar do cardápio" no salão: some da vitrine sem apagar o histórico de vendas.
        if (request.Ativo is { } ativo)
            produto.Ativo = ativo;

        if (!await SalvarSemCodigoRepetidoAsync())
            return CodigoEmUsoGenerico();

        return Ok(new { produto.Id, produto.Nome, produto.Estoque, produto.CodigoBarras });
    }

    // Leitor (câmera, USB ou digitado): acha o produto da empresa por esse código.
    // 404 com mensagem clara quando não tem, para a tela oferecer o cadastro com o código já preenchido.
    [HttpGet("por-codigo/{codigo}")]
    public async Task<IActionResult> BuscarPorCodigo(int empresaId, string codigo)
    {
        // Venda e Comandas também leem código; basta a empresa ter um dos três módulos.
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos)
            ?? await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Vendas)
            ?? await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (empresaAutorizada is null)
            return Forbid();

        var normalizado = CodigoDeBarras.Normalizar(codigo);
        if (normalizado is null || CodigoDeBarras.Validar(normalizado) is not null)
            return BadRequest(new { mensagem = "Esse código não parece um código de barras." });

        var p = await Context.Produtos.AsNoTracking().FirstOrDefaultAsync(x => x.CodigoBarras == normalizado);
        if (p is null)
            return NotFound(new { mensagem = "Nenhum produto com esse código.", codigoBarras = normalizado });

        return Ok(new { p.Id, p.Nome, p.Preco, p.Estoque, p.Ativo, p.CodigoBarras });
    }

    private Task<Produto?> ProdutoComCodigoAsync(string? codigo, int? ignorarId) =>
        codigo is null
            ? Task.FromResult<Produto?>(null)
            : Context.Produtos.AsNoTracking().FirstOrDefaultAsync(p => p.CodigoBarras == codigo && p.Id != ignorarId);

    private ConflictObjectResult CodigoEmUso(string codigo, Produto dono) =>
        Conflict(new { mensagem = $"O código {codigo} já está no produto \"{dono.Nome}\".", produtoId = dono.Id });

    private ConflictObjectResult CodigoEmUsoGenerico() =>
        Conflict(new { mensagem = "Esse código de barras já está em outro produto." });

    // Dois celulares cadastrando o mesmo código no mesmo segundo: o índice único do banco segura o segundo.
    private async Task<bool> SalvarSemCodigoRepetidoAsync()
    {
        try
        {
            await Context.SaveChangesAsync();
            return true;
        }
        catch (DbUpdateException e) when (e.InnerException?.Message.Contains("CodigoBarras", StringComparison.OrdinalIgnoreCase) == true)
        {
            return false;
        }
    }

    // Gera (ou reaproveita) o token opaco do link público da Story — o produtoId
    // nunca é exposto, só esse token aleatório de 192 bits.
    [HttpPost("{produtoId:int}/link-story")]
    public async Task<IActionResult> GerarLinkStory(int empresaId, int produtoId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos);
        if (empresaAutorizada is null)
            return Forbid();

        var produto = await Context.Produtos.FirstOrDefaultAsync(p => p.Id == produtoId);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });

        if (produto.LinkStoryToken is null)
            produto.LinkStoryToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();
        produto.LinkStoryAtivo = true;

        await Context.SaveChangesAsync();

        return Ok(new { produto.LinkStoryToken, produto.LinkStoryAtivo });
    }

    [HttpPut("{produtoId:int}/link-story")]
    public async Task<IActionResult> AtualizarLinkStory(int empresaId, int produtoId, AtivarLinkStoryRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos);
        if (empresaAutorizada is null)
            return Forbid();

        var produto = await Context.Produtos.FirstOrDefaultAsync(p => p.Id == produtoId);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });

        produto.LinkStoryAtivo = request.Ativo;
        await Context.SaveChangesAsync();

        return Ok(new { produto.LinkStoryToken, produto.LinkStoryAtivo });
    }
}
