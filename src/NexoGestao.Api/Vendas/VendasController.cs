using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Caixas;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Vendas;

// PrecoUnitario: preço combinado com o cliente (ex.: de R$ 15 por R$ 12,50). Nulo = preço do produto.
public record ItemVendaRequest(int ProdutoId, int Quantidade, decimal? PrecoUnitario = null);
public record RegistrarPagamentoRequest(
    decimal Valor,
    FormaPagamentoRecebido FormaPagamento,
    DateTime? DataPagamento = null,
    string? Observacao = null);
public record CriarVendaRequest(
    int? ClienteId,
    string FormaPagamento,
    List<ItemVendaRequest> Itens,
    decimal? ValorRecebido = null,
    int? Parcelas = null,
    DateTime? DataVencimento = null,
    FormaPagamentoRecebido? FormaPagamentoRecebimento = null,
    // Desconto no total da venda, em reais (a tela converte a porcentagem).
    decimal? Desconto = null,
    // Depósito ligado: a dona ou a gerente confirma que vende mesmo sem estoque ("Vender mesmo assim").
    bool? AutorizarSemEstoque = null,
    // Cliente com limite de fiado: a dona ou a gerente confirma que vende passando do limite.
    bool? AutorizarAcimaDoLimite = null);

[ApiController]
[Route("api/empresas/{empresaId:int}/vendas")]
[Authorize]
public class VendasController : TenantControllerBase
{
    public VendasController(AppDbContext context) : base(context) { }

    [HttpPost]
    public async Task<IActionResult> Criar(int empresaId, CriarVendaRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Vendas);
        if (empresaAutorizada is null)
            return Forbid();

        if (await CaixaUtil.BloqueiaVendaAsync(Context, empresaAutorizada.Value))
            return CaixaUtil.RespostaCaixaFechado();

        if (request.Itens is null || request.Itens.Count == 0)
            return BadRequest(new { mensagem = "A venda precisa ter pelo menos um item." });

        if (string.IsNullOrWhiteSpace(request.FormaPagamento))
            return BadRequest(new { mensagem = "Informe a forma de pagamento." });

        if (RegrasDaVenda.ValidarForma(request.FormaPagamento) is { } erroForma)
            return BadRequest(new { mensagem = erroForma });

        if (request.ValorRecebido is < 0)
            return BadRequest(new { mensagem = "O valor recebido não pode ser negativo." });

        if (request.Itens.Any(i => i.Quantidade <= 0))
            return BadRequest(new { mensagem = "A quantidade de cada item deve ser maior que zero." });

        if (request.Itens.Any(i => i.Quantidade > Campos.QuantidadeMaximaPorLinha))
            return BadRequest(new { mensagem = $"Coloque no máximo {Campos.QuantidadeMaximaPorLinha} unidades de cada item." });

        if (request.Desconto > Campos.ValorMaximo || request.ValorRecebido > Campos.ValorMaximo || request.Itens.Any(i => i.PrecoUnitario > Campos.ValorMaximo))
            return BadRequest(new { mensagem = "Um dos valores ficou alto demais. Confira se digitou certo." });

        if (request.Parcelas > 48)
            return BadRequest(new { mensagem = "O crédito pode ter no máximo 48 parcelas." });

        if (request.Itens.Any(i => i.PrecoUnitario is < 0) || request.Desconto is < 0)
            return BadRequest(new { mensagem = "Preço e desconto não podem ser negativos." });

        if (request.FormaPagamento == "Fiado" && request.ClienteId is null)
            return BadRequest(new { mensagem = "Venda fiado precisa estar vinculada a um cliente." });

        if (request.FormaPagamento == "Fiado" && request.DataVencimento is null)
            return BadRequest(new { mensagem = "Informe a data de vencimento da venda fiado." });

        if (request.FormaPagamento == "Crédito" && request.Parcelas is not null && request.Parcelas < 1)
            return BadRequest(new { mensagem = "O número de parcelas deve ser maior que zero." });

        if (request.FormaPagamento == "Fiado" && (request.ValorRecebido ?? 0) > 0 &&
            (request.FormaPagamentoRecebimento is null || !Enum.IsDefined(request.FormaPagamentoRecebimento.Value)))
            return BadRequest(new { mensagem = "Informe a forma de pagamento do valor recebido agora." });

        if (await RegrasDaVenda.ValidarClienteAsync(Context, request.ClienteId) is { } erroCliente)
            return BadRequest(new { mensagem = erroCliente });

        var produtoIds = request.Itens.Select(i => i.ProdutoId).ToList();
        var produtos = await Context.Produtos
            .Where(p => produtoIds.Contains(p.Id) && !p.Excluido)
            .ToListAsync();

        if (produtos.Count != produtoIds.Distinct().Count())
            return BadRequest(new { mensagem = "Um ou mais produtos não foram encontrados nessa empresa." });

        var venda = new Venda
        {
            EmpresaId = empresaAutorizada.Value,
            ClienteId = request.ClienteId,
            FormaPagamento = request.FormaPagamento,
        };

        // Transação + trava de linha (FOR UPDATE) por produto: duas vendas
        // concorrentes do mesmo item nunca leem o mesmo estoque "por baixo do
        // outro" — a segunda só lê depois que a primeira baixou e commitou.
        await using var transacao = await Context.Database.BeginTransactionAsync();

        decimal total = 0;
        decimal semDesconto = 0;
        // Mesmo produto em duas linhas conta junto, para o "2 por R$ 25" valer (linhas com preço combinado ficam à parte).
        foreach (var grupo in request.Itens.GroupBy(i => (i.ProdutoId, Combinado: i.PrecoUnitario is null ? (decimal?)null : Math.Round(i.PrecoUnitario.Value, 2))))
        {
            var produto = produtos.First(p => p.Id == grupo.Key.ProdutoId);
            var quantidade = grupo.Sum(i => i.Quantidade);

            // O preço vem do banco (no combo, o preço fechado dele), com o preço por quantidade quando o produto tem.
            var linhas = PrecoPorQuantidade.Linhas(produto.Preco, PrecoPorQuantidade.Ler(produto.FaixasPrecoJson), quantidade);
            var normal = linhas.Sum(l => l.Quantidade * l.PrecoUnitario);
            semDesconto += normal;

            // Preço combinado na hora só pode baixar o preço (é desconto), nunca subir.
            if (grupo.Key.Combinado is { } combinado)
            {
                if (combinado * quantidade > normal)
                    return BadRequest(new { mensagem = $"O preço combinado de {produto.Nome} ficou maior que o normal. Para aumentar o preço, mude o cadastro do produto." });
                linhas = new() { (quantidade, combinado) };
            }

            foreach (var (qtd, unitario) in linhas)
            {
                venda.Itens.Add(new ItemVenda { ProdutoId = produto.Id, Quantidade = qtd, PrecoUnitario = unitario });
                total += unitario * qtd;
            }
        }

        // Desconto no total, depois dos preços combinados.
        var descontoGeral = Math.Round(request.Desconto ?? 0, 2);
        if (descontoGeral > total)
            return BadRequest(new { mensagem = "O desconto ficou maior que o valor da venda." });
        total -= descontoGeral;
        venda.Total = total;
        venda.Desconto = semDesconto - total;

        // Combo baixa o estoque dos itens de dentro (ex.: 1 saquinho + 2 Jesus + 1 folha); produto comum baixa ele mesmo.
        var combos = await Combos.CarregarAsync(Context, produtoIds);
        var baixas = Combos.BaixasDeEstoque(request.Itens.Select(i => (i.ProdutoId, i.Quantidade)), combos);
        var registrosSemEstoque = new List<RegistroVendaSemEstoque>();
        var estoqueFinalPorProduto = new Dictionary<int, int>();
        foreach (var (produtoId, quantidade) in baixas)
        {
            var estoqueAtual = await EstoqueUtil.TravarEObterEstoqueAsync(Context, produtoId);

            // Quanto dessa venda não tinha estoque disponível (pra registrar no relatório).
            var disponivel = Math.Max(0, estoqueAtual);
            var semEstoque = Math.Max(0, quantidade - disponivel);
            if (semEstoque > 0)
            {
                registrosSemEstoque.Add(new RegistroVendaSemEstoque
                {
                    EmpresaId = empresaAutorizada.Value,
                    ProdutoId = produtoId,
                    Venda = venda,
                    Quantidade = semEstoque,
                });
            }

            estoqueFinalPorProduto[produtoId] = estoqueAtual - quantidade;
        }

        // Depósito ligado: não vende sem estoque (nem a dose em ml/g) sem o ok da dona ou da gerente.
        // Sem o Depósito, continua como sempre: vende e avisa o estoque negativo.
        if (await Deposito.DepositoController.LigadoAsync(Context, empresaAutorizada.Value))
        {
            var faltas = new List<string>();
            if (registrosSemEstoque.Count > 0)
            {
                var ids = registrosSemEstoque.Select(r => r.ProdutoId).ToList();
                var nomes = await Context.Produtos.AsNoTracking().Where(p => ids.Contains(p.Id)).ToDictionaryAsync(p => p.Id, p => p.Nome);
                faltas.AddRange(registrosSemEstoque.Select(r => $"{nomes.GetValueOrDefault(r.ProdutoId)} (faltam {r.Quantidade} un)"));
            }
            var dosesPedidas = Combos.BaixasMl(request.Itens.Select(i => (i.ProdutoId, i.Quantidade)), await Combos.CarregarMlAsync(Context, produtoIds));
            foreach (var (produtoId, ml) in dosesPedidas)
            {
                var garrafa = await Kardex.TravarAsync(Context, produtoId);
                if (garrafa is not null && Combos.MlDisponivel(garrafa) < ml)
                    faltas.Add($"{garrafa.Nome} (precisa {ml} {Kardex.Unidade(garrafa)}, tem {Kardex.TextoSaldo(garrafa)})");
            }
            if (faltas.Count > 0)
            {
                var podeAutorizar = Deposito.DepositoController.PodeAutorizar(PapelAtual);
                if (!(podeAutorizar && request.AutorizarSemEstoque == true))
                    return Conflict(new
                    {
                        mensagem = podeAutorizar
                            ? $"Falta estoque: {string.Join(", ", faltas)}. Para vender mesmo assim, confirme."
                            : $"Falta estoque: {string.Join(", ", faltas)}. Só a dona ou a gerente pode vender sem estoque.",
                        faltaEstoque = true,
                        podeAutorizar,
                        faltas,
                    });
            }
        }

        if (request.FormaPagamento == "Dinheiro" && request.ValorRecebido is not null)
        {
            if (request.ValorRecebido < total)
            {
                // Pagou menos que o total em dinheiro: o restante vira fiado, vinculado a um cliente.
                if (request.ClienteId is null)
                    return BadRequest(new { mensagem = "Para receber menos que o total, selecione um cliente — o restante fica registrado como fiado." });

                venda.ValorRecebido = request.ValorRecebido;
                venda.SaldoDevedor = total - request.ValorRecebido;
            }
            else
            {
                venda.ValorRecebido = request.ValorRecebido;
                venda.Troco = request.ValorRecebido - total;
            }
        }
        else if (request.FormaPagamento == "Crédito")
        {
            venda.Parcelas = request.Parcelas ?? 1;
        }
        else if (request.FormaPagamento == "Fiado")
        {
            var valorPago = request.ValorRecebido ?? 0;
            if (valorPago < 0 || valorPago > total)
                return BadRequest(new { mensagem = "Valor pago inválido para uma venda fiado." });

            venda.ValorRecebido = valorPago;
            var saldo = total - valorPago;
            venda.SaldoDevedor = saldo > 0 ? saldo : null;
        }

        // Limite de fiado: sem limite cadastrado, nada muda (ver Vendas/LimiteDeFiado.cs).
        if (request.FormaPagamento is "Fiado" or "Dinheiro" && venda.SaldoDevedor is > 0 && request.ClienteId is not null
            && await LimiteDeFiado.ConferirAsync(Context, request.ClienteId.Value, venda.SaldoDevedor.Value, PapelAtual, request.AutorizarAcimaDoLimite == true) is { } acimaDoLimite)
            return Conflict(acimaDoLimite);

        Context.Vendas.Add(venda);

        // Criada junto com a venda na mesma SaveChangesAsync (via navegação, sem
        // precisar do Id ainda) pra nunca existir uma venda fiado sem conta a receber.
        // Fiado, ou dinheiro a menos que o total: o resto fica em Cobranças.
        ContaReceber? contaReceber = null;
        if (request.FormaPagamento is "Fiado" or "Dinheiro" && venda.SaldoDevedor is > 0 && request.ClienteId is not null)
        {
            contaReceber = new ContaReceber
            {
                EmpresaId = empresaAutorizada.Value,
                ClienteId = request.ClienteId.Value,
                Venda = venda,
                ValorOriginal = total,
                ValorPendente = venda.SaldoDevedor.Value,
                DataVencimento = RegrasDaVenda.VencimentoDoResto(request.DataVencimento),
            };
            Context.ContasReceber.Add(contaReceber);
        }

        if (registrosSemEstoque.Count > 0)
            Context.RegistrosVendaSemEstoque.AddRange(registrosSemEstoque);

        // Tudo que não virou saldo devedor entrou no caixa agora — registra o
        // recebimento pra alimentar os relatórios (sem isso, uma venda paga na
        // hora nunca apareceria em "quanto já recebi").
        var recebidoImediato = total - (venda.SaldoDevedor ?? 0);
        if (recebidoImediato > 0)
        {
            var formaRecebida = PagamentoUtil.ParaFormaRecebida(request.FormaPagamento, request.FormaPagamentoRecebimento)!.Value;
            Context.Pagamentos.Add(new Pagamento
            {
                EmpresaId = empresaAutorizada.Value,
                ClienteId = request.ClienteId,
                Venda = venda,
                Valor = recebidoImediato,
                FormaPagamento = formaRecebida,
            });
        }

        await Context.SaveChangesAsync();

        foreach (var (produtoId, estoqueFinal) in estoqueFinalPorProduto)
            await EstoqueUtil.DefinirEstoqueAsync(Context, produtoId, estoqueFinal);

        // Copão: baixa a dose em ml (ou g) de cada insumo da ficha.
        var combosMl = await Combos.CarregarMlAsync(Context, produtoIds);
        await Combos.AplicarBaixasMlAsync(Context, Combos.BaixasMl(request.Itens.Select(i => (i.ProdutoId, i.Quantidade)), combosMl));

        // Kardex: uma linha por insumo que saiu, ligada à venda (é por ela que o cancelamento devolve certinho).
        var linhasKardex = Kardex.LinhasDaVenda(request.Itens.Select(i => (i.ProdutoId, i.Quantidade)), combos, combosMl);
        await Kardex.RegistrarAsync(Context, empresaAutorizada.Value, TiposMovimentacao.Venda, -1, linhasKardex, venda, UsuarioId);
        await Context.SaveChangesAsync();

        await transacao.CommitAsync();

        var estoqueBaixo = await Kardex.EstoqueBaixoAsync(Context, linhasKardex.Select(l => l.ProdutoId));

        var idsNegativos = estoqueFinalPorProduto.Where(e => e.Value < 0).Select(e => e.Key).ToList();
        var estoqueNegativo = idsNegativos.Count == 0
            ? new List<string>()
            : await Context.Produtos.AsNoTracking().Where(p => idsNegativos.Contains(p.Id)).Select(p => p.Nome).ToListAsync();

        return Ok(new
        {
            venda.Id,
            venda.Total,
            venda.Troco,
            venda.SaldoDevedor,
            venda.Data,
            estoqueNegativo,
            estoqueBaixo,
            ContaReceberId = contaReceber?.Id
        });
    }

    [HttpGet]
    public async Task<IActionResult> Listar(int empresaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Vendas);
        if (empresaAutorizada is null)
            return Forbid();

        var vendas = await Context.Vendas
            .OrderByDescending(v => v.Data)
            .Select(v => new
            {
                v.Id,
                v.Total,
                v.Desconto,
                v.FormaPagamento,
                v.ValorRecebido,
                v.Troco,
                v.Parcelas,
                v.SaldoDevedor,
                v.Data,
                v.Cancelada,
                v.ClienteId,
                ClienteNome = v.Cliente != null ? v.Cliente.Nome : null,
                Itens = v.Itens.Select(i => new { i.ProdutoId, i.Quantidade, i.PrecoUnitario })
            })
            .ToListAsync();

        return Ok(vendas);
    }

    [HttpGet("sem-estoque")]
    public async Task<IActionResult> ListarSemEstoque(int empresaId, [FromQuery] string periodo = "dia")
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Vendas);
        if (empresaAutorizada is null)
            return Forbid();

        var agora = DateTime.UtcNow;
        var desde = periodo switch
        {
            "semana" => agora.Date.AddDays(-7),
            "mes" => agora.Date.AddMonths(-1),
            _ => agora.Date,
        };

        var registros = await Context.RegistrosVendaSemEstoque
            .Where(r => r.Data >= desde)
            .GroupBy(r => new { r.ProdutoId, r.Produto.Nome })
            .Select(g => new
            {
                ProdutoId = g.Key.ProdutoId,
                ProdutoNome = g.Key.Nome,
                Quantidade = g.Sum(r => r.Quantidade),
            })
            .OrderByDescending(r => r.Quantidade)
            .ToListAsync();

        return Ok(registros);
    }

    [HttpPost("{vendaId:int}/pagamentos")]
    public async Task<IActionResult> RegistrarPagamento(int empresaId, int vendaId, RegistrarPagamentoRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Vendas);
        if (empresaAutorizada is null)
            return Forbid();

        if (!Enum.IsDefined(request.FormaPagamento))
            return BadRequest(new { mensagem = "Forma de pagamento inválida." });

        if (request.Valor <= 0)
            return BadRequest(new { mensagem = "Valor de pagamento inválido." });

        var contaReceber = await Context.ContasReceber.FirstOrDefaultAsync(c => c.VendaId == vendaId);
        if (contaReceber is null || contaReceber.Status == StatusContaReceber.Pago)
            return NotFound(new { mensagem = "Essa venda não tem saldo devedor em aberto." });

        // Transação: um segundo clique concorrente encontra a conta já Paga e
        // recebe 404 em vez de gerar um Pagamento duplicado.
        await using var transacao = await Context.Database.BeginTransactionAsync();

        PagamentoUtil.ResultadoPagamento? resultado;
        try
        {
            resultado = await PagamentoUtil.RegistrarPagamentoContaAsync(
                Context, empresaAutorizada.Value, contaReceber.Id, request.Valor, request.FormaPagamento,
                request.DataPagamento, request.Observacao);
        }
        catch (ArgumentOutOfRangeException)
        {
            return BadRequest(new { mensagem = "Valor de pagamento inválido." });
        }

        if (resultado is null)
            return NotFound(new { mensagem = "Essa venda não tem saldo devedor em aberto." });

        await transacao.CommitAsync();

        var venda = await Context.Vendas.FirstOrDefaultAsync(v => v.Id == vendaId);
        return Ok(new { Id = vendaId, venda?.SaldoDevedor });
    }

    // Cancelar: a venda fica na lista com a marca "Cancelada", o estoque volta e ela sai do caixa e dos relatórios.
    // Só a dona (Dono): apagar dinheiro lançado não pode ficar na mão de qualquer pessoa da equipe.
    [HttpPost("{vendaId:int}/cancelar")]
    public Task<IActionResult> Cancelar(int empresaId, int vendaId) => DesfazerAsync(empresaId, vendaId, excluir: false);

    // Excluir: igual ao cancelar, mas a venda some de vez.
    [HttpDelete("{vendaId:int}")]
    public Task<IActionResult> Excluir(int empresaId, int vendaId) => DesfazerAsync(empresaId, vendaId, excluir: true);

    private async Task<IActionResult> DesfazerAsync(int empresaId, int vendaId, bool excluir)
    {
        var empresaAutorizada = await ObterEmpresaDonoAsync(empresaId, Modulo.Vendas);
        if (empresaAutorizada is null)
            return StatusCode(403, new { mensagem = "Só a dona da loja pode cancelar ou excluir vendas." });

        await using var transacao = Context.Database.IsRelational() ? await Context.Database.BeginTransactionAsync() : null;
        // Trava a venda antes de ler: o segundo clique espera o primeiro terminar e já a encontra cancelada.
        if (transacao is not null)
            await RegrasDaVenda.TravarECanceladaAsync(Context, vendaId);

        var venda = await Context.Vendas.FirstOrDefaultAsync(v => v.Id == vendaId);
        if (venda is null)
            return NotFound(new { mensagem = "Venda não encontrada." });
        if (!excluir && venda.Cancelada)
            return BadRequest(new { mensagem = "Essa venda já está cancelada." });

        var erro = await DesfazerVenda.PodeDesfazerAsync(Context, venda);
        if (erro is not null)
            return BadRequest(new { mensagem = erro });

        await DesfazerVenda.DesfazerAsync(Context, venda, UsuarioId);

        if (excluir)
        {
            // Quem apontava para a venda (comanda, conta do salão, interesse) fica sem ela, em vez de travar a exclusão.
            foreach (var c in await Context.Comandas.Where(c => c.VendaId == vendaId).ToListAsync()) c.VendaId = null;
            foreach (var c in await Context.ContasAtendimento.Where(c => c.VendaId == vendaId).ToListAsync()) c.VendaId = null;
            foreach (var i in await Context.Interesses.Where(i => i.VendaId == vendaId).ToListAsync()) i.VendaId = null;
            // O kardex fica (é o histórico do estoque), só perde o vínculo com a venda que sumiu.
            foreach (var m in await Context.MovimentacoesEstoque.Where(m => m.VendaId == vendaId).ToListAsync()) m.VendaId = null;
            Context.ItensVenda.RemoveRange(await Context.ItensVenda.Where(i => i.VendaId == vendaId).ToListAsync());
            Context.Vendas.Remove(venda);
        }
        else
        {
            venda.Cancelada = true;
            venda.CanceladaEm = DateTime.UtcNow;
        }

        await Context.SaveChangesAsync();
        if (transacao is not null)
            await transacao.CommitAsync();

        return Ok(new { Id = vendaId, Cancelada = !excluir, Excluida = excluir });
    }
}
