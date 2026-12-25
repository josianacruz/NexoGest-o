using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Deposito;

// Entrada de mercadoria: quantas unidades (ou embalagens fechadas: garrafas, sacos) chegaram.
public record EntradaDepositoRequest(int ProdutoId, int Quantidade, string? Fornecedor = null, string? NotaFiscal = null, string? Observacao = null, string? Chave = null);
// Saída de mercadoria: unidades/embalagens e, em ml/g, o que saiu da aberta (ex.: 350 ml de uma garrafa que quebrou).
public record SaidaDepositoRequest(int ProdutoId, int Quantidade, string? MotivoTipo, string? Destino = null, string? Motivo = null, int Fracao = 0, string? Chave = null, bool? AutorizarSemEstoque = null);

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

    private static string? Limpo(string? texto, int max) =>
        string.IsNullOrWhiteSpace(texto) ? null : Campos.Limpar(texto) is { Length: > 0 } t ? t[..Math.Min(t.Length, max)] : null;

    private static bool ChaveValida(string? chave) => chave is { Length: >= 8 and <= 64 } && chave.All(c => char.IsLetterOrDigit(c) || c == '-');

    // Mesmo envio repetido: devolve o que já foi lançado, sem lançar de novo.
    private async Task<IActionResult?> JaLancadoAsync(int empresaId, string? chave)
    {
        if (!ChaveValida(chave)) return null;
        var feito = await Context.MovimentacoesEstoque.AsNoTracking()
            .Where(m => m.EmpresaId == empresaId && m.ChaveEnvio == chave)
            .Select(m => new { m.Id, m.ProdutoId, m.Quantidade, m.Unidade, m.SaldoDepois })
            .FirstOrDefaultAsync();
        return feito is null ? null : Ok(new { feito.Id, feito.ProdutoId, feito.Quantidade, feito.Unidade, Saldo = feito.SaldoDepois, repetido = true });
    }

    // Entrada de mercadoria: soma no estoque e grava no kardex com fornecedor, nota, quem recebeu e quando.
    [HttpPost("entradas")]
    public async Task<IActionResult> Entrada(int empresaId, EntradaDepositoRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        if (empresaAutorizada is null)
            return Forbid();
        if (request.Quantidade < 1 || Campos.Quantidade(request.Quantidade, "a quantidade") is not null)
            return BadRequest(new { mensagem = "Informe quantas unidades chegaram (pelo menos 1)." });
        if (await JaLancadoAsync(empresaAutorizada.Value, request.Chave) is { } repetido)
            return repetido;

        await using var transacao = Context.Database.IsRelational() ? await Context.Database.BeginTransactionAsync() : null;
        var produto = await Kardex.TravarAsync(Context, request.ProdutoId);
        if (produto is null || produto.EmpresaId != empresaAutorizada.Value || produto.Excluido)
            return NotFound(new { mensagem = "Produto não encontrado." });
        if (produto.EhCombo)
            return BadRequest(new { mensagem = "Copão e combo não têm estoque próprio. Lance a entrada nos insumos dele (whisky, copo, gelo...)." });

        var antes = Kardex.Saldo(produto);
        produto.Estoque += request.Quantidade;
        await Kardex.GravarEstoqueAsync(Context, produto);
        var mov = new MovimentacaoEstoque
        {
            EmpresaId = produto.EmpresaId,
            ProdutoId = produto.Id,
            Tipo = TiposMovimentacao.Compra,
            Quantidade = Kardex.Saldo(produto) - antes,
            Unidade = Kardex.Unidade(produto),
            SaldoDepois = Kardex.Saldo(produto),
            UsuarioId = UsuarioId,
            Fornecedor = Limpo(request.Fornecedor, MovimentacaoEstoque.MaxFornecedor),
            NotaFiscal = Limpo(request.NotaFiscal, MovimentacaoEstoque.MaxNotaFiscal),
            Motivo = Limpo(request.Observacao, MovimentacaoEstoque.MaxMotivo),
            ChaveEnvio = ChaveValida(request.Chave) ? request.Chave : null,
        };
        Context.MovimentacoesEstoque.Add(mov);
        try
        {
            await Context.SaveChangesAsync();
        }
        catch (DbUpdateException) when (mov.ChaveEnvio is not null)
        {
            // Dois envios iguais ao mesmo tempo: o segundo bate na chave única e nada é somado de novo.
            if (transacao is not null) await transacao.RollbackAsync();
            Context.ChangeTracker.Clear();
            return await JaLancadoAsync(empresaAutorizada.Value, request.Chave) ?? Conflict(new { mensagem = "Essa entrada já foi lançada." });
        }
        if (transacao is not null) await transacao.CommitAsync();
        return Ok(new { mov.Id, mov.ProdutoId, mov.Quantidade, mov.Unidade, Saldo = mov.SaldoDepois, TextoSaldo = Kardex.TextoSaldo(produto) });
    }

    // Saída de mercadoria: tira do estoque com o motivo (perda, avaria, consumo, vencido, outro) e para onde foi.
    // Não deixa o estoque ficar negativo, a não ser que a dona ou a gerente confirme.
    [HttpPost("saidas")]
    public async Task<IActionResult> Saida(int empresaId, SaidaDepositoRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        if (empresaAutorizada is null)
            return Forbid();
        if (request.Quantidade < 0 || request.Fracao < 0 || (request.Quantidade == 0 && request.Fracao == 0)
            || Campos.Quantidade(request.Quantidade, "a quantidade") is not null || request.Fracao > 100000)
            return BadRequest(new { mensagem = "Informe quanto saiu (pelo menos 1)." });
        var tipo = request.MotivoTipo?.Trim().ToLowerInvariant();
        if (tipo is null || !MotivosDeSaida.Todos.Contains(tipo))
            return BadRequest(new { mensagem = "Escolha o motivo da saída: perda, avaria, consumo, vencido ou outro." });
        var motivo = Limpo(request.Motivo, MovimentacaoEstoque.MaxMotivo);
        if (tipo == MotivosDeSaida.Outro && motivo is null)
            return BadRequest(new { mensagem = "Escreva o motivo da saída." });
        if (await JaLancadoAsync(empresaAutorizada.Value, request.Chave) is { } repetido)
            return repetido;

        await using var transacao = Context.Database.IsRelational() ? await Context.Database.BeginTransactionAsync() : null;
        var produto = await Kardex.TravarAsync(Context, request.ProdutoId);
        if (produto is null || produto.EmpresaId != empresaAutorizada.Value || produto.Excluido)
            return NotFound(new { mensagem = "Produto não encontrado." });
        if (produto.EhCombo)
            return BadRequest(new { mensagem = "Copão e combo não têm estoque próprio. Lance a saída nos insumos dele." });
        if (!Kardex.EmFracao(produto) && request.Fracao > 0)
            return BadRequest(new { mensagem = "Esse produto é contado por unidade." });

        var antes = Kardex.Saldo(produto);
        var sai = Kardex.EmFracao(produto) ? request.Quantidade * (decimal)produto.ConteudoMl + request.Fracao : request.Quantidade;
        if (antes - sai < 0 && !(PodeAutorizar(PapelAtual) && request.AutorizarSemEstoque == true))
            return Conflict(new
            {
                mensagem = PodeAutorizar(PapelAtual)
                    ? $"Só tem {Kardex.TextoSaldo(produto)} de {produto.Nome}. Para tirar mesmo assim, confirme."
                    : $"Só tem {Kardex.TextoSaldo(produto)} de {produto.Nome}. Só a dona ou a gerente pode deixar o estoque negativo.",
                faltaEstoque = true,
                podeAutorizar = PodeAutorizar(PapelAtual),
            });

        if (Kardex.EmFracao(produto))
            Combos.BaixarMl(produto, (int)sai);
        else
            produto.Estoque -= request.Quantidade;
        await Kardex.GravarEstoqueAsync(Context, produto);
        var mov = new MovimentacaoEstoque
        {
            EmpresaId = produto.EmpresaId,
            ProdutoId = produto.Id,
            Tipo = TiposMovimentacao.Saida,
            Quantidade = Kardex.Saldo(produto) - antes,
            Unidade = Kardex.Unidade(produto),
            SaldoDepois = Kardex.Saldo(produto),
            UsuarioId = UsuarioId,
            MotivoTipo = tipo,
            Motivo = motivo,
            Destino = Limpo(request.Destino, MovimentacaoEstoque.MaxDestino),
            ChaveEnvio = ChaveValida(request.Chave) ? request.Chave : null,
        };
        Context.MovimentacoesEstoque.Add(mov);
        try
        {
            await Context.SaveChangesAsync();
        }
        catch (DbUpdateException) when (mov.ChaveEnvio is not null)
        {
            if (transacao is not null) await transacao.RollbackAsync();
            Context.ChangeTracker.Clear();
            return await JaLancadoAsync(empresaAutorizada.Value, request.Chave) ?? Conflict(new { mensagem = "Essa saída já foi lançada." });
        }
        if (transacao is not null) await transacao.CommitAsync();
        return Ok(new { mov.Id, mov.ProdutoId, mov.Quantidade, mov.Unidade, Saldo = mov.SaldoDepois, TextoSaldo = Kardex.TextoSaldo(produto) });
    }

    // Últimas entradas e saídas do depósito (sem as vendas), com quem lançou. Padrão: últimos 30 dias.
    [HttpGet("movimentos")]
    public async Task<IActionResult> Movimentos(int empresaId, [FromQuery] int dias = 30)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        if (empresaAutorizada is null)
            return Forbid();
        var esconderSaldo = !PodeAutorizar(PapelAtual) && await InventariosController.EmContagemAsync(Context, empresaAutorizada.Value);
        var desde = DateTime.UtcNow.AddDays(-Math.Clamp(dias, 1, 366));
        var linhas = await Context.MovimentacoesEstoque.AsNoTracking()
            .Where(m => m.Data >= desde && (m.Tipo == TiposMovimentacao.Compra || m.Tipo == TiposMovimentacao.Saida))
            .OrderByDescending(m => m.Data).ThenByDescending(m => m.Id)
            .Take(200)
            .Select(m => new { m.Id, m.Data, m.Tipo, m.ProdutoId, ProdutoNome = m.Produto.Nome, m.Quantidade, m.Unidade, m.SaldoDepois, m.Fornecedor, m.NotaFiscal, m.Destino, m.MotivoTipo, m.Motivo, m.UsuarioId })
            .ToListAsync();
        var ids = linhas.Where(l => l.UsuarioId != null).Select(l => l.UsuarioId!).Distinct().ToList();
        var nomes = await Context.Users.AsNoTracking().Where(u => ids.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.UserName ?? u.Email ?? "");
        var fornecedores = await Context.MovimentacoesEstoque.AsNoTracking()
            .Where(m => m.Fornecedor != null)
            .GroupBy(m => m.Fornecedor!)
            .OrderByDescending(g => g.Max(m => m.Data))
            .Select(g => g.Key)
            .Take(20)
            .ToListAsync();
        return Ok(new
        {
            linhas = linhas.Select(l => new
            {
                l.Id, l.Data, l.Tipo, l.ProdutoId, l.ProdutoNome, l.Quantidade, l.Unidade,
                SaldoDepois = esconderSaldo ? (decimal?)null : l.SaldoDepois,
                l.Fornecedor, l.NotaFiscal, l.Destino, l.MotivoTipo, l.Motivo,
                Responsavel = l.UsuarioId is { } u && nomes.TryGetValue(u, out var n) ? n : null,
            }),
            fornecedores,
        });
    }

    [HttpGet("estoque")]
    public async Task<IActionResult> EstoqueAtual(int empresaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        if (empresaAutorizada is null)
            return Forbid();

        // Durante a contagem do inventário, quem conta não vê o saldo do sistema (só a dona e a gerente).
        var esconderSaldo = !PodeAutorizar(PapelAtual) && await InventariosController.EmContagemAsync(Context, empresaAutorizada.Value);
        if (esconderSaldo)
        {
            var nomes = await Context.Produtos.AsNoTracking().Where(p => !p.Excluido && !p.EhCombo).OrderBy(p => p.Nome)
                .Select(p => new { p.Id, p.Nome, Codigo = p.CodigoBarras, p.Categoria, p.Ativo, p.ConteudoMl, p.UnidadeMedida }).ToListAsync();
            return Ok(nomes.Select(p => new
            {
                p.Id, p.Nome, p.Codigo, p.Categoria, p.Ativo, p.ConteudoMl,
                Unidade = p.ConteudoMl <= 0 ? UnidadesMedida.Unidade : p.UnidadeMedida == UnidadesMedida.Grama ? UnidadesMedida.Grama : UnidadesMedida.Ml,
                SaldoEscondido = true,
            }));
        }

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
