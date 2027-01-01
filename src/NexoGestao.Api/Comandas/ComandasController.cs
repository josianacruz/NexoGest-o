using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Caixas;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.PedidoOnline;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;
using NexoGestao.Api.Vendas;

namespace NexoGestao.Api.Comandas;

public record AbrirComandaRequest(
    string? NomeCliente = null,
    // Lançada no caixa (telefone/WhatsApp): Retirar ou Entrega, com os itens do carrinho.
    ModoPedido? Modo = null,
    string? Celular = null,
    string? Endereco = null,
    string? Entregador = null,
    string? Observacao = null,
    List<AdicionarItemRequest>? Itens = null);
public record AdicionarItemRequest(int ProdutoId, int Quantidade);
public record AlterarQuantidadeRequest(int Quantidade);
public record FecharComandaRequest(
    string FormaPagamento,
    int? ClienteId = null,
    decimal? ValorRecebido = null,
    int? Parcelas = null,
    DateTime? DataVencimento = null,
    FormaPagamentoRecebido? FormaPagamentoRecebimento = null,
    // Desconto em reais no total da comanda (a tela converte % e "valor final" em reais).
    decimal? Desconto = null,
    // Cliente com limite de fiado: a dona ou a gerente confirma que fecha passando do limite.
    bool? AutorizarAcimaDoLimite = null);

[ApiController]
[Route("api/empresas/{empresaId:int}/comandas")]
[Authorize]
public class ComandasController : TenantControllerBase
{
    public ComandasController(AppDbContext context) : base(context) { }

    [HttpPost]
    public async Task<IActionResult> Abrir(int empresaId, AbrirComandaRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (empresaAutorizada is null)
            return Forbid();

        if (Campos.NomeDeItem(request.NomeCliente, "o nome da comanda", 60, obrigatorio: false) is { } erroNome)
            return BadRequest(new { mensagem = erroNome });

        if (request.Modo == ModoPedido.Entrega && string.IsNullOrWhiteSpace(request.Endereco))
            return BadRequest(new { mensagem = "Informe o endereço para a entrega." });

        var itens = new List<ItemComanda>();
        foreach (var item in request.Itens ?? new())
        {
            var produto = await Context.Produtos.FirstOrDefaultAsync(p => p.Id == item.ProdutoId);
            if (produto is null || !produto.Ativo || item.Quantidade <= 0)
                return BadRequest(new { mensagem = "Item inválido no pedido." });
            if (ConferirQuantidade(produto, item.Quantidade) is { } erroItem)
                return BadRequest(new { mensagem = erroItem });
            itens.Add(new ItemComanda { ProdutoId = produto.Id, Quantidade = item.Quantidade });
        }

        var ultimoNumero = await Context.Comandas.MaxAsync(c => (int?)c.Numero) ?? 0;

        var comanda = new Comanda
        {
            EmpresaId = empresaAutorizada.Value,
            Numero = ultimoNumero + 1,
            NomeCliente = string.IsNullOrWhiteSpace(request.NomeCliente) ? null : Campos.Limpar(request.NomeCliente),
            Modo = request.Modo,
            Celular = string.IsNullOrWhiteSpace(request.Celular) ? null : Campos.Limpar(request.Celular),
            Endereco = string.IsNullOrWhiteSpace(request.Endereco) ? null : Campos.Limpar(request.Endereco),
            Entregador = string.IsNullOrWhiteSpace(request.Entregador) ? null : Campos.Limpar(request.Entregador),
            Observacao = string.IsNullOrWhiteSpace(request.Observacao) ? null : Campos.Limpar(request.Observacao),
            CodigoEntregador = request.Modo == ModoPedido.Entrega ? Guid.NewGuid().ToString("N")[..12] : null,
            Itens = itens,
        };
        Context.Comandas.Add(comanda);
        await Context.SaveChangesAsync();

        return Ok(new { comanda.Id, comanda.Numero, comanda.NomeCliente, comanda.Status });
    }

    [HttpGet]
    public async Task<IActionResult> Listar(int empresaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (empresaAutorizada is null)
            return Forbid();

        var comandas = await Context.Comandas
            .Where(c => c.Status == StatusComanda.Aberta)
            .OrderBy(c => c.Numero)
            .Select(c => new
            {
                c.Id,
                c.Numero,
                c.NomeCliente,
                c.DataAbertura,
                c.Origem,
                c.Celular,
                c.Modo,
                c.Mesa,
                c.Endereco,
                c.Bairro,
                c.TaxaEntrega,
                c.DescontoFidelidade,
                c.Observacao,
                c.PagarPorPix,
                c.ClienteAvisouPix,
                c.Etapa,
                c.PreparandoEm,
                c.SaiuEm,
                c.EntregueEm,
                c.Entregador,
                c.CodigoEntregador,
                c.EntregadorId,
                TelefoneEntregador = c.EntregadorCadastrado != null ? c.EntregadorCadastrado.Telefone : null,
                c.PedidosNaMesa,
                c.AguardandoAceite,
                c.GarcomChamadoEm,
                c.ContaPedidaEm,
                c.ChamadoAtendidoEm,
                Itens = c.Itens.Select(i => new { i.Id, i.ProdutoId, i.Produto.Nome, i.Gelada, i.Quantidade, i.Produto.Preco, i.Produto.FaixasPrecoJson })
            })
            .ToListAsync();

        // Subtotal já com o preço por quantidade ("2 por R$ 25"), igual ao que o fechamento cobra.
        return Ok(comandas.Select(c => new
        {
            c.Id,
            c.Numero,
            c.NomeCliente,
            c.DataAbertura,
            c.Origem,
            c.Celular,
            c.Modo,
            c.Mesa,
            c.Endereco,
            c.Bairro,
            c.TaxaEntrega,
            c.DescontoFidelidade, // a tela já abre o fechamento com este desconto
            c.Observacao,
            c.PagarPorPix,
            c.ClienteAvisouPix,
            c.Etapa,
            c.PreparandoEm,
            c.SaiuEm,
            c.EntregueEm,
            c.Entregador,
            c.CodigoEntregador,
            c.EntregadorId,
            c.TelefoneEntregador,
            // Mesa pelo QR Code: quantos pedidos entraram, se espera o "Aceitar" e se a mesa chamou (Garcom ou Conta).
            c.PedidosNaMesa,
            c.AguardandoAceite,
            Chamado = MesaDaComanda.ChamadoAberto(c.GarcomChamadoEm, c.ContaPedidaEm, c.ChamadoAtendidoEm),
            ChamadoEm = MesaDaComanda.ChamadoAberto(c.GarcomChamadoEm, c.ContaPedidaEm, c.ChamadoAtendidoEm) switch
            {
                ChamadoMesa.Conta => c.ContaPedidaEm,
                ChamadoMesa.Garcom => c.GarcomChamadoEm,
                _ => null,
            },
            Itens = c.Itens.Select(i => new
            {
                i.Id, i.ProdutoId, Nome = BebidaGelada.NomeComEscolha(i.Nome, i.Gelada), i.Gelada, i.Quantidade, i.Preco,
                Subtotal = PrecoPorQuantidade.Total(i.Preco, PrecoPorQuantidade.Ler(i.FaixasPrecoJson), i.Quantidade),
            }),
        }));
    }

    [HttpPost("{comandaId:int}/itens")]
    public async Task<IActionResult> AdicionarItem(int empresaId, int comandaId, AdicionarItemRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (empresaAutorizada is null)
            return Forbid();

        if (request.Quantidade <= 0)
            return BadRequest(new { mensagem = "A quantidade deve ser maior que zero." });
        if (request.Quantidade > Campos.QuantidadeMaximaPorLinha)
            return BadRequest(new { mensagem = $"Coloque no máximo {Campos.QuantidadeMaximaPorLinha} unidades de uma vez." });

        var comanda = await Context.Comandas.FirstOrDefaultAsync(c => c.Id == comandaId);
        if (comanda is null || comanda.Status != StatusComanda.Aberta)
            return NotFound(new { mensagem = "Comanda não encontrada ou já fechada." });

        var produto = await Context.Produtos.FirstOrDefaultAsync(p => p.Id == request.ProdutoId);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });
        if (!produto.Ativo)
            return BadRequest(new { mensagem = $"{produto.Nome} foi desativado em Produtos. Ative de novo para vender." });

        // Mesmo produto já está na comanda: soma na mesma linha em vez de duplicar.
        var itemExistente = await Context.ItensComanda
            .FirstOrDefaultAsync(i => i.ComandaId == comanda.Id && i.ProdutoId == produto.Id);

        if (ConferirQuantidade(produto, (itemExistente?.Quantidade ?? 0) + request.Quantidade) is { } erroQuantidade)
            return BadRequest(new { mensagem = erroQuantidade });

        if (itemExistente is not null)
        {
            itemExistente.Quantidade += request.Quantidade;
            await Context.SaveChangesAsync();
            return Ok(new { itemExistente.Id, itemExistente.ProdutoId, produto.Nome, itemExistente.Quantidade });
        }

        var item = new ItemComanda
        {
            ComandaId = comanda.Id,
            ProdutoId = produto.Id,
            Quantidade = request.Quantidade
        };
        Context.ItensComanda.Add(item);
        await Context.SaveChangesAsync();

        return Ok(new { item.Id, item.ProdutoId, produto.Nome, item.Quantidade });
    }

    [HttpPut("{comandaId:int}/itens/{itemId:int}")]
    public async Task<IActionResult> AlterarQuantidade(int empresaId, int comandaId, int itemId, AlterarQuantidadeRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (empresaAutorizada is null)
            return Forbid();

        var comanda = await Context.Comandas.FirstOrDefaultAsync(c => c.Id == comandaId);
        if (comanda is null || comanda.Status != StatusComanda.Aberta)
            return NotFound(new { mensagem = "Comanda não encontrada ou já fechada." });

        var item = await Context.ItensComanda.FirstOrDefaultAsync(i => i.Id == itemId && i.ComandaId == comandaId);
        if (item is null)
            return NotFound(new { mensagem = "Item não encontrado nessa comanda." });

        if (request.Quantidade <= 0)
        {
            Context.ItensComanda.Remove(item);
            await Context.SaveChangesAsync();
            return Ok(new { removido = true });
        }

        var produtoDoItem = await Context.Produtos.FirstOrDefaultAsync(p => p.Id == item.ProdutoId);
        // Diminuir sempre pode (é como tirar da mesa); aumentar confere o estoque e o limite.
        if (produtoDoItem is not null && request.Quantidade > item.Quantidade && ConferirQuantidade(produtoDoItem, request.Quantidade) is { } erroQuantidade)
            return BadRequest(new { mensagem = erroQuantidade });

        item.Quantidade = request.Quantidade;
        await Context.SaveChangesAsync();

        return Ok(new { item.Id, item.Quantidade });
    }

    // Avisa na hora de anotar, e não só no fechamento, quando a quantidade passa do estoque (combo depende dos itens,
    // então só é conferido ao fechar).
    private static string? ConferirQuantidade(Produto produto, int quantidade)
    {
        if (quantidade > Campos.QuantidadeMaximaPorLinha)
            return $"Coloque no máximo {Campos.QuantidadeMaximaPorLinha} unidades de um item.";
        if (produto.EhCombo || quantidade <= produto.Estoque)
            return null;
        return produto.Estoque <= 0
            ? $"{produto.Nome} está sem estoque. Ajuste o estoque em Produtos para vender."
            : $"Só tem {produto.Estoque} de {produto.Nome} no estoque.";
    }

    [HttpDelete("{comandaId:int}/itens/{itemId:int}")]
    public async Task<IActionResult> RemoverItem(int empresaId, int comandaId, int itemId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (empresaAutorizada is null)
            return Forbid();

        var comanda = await Context.Comandas.FirstOrDefaultAsync(c => c.Id == comandaId);
        if (comanda is null || comanda.Status != StatusComanda.Aberta)
            return NotFound(new { mensagem = "Comanda não encontrada ou já fechada." });

        var item = await Context.ItensComanda.FirstOrDefaultAsync(i => i.Id == itemId && i.ComandaId == comandaId);
        if (item is null)
            return NotFound(new { mensagem = "Item não encontrado nessa comanda." });

        Context.ItensComanda.Remove(item);
        await Context.SaveChangesAsync();

        return Ok(new { removido = true });
    }

    // Primeiro pedido da mesa pelo QR Code: a equipe confere que é de verdade e aceita. Recusar é cancelar a comanda.
    [HttpPost("{comandaId:int}/aceitar")]
    public async Task<IActionResult> Aceitar(int empresaId, int comandaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (empresaAutorizada is null)
            return Forbid();
        var comanda = await Context.Comandas.FirstOrDefaultAsync(c => c.Id == comandaId);
        if (comanda is null || comanda.Status != StatusComanda.Aberta)
            return NotFound(new { mensagem = "Comanda não encontrada ou já fechada." });
        comanda.AguardandoAceite = false;
        await Context.SaveChangesAsync();
        return Ok(new { aceito = true });
    }

    // "Já atendi": apaga o aviso de "chamou o garçom" ou "pediu a conta" até a mesa chamar de novo.
    [HttpPost("{comandaId:int}/atendido")]
    public async Task<IActionResult> Atendido(int empresaId, int comandaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (empresaAutorizada is null)
            return Forbid();
        var comanda = await Context.Comandas.FirstOrDefaultAsync(c => c.Id == comandaId);
        if (comanda is null || comanda.Status != StatusComanda.Aberta)
            return NotFound(new { mensagem = "Comanda não encontrada ou já fechada." });
        comanda.ChamadoAtendidoEm = DateTime.UtcNow;
        await Context.SaveChangesAsync();
        return Ok(new { atendido = true });
    }

    [HttpDelete("{comandaId:int}")]
    public async Task<IActionResult> Cancelar(int empresaId, int comandaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (empresaAutorizada is null)
            return Forbid();

        var comanda = await Context.Comandas
            .Include(c => c.Itens)
            .FirstOrDefaultAsync(c => c.Id == comandaId);

        if (comanda is null || comanda.Status != StatusComanda.Aberta)
            return NotFound(new { mensagem = "Comanda não encontrada ou já fechada." });

        Context.ItensComanda.RemoveRange(comanda.Itens);
        Context.Comandas.Remove(comanda);
        await Context.SaveChangesAsync();

        return Ok(new { cancelada = true });
    }

    [HttpPost("{comandaId:int}/fechar")]
    public async Task<IActionResult> Fechar(int empresaId, int comandaId, FecharComandaRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (empresaAutorizada is null)
            return Forbid();

        var comanda = await Context.Comandas
            .Include(c => c.Itens)
            .ThenInclude(i => i.Produto)
            .FirstOrDefaultAsync(c => c.Id == comandaId);

        if (comanda is null || comanda.Status != StatusComanda.Aberta)
            return NotFound(new { mensagem = "Comanda não encontrada ou já fechada." });

        if (comanda.Itens.Count == 0)
            return BadRequest(new { mensagem = "A comanda precisa ter pelo menos um item para ser fechada." });

        if (await CaixaUtil.BloqueiaVendaAsync(Context, empresaAutorizada.Value))
            return CaixaUtil.RespostaCaixaFechado();

        if (string.IsNullOrWhiteSpace(request.FormaPagamento))
            return BadRequest(new { mensagem = "Informe a forma de pagamento." });

        if (request.FormaPagamento == "Fiado" && request.ClienteId is null)
            return BadRequest(new { mensagem = "Venda fiado precisa estar vinculada a um cliente." });

        if (request.FormaPagamento == "Fiado" && request.DataVencimento is null)
            return BadRequest(new { mensagem = "Informe a data de vencimento da venda fiado." });

        if (request.FormaPagamento == "Crédito" && request.Parcelas is not null && request.Parcelas < 1)
            return BadRequest(new { mensagem = "O número de parcelas deve ser maior que zero." });

        if (request.FormaPagamento == "Fiado" && (request.ValorRecebido ?? 0) > 0 &&
            (request.FormaPagamentoRecebimento is null || !Enum.IsDefined(request.FormaPagamentoRecebimento.Value)))
            return BadRequest(new { mensagem = "Informe a forma de pagamento do valor recebido agora." });

        if (RegrasDaVenda.ValidarForma(request.FormaPagamento) is { } erroForma)
            return BadRequest(new { mensagem = erroForma });

        if (request.ValorRecebido is < 0)
            return BadRequest(new { mensagem = "O valor recebido não pode ser negativo." });

        if (request.Desconto is < 0)
            return BadRequest(new { mensagem = "O desconto não pode ser negativo." });

        if (await RegrasDaVenda.ValidarClienteAsync(Context, request.ClienteId) is { } erroCliente)
            return BadRequest(new { mensagem = erroCliente });

        var venda = new Venda
        {
            EmpresaId = empresaAutorizada.Value,
            ClienteId = request.ClienteId,
            FormaPagamento = request.FormaPagamento,
        };

        // Transação + trava de linha por produto: reproduz o mesmo bloqueio de
        // "estoque insuficiente" de antes, mas checando o valor travado no banco
        // em vez do valor lido antes — impede duas comandas concorrentes de
        // ambas passarem no cheque vendo a mesma última unidade disponível.
        await using var transacao = await Context.Database.BeginTransactionAsync();

        // Trava a comanda: num duplo clique em "Fechar", o segundo espera o primeiro e já a encontra fechada
        // (antes, os dois viravam venda e o estoque baixava duas vezes).
        if (Context.Database.IsRelational() && await RegrasDaVenda.TravarStatusDaComandaAsync(Context, comandaId) != StatusComanda.Aberta)
            return NotFound(new { mensagem = "Comanda não encontrada ou já fechada." });

        decimal total = 0;
        foreach (var grupo in comanda.Itens.GroupBy(i => i.ProdutoId))
        {
            var produto = grupo.First().Produto;
            var quantidade = grupo.Sum(i => i.Quantidade);
            foreach (var (qtd, unitario) in PrecoPorQuantidade.Linhas(produto.Preco, PrecoPorQuantidade.Ler(produto.FaixasPrecoJson), quantidade))
            {
                venda.Itens.Add(new ItemVenda { ProdutoId = produto.Id, Quantidade = qtd, PrecoUnitario = unitario });
                total += unitario * qtd;
            }
        }
        // Taxa de entrega do pedido pelo site entra no total (e aparece como "Taxa de entrega" na venda).
        if (comanda.TaxaEntrega > 0)
        {
            total += comanda.TaxaEntrega;
            venda.ServicoNome = "Taxa de entrega";
            venda.ValorServico = comanda.TaxaEntrega;
        }
        // Desconto no total, depois do preço por quantidade.
        // Sem desconto mandado (tela antiga), vale o da fidelidade que o pedido pelo site já trouxe.
        var desconto = Math.Round(request.Desconto ?? comanda.DescontoFidelidade, 2);
        if (desconto > total)
            return BadRequest(new { mensagem = "O desconto ficou maior que o valor da comanda." });
        total -= desconto;
        venda.Total = total;
        venda.Desconto = desconto;

        // Combo baixa o estoque dos itens de dentro; produto comum baixa ele mesmo.
        var combos = await Combos.CarregarAsync(Context, comanda.Itens.Select(i => i.ProdutoId));
        var baixas = Combos.BaixasDeEstoque(comanda.Itens.Select(i => (i.ProdutoId, i.Quantidade)), combos);
        var estoqueFinalPorProduto = new Dictionary<int, int>();
        foreach (var (produtoId, quantidade) in baixas)
        {
            var estoqueAtual = await EstoqueUtil.TravarEObterEstoqueAsync(Context, produtoId);
            if (estoqueAtual < quantidade)
            {
                var nome = await Context.Produtos.AsNoTracking().Where(p => p.Id == produtoId).Select(p => p.Nome).FirstOrDefaultAsync();
                return BadRequest(new { mensagem = $"Estoque insuficiente de {nome}." });
            }
            estoqueFinalPorProduto[produtoId] = estoqueAtual - quantidade;
        }

        // Copão: confere se tem ml (ou g) suficiente nos insumos da ficha, com a linha travada.
        var combosMl = await Combos.CarregarMlAsync(Context, comanda.Itens.Select(i => i.ProdutoId));
        var baixasMl = Combos.BaixasMl(comanda.Itens.Select(i => (i.ProdutoId, i.Quantidade)), combosMl);
        foreach (var (produtoId, ml) in baixasMl)
        {
            var garrafa = await Kardex.TravarAsync(Context, produtoId);
            if (garrafa is not null && Combos.MlDisponivel(garrafa) < ml)
                return BadRequest(new { mensagem = $"Estoque insuficiente de {garrafa.Nome}: precisa de {ml} {Kardex.Unidade(garrafa)} e tem {Kardex.TextoSaldo(garrafa)}." });
        }

        if (request.FormaPagamento == "Dinheiro" && request.ValorRecebido is not null)
        {
            if (request.ValorRecebido < total)
            {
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

        // Limite de fiado do cliente, igual à venda (ver Vendas/LimiteDeFiado.cs). Sem limite cadastrado, nada muda.
        if (request.FormaPagamento is "Fiado" or "Dinheiro" && venda.SaldoDevedor is > 0 && request.ClienteId is not null
            && await NexoGestao.Api.Vendas.LimiteDeFiado.ConferirAsync(Context, request.ClienteId.Value, venda.SaldoDevedor.Value, PapelAtual, request.AutorizarAcimaDoLimite == true) is { } acimaDoLimite)
            return Conflict(acimaDoLimite);

        Context.Vendas.Add(venda);
        comanda.Venda = venda;
        comanda.Status = StatusComanda.Fechada;
        comanda.AguardandoAceite = false;

        // Criada junto com a venda na mesma SaveChangesAsync (via navegação, sem
        // precisar do Id ainda) pra nunca existir uma venda fiado sem conta a receber.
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

        // Mesma regra da Vendas: o que não virou saldo devedor entrou no caixa
        // agora e alimenta os relatórios de recebimento.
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

        await Combos.AplicarBaixasMlAsync(Context, baixasMl);

        // Kardex: uma linha por insumo que saiu, ligada à venda da comanda.
        var linhasKardex = Kardex.LinhasDaVenda(comanda.Itens.Select(i => (i.ProdutoId, i.Quantidade)), combos, combosMl);
        await Kardex.RegistrarAsync(Context, empresaAutorizada.Value, TiposMovimentacao.Venda, -1, linhasKardex, venda, UsuarioId);
        await Context.SaveChangesAsync();

        await transacao.CommitAsync();

        var estoqueBaixo = await Kardex.EstoqueBaixoAsync(Context, linhasKardex.Select(l => l.ProdutoId));

        return Ok(new
        {
            venda.Id,
            venda.Total,
            venda.Troco,
            venda.SaldoDevedor,
            comanda.Status,
            estoqueBaixo,
            ContaReceberId = contaReceber?.Id
        });
    }
}