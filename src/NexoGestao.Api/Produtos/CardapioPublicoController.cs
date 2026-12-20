using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Produtos;

// "Na geladeira": o que o salão vende além dos serviços (bebidas, salgados...), para a página pública de agendar.
// Só leitura e só o que pode aparecer: nome, preço, foto e categoria. NUNCA custo nem estoque exato.
// Só existe para quem tem Agenda E Produtos (um salão que ligou a geladeira); uma loja comum não ganha vitrine aqui.
[ApiController]
[Route("api/publico/empresas/{empresaId:int}/cardapio")]
[EnableRateLimiting("publico-leitura")]
public class CardapioPublicoController : ControllerBase
{
    private readonly AppDbContext Context;

    public CardapioPublicoController(AppDbContext context)
    {
        Context = context;
    }

    [HttpGet]
    public async Task<IActionResult> Listar(int empresaId)
    {
        var modulos = await Context.Empresas.AsNoTracking()
            .Where(e => e.Id == empresaId)
            .Select(e => new
            {
                Existe = true,
                Salao = e.TipoNegocio == TipoNegocio.Beleza,
                TemConfiguracao = e.Modulos.Any(),
                Agenda = e.Modulos.Any(m => m.Modulo == Modulo.Agenda && m.Habilitado),
                Produtos = e.Modulos.Any(m => m.Modulo == Modulo.Produtos && m.Habilitado),
            })
            .FirstOrDefaultAsync();

        if (modulos is null)
            return NotFound(new { mensagem = "Empresa não encontrada." });
        var liberado = !modulos.TemConfiguracao || (modulos.Agenda && modulos.Produtos);
        if (!liberado)
            return Ok(Array.Empty<object>()); // sem geladeira: a página só não mostra a seção

        Context.EmpresaAtualId = empresaId;
        // Salão: o cardápio é de comidas e bebidas e não controla estoque. Outros: só o que tem em estoque.
        var consulta = Context.Produtos.AsNoTracking().Where(p => p.Ativo);
        consulta = modulos.Salao
            ? consulta.Where(p => CardapioDoSalao.Categorias.Contains(p.Categoria!))
            : consulta.Where(p => p.Estoque > 0);
        var itens = await consulta
            .OrderBy(p => p.Categoria).ThenBy(p => p.Nome)
            .Take(100)
            .Select(p => new { p.Id, p.Nome, p.Preco, p.Categoria, p.FotoUrl })
            .ToListAsync();

        Response.Headers.CacheControl = "public, max-age=30, stale-while-revalidate=300";
        return Ok(itens);
    }
}

public static class CardapioDoSalao
{
    public const string Comida = "Comida";
    public const string Bebida = "Bebida";
    // Aceita o plural e a primeira letra minúscula, que já existem em cadastros antigos.
    public static readonly string[] Categorias = { "Comida", "Comidas", "comida", "comidas", "Bebida", "Bebidas", "bebida", "bebidas" };
}
