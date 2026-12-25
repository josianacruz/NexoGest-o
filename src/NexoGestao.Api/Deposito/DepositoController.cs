using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Deposito;

// Módulo Depósito (etapa 1): a loja liga o módulo e vê o estoque atual de cada produto, na unidade dele.
// Entradas, saídas e o inventário do mês gravam no mesmo histórico de estoque (MovimentacoesEstoque).
// Quem entra: Dono, Gerente e Atendente. Caixa e Cozinha não (a trava fica em TenantControllerBase).
[ApiController]
[Route("api/empresas/{empresaId:int}/deposito")]
[Authorize]
public class DepositoController : TenantControllerBase
{
    public DepositoController(AppDbContext context) : base(context) { }

    // A loja tem o Depósito ligado? (é de ligação explícita: sem a linha ligada, não vale)
    public static Task<bool> LigadoAsync(AppDbContext context, int empresaId) =>
        context.ModulosEmpresa.AsNoTracking().AnyAsync(m => m.EmpresaId == empresaId && m.Modulo == Modulo.Deposito && m.Habilitado);

    // Papéis que podem autorizar vender sem estoque e aprovar ajustes.
    public static bool PodeAutorizar(PapelUsuario papel) => papel is PapelUsuario.Dono or PapelUsuario.Gerente;

    [HttpGet("estoque")]
    public async Task<IActionResult> EstoqueAtual(int empresaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        if (empresaAutorizada is null)
            return Forbid();

        // Combo e copão não têm estoque próprio (o estoque é dos insumos): ficam fora da lista do depósito.
        var produtos = await Context.Produtos.AsNoTracking()
            .Where(p => !p.Excluido && !p.EhCombo)
            .OrderBy(p => p.Nome)
            .ToListAsync();

        return Ok(produtos.Select(p => new
        {
            p.Id,
            p.Nome,
            Codigo = p.CodigoBarras,
            p.Categoria,
            Unidade = Kardex.Unidade(p),
            p.ConteudoMl,
            p.Estoque,
            p.EstoqueMl,
            Saldo = Kardex.Saldo(p),
            TextoSaldo = Kardex.TextoSaldo(p),
            p.EstoqueMinimo,
            p.Ativo,
            EstoqueBaixo = p.EstoqueMinimo > 0 && (Kardex.EmFracao(p)
                ? Combos.MlDisponivel(p) <= p.EstoqueMinimo * (decimal)p.ConteudoMl
                : p.Estoque <= p.EstoqueMinimo),
            Negativo = Kardex.Saldo(p) < 0,
        }));
    }
}
