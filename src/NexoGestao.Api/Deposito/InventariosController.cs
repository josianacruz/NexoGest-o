using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Deposito;

public record AbrirInventarioRequest(string? Referencia = null);
public record ContagemItemRequest(int ItemId, decimal? Contagem);
public record ContagemRequest(List<ContagemItemRequest> Itens);
public record JustificativaItemRequest(int ItemId, string? Justificativa);
public record JustificativasRequest(List<JustificativaItemRequest> Itens);

// Inventário mensal do Depósito (balanço). Passo a passo:
// 1. Dona ou gerente abre o mês: o sistema guarda o saldo de cada produto naquele momento (data de corte).
// 2. A equipe conta pela folha, que só tem produto, unidade e o campo em branco: nunca o saldo do sistema.
// 3. Enviada a contagem, dona/gerente vê as diferenças e escreve a justificativa de cada uma.
// 4. Enviado para aprovação, dona/gerente aprova: só então o estoque é ajustado (só a diferença, então as vendas
//    feitas durante a contagem não se perdem), cada ajuste no kardex. Fechado, não muda mais.
[ApiController]
[Route("api/empresas/{empresaId:int}/deposito/inventarios")]
[Authorize]
public class InventariosController : TenantControllerBase
{
    public InventariosController(AppDbContext context) : base(context) { }

    private static readonly StatusInventario[] Abertos = { StatusInventario.Contagem, StatusInventario.Conferencia, StatusInventario.AguardandoAprovacao };

    // A loja está contando agora? (para esconder o saldo de quem conta nas telas do Depósito)
    public static Task<bool> EmContagemAsync(AppDbContext context, int empresaId) =>
        context.Inventarios.IgnoreQueryFilters().AsNoTracking().AnyAsync(i => i.EmpresaId == empresaId && i.Status == StatusInventario.Contagem);

    private async Task<int?> AutorizarAsync(int empresaId) => await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
    private bool Responsavel => DepositoController.PodeAutorizar(PapelAtual);

    private static IActionResult Recusa(string mensagem) => new BadRequestObjectResult(new { mensagem });

    [HttpGet]
    public async Task<IActionResult> Listar(int empresaId)
    {
        if (await AutorizarAsync(empresaId) is null)
            return Forbid();
        var lista = await Context.Inventarios.AsNoTracking()
            .OrderByDescending(i => i.AbertoEm)
            .Take(36)
            .Select(i => new
            {
                i.Id, i.Referencia, i.DataCorte, Status = i.Status.ToString(), i.AbertoEm, i.AprovadoEm,
                Itens = i.Itens.Count,
                Contados = i.Itens.Count(x => x.Contagem != null),
            })
            .ToListAsync();
        return Ok(new { podeAdministrar = Responsavel, inventarios = lista });
    }

    // Abrir o inventário do mês: data de corte = agora; guarda o saldo de cada produto (sem combos e sem os excluídos).
    [HttpPost]
    public async Task<IActionResult> Abrir(int empresaId, AbrirInventarioRequest request)
    {
        var empresa = await AutorizarAsync(empresaId);
        if (empresa is null)
            return Forbid();
        if (!Responsavel)
            return StatusCode(403, new { mensagem = "Só a dona ou a gerente abre o inventário." });

        var agoraBr = DateTime.UtcNow.AddHours(-3);
        var referencia = string.IsNullOrWhiteSpace(request.Referencia) ? $"{agoraBr:yyyy-MM}" : request.Referencia.Trim();
        if (!Regex.IsMatch(referencia, @"^20\d{2}-(0[1-9]|1[0-2])$"))
            return Recusa("O mês do inventário vai no formato 2026-12.");

        await using var transacao = Context.Database.IsRelational() ? await Context.Database.BeginTransactionAsync() : null;
        if (await Context.Inventarios.AnyAsync(i => Abertos.Contains(i.Status)))
            return Conflict(new { mensagem = "Já tem um inventário aberto. Termine ou cancele ele antes de abrir outro." });

        var produtos = await Context.Produtos.AsNoTracking()
            .Where(p => !p.Excluido && !p.EhCombo && p.Ativo)
            .OrderBy(p => p.Categoria).ThenBy(p => p.Nome)
            .ToListAsync();
        if (produtos.Count == 0)
            return Recusa("Não tem produto para contar.");

        var inventario = new Inventario
        {
            EmpresaId = empresa.Value,
            Referencia = referencia,
            DataCorte = DateTime.UtcNow,
            AbertoPor = UsuarioId,
            Itens = produtos.Select(p => new ItemInventario
            {
                EmpresaId = empresa.Value,
                ProdutoId = p.Id,
                NomeProduto = p.Nome.Length > 120 ? p.Nome[..120] : p.Nome,
                Unidade = Kardex.Unidade(p),
                ConteudoEmbalagem = Kardex.EmFracao(p) ? p.ConteudoMl : 0,
                SaldoSistema = Kardex.Saldo(p),
                CustoUnitario = Kardex.EmFracao(p) ? Combos.CustoPorMl(p.Custo, p.ConteudoMl) : p.Custo,
            }).ToList(),
        };
        Context.Inventarios.Add(inventario);
        try
        {
            await Context.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            // Dois toques em "Abrir" ao mesmo tempo: o índice só deixa um aberto por loja.
            return Conflict(new { mensagem = "Já tem um inventário aberto. Termine ou cancele ele antes de abrir outro." });
        }
        if (transacao is not null) await transacao.CommitAsync();
        return Ok(new { inventario.Id, inventario.Referencia, Status = inventario.Status.ToString(), Itens = inventario.Itens.Count });
    }

    // Folha de contagem: só produto, unidade e o que já foi contado. NUNCA o saldo do sistema nem valores.
    [HttpGet("{inventarioId:int}/folha")]
    public async Task<IActionResult> Folha(int empresaId, int inventarioId)
    {
        if (await AutorizarAsync(empresaId) is null)
            return Forbid();
        var inv = await Context.Inventarios.AsNoTracking().FirstOrDefaultAsync(i => i.Id == inventarioId);
        if (inv is null)
            return NotFound(new { mensagem = "Inventário não encontrado." });
        var itens = await Context.ItensInventario.AsNoTracking()
            .Where(i => i.InventarioId == inventarioId)
            .OrderBy(i => i.Id)
            .Select(i => new { i.Id, Produto = i.NomeProduto, i.Unidade, i.ConteudoEmbalagem, i.Contagem })
            .ToListAsync();
        return Ok(new { inv.Id, inv.Referencia, Status = inv.Status.ToString(), inv.DataCorte, podeAdministrar = Responsavel, itens });
    }

    // Grava a contagem (pode mandar aos poucos). Só enquanto está na contagem.
    [HttpPut("{inventarioId:int}/contagem")]
    public async Task<IActionResult> Contar(int empresaId, int inventarioId, ContagemRequest request)
    {
        if (await AutorizarAsync(empresaId) is null)
            return Forbid();
        if (request.Itens is null || request.Itens.Count == 0 || request.Itens.Count > 2000)
            return Recusa("Mande pelo menos um produto contado.");
        if (request.Itens.Any(i => i.Contagem is < 0 or > 100_000_000))
            return Recusa("A contagem não pode ser negativa nem tão grande.");

        await using var transacao = Context.Database.IsRelational() ? await Context.Database.BeginTransactionAsync() : null;
        var inv = await Context.Inventarios.Include(i => i.Itens).FirstOrDefaultAsync(i => i.Id == inventarioId);
        if (inv is null)
            return NotFound(new { mensagem = "Inventário não encontrado." });
        if (inv.Status != StatusInventario.Contagem)
            return Conflict(new { mensagem = "A contagem desse inventário já foi enviada." });
        var porId = inv.Itens.ToDictionary(i => i.Id);
        foreach (var c in request.Itens)
        {
            if (!porId.TryGetValue(c.ItemId, out var item))
                return Recusa("Um dos produtos não é deste inventário.");
            item.Contagem = c.Contagem is { } v ? Math.Round(v, 2) : null;
            item.ContadoPor = c.Contagem is null ? null : UsuarioId;
            item.ContadoEm = c.Contagem is null ? null : DateTime.UtcNow;
        }
        await Context.SaveChangesAsync();
        if (transacao is not null) await transacao.CommitAsync();
        return Ok(new { contados = inv.Itens.Count(i => i.Contagem != null), total = inv.Itens.Count });
    }

    // Enviar a contagem: precisa de todos os produtos contados (o que não tem, conta 0).
    [HttpPost("{inventarioId:int}/enviar-contagem")]
    public async Task<IActionResult> EnviarContagem(int empresaId, int inventarioId)
    {
        if (await AutorizarAsync(empresaId) is null)
            return Forbid();
        var inv = await Context.Inventarios.Include(i => i.Itens).FirstOrDefaultAsync(i => i.Id == inventarioId);
        if (inv is null)
            return NotFound(new { mensagem = "Inventário não encontrado." });
        if (inv.Status != StatusInventario.Contagem)
            return Conflict(new { mensagem = "A contagem desse inventário já foi enviada." });
        var faltam = inv.Itens.Where(i => i.Contagem is null).Select(i => i.NomeProduto).ToList();
        if (faltam.Count > 0)
            return Recusa($"Faltam {faltam.Count} produto(s) para contar: {string.Join(", ", faltam.Take(5))}{(faltam.Count > 5 ? "..." : "")}. O que não tem, conte 0.");
        inv.Status = StatusInventario.Conferencia;
        inv.ContagemEnviadaPor = UsuarioId;
        inv.ContagemEnviadaEm = DateTime.UtcNow;
        await Context.SaveChangesAsync();
        return Ok(new { inv.Id, Status = inv.Status.ToString(), divergencias = inv.Itens.Count(i => i.Diferenca != 0) });
    }

    // Recontar: dona/gerente devolve para a contagem (antes de aprovar).
    [HttpPost("{inventarioId:int}/recontar")]
    public async Task<IActionResult> Recontar(int empresaId, int inventarioId)
    {
        if (await AutorizarAsync(empresaId) is null)
            return Forbid();
        if (!Responsavel)
            return StatusCode(403, new { mensagem = "Só a dona ou a gerente devolve para recontar." });
        var inv = await Context.Inventarios.FirstOrDefaultAsync(i => i.Id == inventarioId);
        if (inv is null)
            return NotFound(new { mensagem = "Inventário não encontrado." });
        if (inv.Status is not (StatusInventario.Conferencia or StatusInventario.AguardandoAprovacao))
            return Conflict(new { mensagem = "Esse inventário não está esperando conferência." });
        inv.Status = StatusInventario.Contagem;
        await Context.SaveChangesAsync();
        return Ok(new { inv.Id, Status = inv.Status.ToString() });
    }

    // Relatório gerencial: saldo do sistema, contagem, diferença, valor, justificativa e quem fez cada passo.
    // Só dona e gerente (quem conta não vê o saldo).
    [HttpGet("{inventarioId:int}/relatorio")]
    public async Task<IActionResult> Relatorio(int empresaId, int inventarioId)
    {
        if (await AutorizarAsync(empresaId) is null)
            return Forbid();
        if (!Responsavel)
            return StatusCode(403, new { mensagem = "Só a dona ou a gerente vê o relatório do inventário." });
        var inv = await Context.Inventarios.AsNoTracking().FirstOrDefaultAsync(i => i.Id == inventarioId);
        if (inv is null)
            return NotFound(new { mensagem = "Inventário não encontrado." });
        var itens = await Context.ItensInventario.AsNoTracking().Where(i => i.InventarioId == inventarioId).OrderBy(i => i.Id).ToListAsync();
        var ids = itens.Select(i => i.ContadoPor).Append(inv.AbertoPor).Append(inv.ContagemEnviadaPor).Append(inv.EnviadoParaAprovacaoPor).Append(inv.AprovadoPor)
            .Where(u => u != null).Select(u => u!).Distinct().ToList();
        var nomes = await Context.Users.AsNoTracking().Where(u => ids.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.UserName ?? u.Email ?? "");
        string? Nome(string? id) => id is not null && nomes.TryGetValue(id, out var n) ? n : null;

        var linhas = itens.Select(i => new
        {
            i.Id, Produto = i.NomeProduto, i.Unidade, i.ConteudoEmbalagem, i.SaldoSistema, i.Contagem, i.Diferenca,
            Valor = i.Diferenca is { } d ? Math.Round(d * i.CustoUnitario, 2) : (decimal?)null,
            i.Justificativa, i.AjusteAplicado, ContadoPor = Nome(i.ContadoPor), i.ContadoEm,
        }).ToList();
        return Ok(new
        {
            inv.Id, inv.Referencia, Status = inv.Status.ToString(), inv.DataCorte,
            AbertoPor = Nome(inv.AbertoPor), inv.AbertoEm,
            ContagemEnviadaPor = Nome(inv.ContagemEnviadaPor), inv.ContagemEnviadaEm,
            EnviadoParaAprovacaoPor = Nome(inv.EnviadoParaAprovacaoPor), inv.EnviadoParaAprovacaoEm,
            AprovadoPor = Nome(inv.AprovadoPor), inv.AprovadoEm,
            divergencias = linhas.Count(l => l.Diferenca is not null and not 0),
            sobras = linhas.Where(l => l.Diferenca > 0).Sum(l => l.Valor ?? 0),
            faltas = linhas.Where(l => l.Diferenca < 0).Sum(l => l.Valor ?? 0),
            itens = linhas,
        });
    }

    // Justificativas das diferenças (dona/gerente, na conferência).
    [HttpPut("{inventarioId:int}/justificativas")]
    public async Task<IActionResult> Justificar(int empresaId, int inventarioId, JustificativasRequest request)
    {
        if (await AutorizarAsync(empresaId) is null)
            return Forbid();
        if (!Responsavel)
            return StatusCode(403, new { mensagem = "Só a dona ou a gerente justifica as diferenças." });
        if (request.Itens is null || request.Itens.Count == 0)
            return Recusa("Mande pelo menos uma justificativa.");
        if (request.Itens.Any(i => i.Justificativa is { Length: > ItemInventario.MaxJustificativa }))
            return Recusa($"Cada justificativa pode ter até {ItemInventario.MaxJustificativa} letras.");
        var inv = await Context.Inventarios.Include(i => i.Itens).FirstOrDefaultAsync(i => i.Id == inventarioId);
        if (inv is null)
            return NotFound(new { mensagem = "Inventário não encontrado." });
        if (inv.Status != StatusInventario.Conferencia)
            return Conflict(new { mensagem = "As justificativas só mudam na conferência, antes de enviar para aprovação." });
        var porId = inv.Itens.ToDictionary(i => i.Id);
        foreach (var j in request.Itens)
        {
            if (!porId.TryGetValue(j.ItemId, out var item))
                return Recusa("Um dos produtos não é deste inventário.");
            item.Justificativa = string.IsNullOrWhiteSpace(j.Justificativa) ? null : Campos.Limpar(j.Justificativa);
        }
        await Context.SaveChangesAsync();
        return Ok(new { semJustificativa = inv.Itens.Count(i => i.Diferenca != 0 && i.Justificativa is null) });
    }

    // Enviar para aprovação: toda diferença precisa de justificativa.
    [HttpPost("{inventarioId:int}/enviar-aprovacao")]
    public async Task<IActionResult> EnviarParaAprovacao(int empresaId, int inventarioId)
    {
        if (await AutorizarAsync(empresaId) is null)
            return Forbid();
        if (!Responsavel)
            return StatusCode(403, new { mensagem = "Só a dona ou a gerente envia para aprovação." });
        var inv = await Context.Inventarios.Include(i => i.Itens).FirstOrDefaultAsync(i => i.Id == inventarioId);
        if (inv is null)
            return NotFound(new { mensagem = "Inventário não encontrado." });
        if (inv.Status != StatusInventario.Conferencia)
            return Conflict(new { mensagem = "Esse inventário não está na conferência." });
        var sem = inv.Itens.Where(i => i.Diferenca != 0 && i.Justificativa is null).Select(i => i.NomeProduto).ToList();
        if (sem.Count > 0)
            return Recusa($"Falta justificar a diferença de: {string.Join(", ", sem.Take(5))}{(sem.Count > 5 ? "..." : "")}.");
        inv.Status = StatusInventario.AguardandoAprovacao;
        inv.EnviadoParaAprovacaoPor = UsuarioId;
        inv.EnviadoParaAprovacaoEm = DateTime.UtcNow;
        await Context.SaveChangesAsync();
        return Ok(new { inv.Id, Status = inv.Status.ToString() });
    }

    // Aprovar: ajusta o estoque de cada diferença (somando só a diferença ao saldo de agora) e fecha.
    [HttpPost("{inventarioId:int}/aprovar")]
    public async Task<IActionResult> Aprovar(int empresaId, int inventarioId)
    {
        if (await AutorizarAsync(empresaId) is null)
            return Forbid();
        if (!Responsavel)
            return StatusCode(403, new { mensagem = "Só a dona ou a gerente aprova o inventário." });

        await using var transacao = Context.Database.IsRelational() ? await Context.Database.BeginTransactionAsync() : null;
        // Trava o inventário: dois toques em "Aprovar" não ajustam o estoque duas vezes.
        if (Context.Database.IsRelational())
            await Context.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM \"Inventarios\" WHERE \"Id\" = {inventarioId} FOR UPDATE");
        var inv = await Context.Inventarios.Include(i => i.Itens).FirstOrDefaultAsync(i => i.Id == inventarioId);
        if (inv is null)
            return NotFound(new { mensagem = "Inventário não encontrado." });
        if (inv.Status != StatusInventario.AguardandoAprovacao)
            return Conflict(new { mensagem = inv.Status == StatusInventario.Fechado ? "Esse inventário já foi aprovado." : "Esse inventário ainda não foi enviado para aprovação." });

        foreach (var item in inv.Itens.Where(i => i.Diferenca is not null and not 0))
        {
            var produto = await Kardex.TravarAsync(Context, item.ProdutoId);
            if (produto is null) continue;
            var diferenca = item.Diferenca!.Value;
            if (Kardex.EmFracao(produto))
            {
                var resta = Combos.MlDisponivel(produto) + diferenca;
                produto.Estoque = resta <= 0 ? 0 : (int)(resta / produto.ConteudoMl);
                produto.EstoqueMl = resta - produto.Estoque * produto.ConteudoMl;
            }
            else
                produto.Estoque += (int)Math.Round(diferenca);
            await Kardex.GravarEstoqueAsync(Context, produto);
            item.AjusteAplicado = diferenca;
            Context.MovimentacoesEstoque.Add(new MovimentacaoEstoque
            {
                EmpresaId = inv.EmpresaId,
                ProdutoId = produto.Id,
                Tipo = TiposMovimentacao.Conferencia,
                Quantidade = diferenca,
                Unidade = Kardex.Unidade(produto),
                SaldoDepois = Kardex.Saldo(produto),
                UsuarioId = UsuarioId,
                Motivo = $"Inventário {inv.Referencia}: {item.Justificativa}"[..Math.Min(MovimentacaoEstoque.MaxMotivo, $"Inventário {inv.Referencia}: {item.Justificativa}".Length)],
            });
        }
        inv.Status = StatusInventario.Fechado;
        inv.AprovadoPor = UsuarioId;
        inv.AprovadoEm = DateTime.UtcNow;
        await Context.SaveChangesAsync();
        if (transacao is not null) await transacao.CommitAsync();
        return Ok(new { inv.Id, Status = inv.Status.ToString(), ajustes = inv.Itens.Count(i => i.AjusteAplicado is not null) });
    }

    // Cancelar (antes de aprovar): nada é ajustado e o histórico fica.
    [HttpPost("{inventarioId:int}/cancelar")]
    public async Task<IActionResult> Cancelar(int empresaId, int inventarioId)
    {
        if (await AutorizarAsync(empresaId) is null)
            return Forbid();
        if (!Responsavel)
            return StatusCode(403, new { mensagem = "Só a dona ou a gerente cancela o inventário." });
        var inv = await Context.Inventarios.FirstOrDefaultAsync(i => i.Id == inventarioId);
        if (inv is null)
            return NotFound(new { mensagem = "Inventário não encontrado." });
        if (!Abertos.Contains(inv.Status))
            return Conflict(new { mensagem = "Inventário fechado não pode ser cancelado." });
        inv.Status = StatusInventario.Cancelado;
        inv.CanceladoPor = UsuarioId;
        inv.CanceladoEm = DateTime.UtcNow;
        await Context.SaveChangesAsync();
        return Ok(new { inv.Id, Status = inv.Status.ToString() });
    }
}
