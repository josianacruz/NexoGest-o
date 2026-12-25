using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Caixas;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Agenda;

public record NovaContaRequest(string? Nome);
public record ItemContaRequest(int ProdutoId, int Quantidade);
// Desconto em reais no total da conta (a tela converte % e "valor final" em reais).
public record FecharContaRequest(string? FormaPagamento, decimal? Desconto = null);

// "Fechar conta" do salão. Cada horário do dia já tem a sua conta, sem a dona fazer nada; quem chega sem horário
// ganha uma "Nova conta". Comidas e bebidas (inclusive as pedidas pelo celular) entram na conta. Ao fechar, a dona
// escolhe como a cliente pagou: vira uma venda nos Relatórios (serviço e itens) e os itens saem do estoque.
[ApiController]
[Route("api/empresas/{empresaId:int}/contas")]
[Authorize]
public class ContasController : TenantControllerBase
{
    public ContasController(AppDbContext context) : base(context) { }

    [HttpGet("hoje")]
    public async Task<IActionResult> Hoje(int empresaId)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresa is null)
            return Forbid();

        await ContasDoSalao.AbrirContasDosHorariosDeHojeAsync(Context, empresa.Value);
        var (hoje, amanha) = ContasDoSalao.Hoje();
        var contas = await Context.ContasAtendimento
            .Where(c => c.DataAbertura >= hoje && c.DataAbertura < amanha)
            .Where(c => c.Agendamento == null || (c.Agendamento.Status != StatusAgendamento.Cancelado && c.Agendamento.Status != StatusAgendamento.Faltou))
            .Select(c => new
            {
                c.Id,
                c.Nome,
                c.AgendamentoId,
                // Cliente e WhatsApp, para mandar o link do Pix da conta no WhatsApp dela (só a loja vê esta lista).
                ClienteId = c.Agendamento != null ? (int?)c.Agendamento.ClienteId : c.ClienteId,
                Telefone = c.Agendamento != null ? c.Agendamento.Cliente.Telefone : c.Cliente != null ? c.Cliente.Telefone : null,
                Hora = c.Agendamento != null ? c.Agendamento.DataHora : c.DataAbertura,
                ServicoNome = c.Agendamento != null ? c.Agendamento.ServicoNome : null,
                // Serviço já recebido pela Agenda ("Concluir"): a conta aberta cobra só as comidas e bebidas.
                ValorServico = c.Agendamento != null && (c.Agendamento.Status != StatusAgendamento.Concluido || c.FechadaEm != null) ? c.Agendamento.Valor : 0,
                Itens = c.Itens.OrderBy(i => i.Id).Select(i => new { i.Id, i.ProdutoId, i.Nome, i.Quantidade, i.PrecoUnitario }).ToList(),
                Fechada = c.FechadaEm != null,
                c.FormaPagamento,
            })
            .ToListAsync();

        return Ok(contas
            .Select(c => new
            {
                c.Id,
                c.Nome,
                c.AgendamentoId,
                c.ClienteId,
                c.Telefone,
                c.Hora,
                c.ServicoNome,
                c.ValorServico,
                c.Itens,
                Total = c.ValorServico + c.Itens.Sum(i => i.Quantidade * i.PrecoUnitario),
                c.Fechada,
                c.FormaPagamento,
            })
            .OrderBy(c => c.Fechada).ThenBy(c => c.Hora));
    }

    [HttpPost]
    public async Task<IActionResult> Nova(int empresaId, NovaContaRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresa is null)
            return Forbid();
        var nome = (request.Nome ?? "").Trim();
        if (nome.Length == 0)
            return BadRequest(new { mensagem = "Coloque o nome da cliente." });

        var conta = new ContaAtendimento { EmpresaId = empresa.Value, Nome = nome.Length > 120 ? nome[..120] : nome, DataAbertura = ContasDoSalao.AgoraBrasilia() };
        Context.ContasAtendimento.Add(conta);
        await Context.SaveChangesAsync();
        return Ok(new { conta.Id });
    }

    [HttpPost("{contaId:int}/itens")]
    public async Task<IActionResult> AdicionarItem(int empresaId, int contaId, ItemContaRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresa is null)
            return Forbid();
        var conta = await Context.ContasAtendimento.Include(c => c.Itens).FirstOrDefaultAsync(c => c.Id == contaId);
        if (conta is null)
            return NotFound(new { mensagem = "Conta não encontrada." });
        if (conta.FechadaEm is not null)
            return Conflict(new { mensagem = "Essa conta já foi fechada." });
        if (request.Quantidade < 1 || request.Quantidade > PedidoDoCardapio.MaximoPorItem)
            return BadRequest(new { mensagem = "Quantidade inválida." });

        var produto = await Context.Produtos.AsNoTracking().Where(p => p.Id == request.ProdutoId && p.Ativo).Select(p => new { p.Id, p.Nome, p.Preco }).FirstOrDefaultAsync();
        if (produto is null)
            return NotFound(new { mensagem = "Item não encontrado." });

        ContasDoSalao.Somar(conta, produto.Id, produto.Nome, produto.Preco, request.Quantidade);
        await Context.SaveChangesAsync();
        return Ok();
    }

    [HttpDelete("{contaId:int}/itens/{itemId:int}")]
    public async Task<IActionResult> TirarItem(int empresaId, int contaId, int itemId)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresa is null)
            return Forbid();
        var item = await Context.ItensConta.Include(i => i.Conta).FirstOrDefaultAsync(i => i.Id == itemId && i.ContaAtendimentoId == contaId);
        if (item is null)
            return NotFound();
        if (item.Conta.FechadaEm is not null)
            return Conflict(new { mensagem = "Essa conta já foi fechada." });
        if (item.Quantidade > 1)
            item.Quantidade--;
        else
            Context.ItensConta.Remove(item);
        await Context.SaveChangesAsync();
        return Ok();
    }

    [HttpPost("{contaId:int}/fechar")]
    public async Task<IActionResult> Fechar(int empresaId, int contaId, FecharContaRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresa is null)
            return Forbid();
        var forma = ContasDoSalao.Forma(request.FormaPagamento);
        if (forma is null)
            return BadRequest(new { mensagem = "Escolha como a cliente pagou." });

        var conta = await Context.ContasAtendimento.Include(c => c.Itens).Include(c => c.Agendamento).FirstOrDefaultAsync(c => c.Id == contaId);
        if (conta is null)
            return NotFound(new { mensagem = "Conta não encontrada." });
        if (conta.FechadaEm is not null)
            return Conflict(new { mensagem = "Essa conta já foi fechada." });

        if (await CaixaUtil.BloqueiaVendaAsync(Context, empresa.Value))
            return CaixaUtil.RespostaCaixaFechado();

        var servicoJaPago = conta.Agendamento?.Status == StatusAgendamento.Concluido;
        var valorServico = servicoJaPago ? 0 : conta.Agendamento?.Valor ?? 0;
        var semDesconto = valorServico + conta.Itens.Sum(i => i.Quantidade * i.PrecoUnitario);
        var desconto = Math.Round(request.Desconto ?? 0, 2);
        if (desconto < 0)
            return BadRequest(new { mensagem = "O desconto não pode ser negativo." });
        if (desconto > semDesconto)
            return BadRequest(new { mensagem = "O desconto ficou maior que o valor da conta." });
        var total = semDesconto - desconto;
        var clienteId = conta.Agendamento?.ClienteId ?? conta.ClienteId;

        if (conta.Agendamento is not null && !servicoJaPago)
        {
            conta.Agendamento.Status = StatusAgendamento.Concluido;
            // Com desconto o serviço foi pago por inteiro (a dona deu o desconto), então não vira cobrança.
            conta.Agendamento.ValorRecebido = conta.Agendamento.Valor;
            conta.Agendamento.FormaPagamento = forma.Value.Rotulo;
        }

        if (semDesconto > 0)
        {
            var venda = new Venda
            {
                EmpresaId = empresa.Value,
                ClienteId = clienteId,
                Total = total,
                Desconto = desconto,
                FormaPagamento = forma.Value.Rotulo,
                ServicoNome = valorServico > 0 ? conta.Agendamento!.ServicoNome : null,
                ValorServico = valorServico > 0 ? valorServico : null,
            };
            foreach (var i in conta.Itens)
                venda.Itens.Add(new ItemVenda { ProdutoId = i.ProdutoId, Quantidade = i.Quantidade, PrecoUnitario = i.PrecoUnitario });
            Context.Vendas.Add(venda);
            if (total > 0)
                Context.Pagamentos.Add(new Pagamento { EmpresaId = empresa.Value, ClienteId = clienteId, Venda = venda, Valor = total, FormaPagamento = forma.Value.Recebida });
            conta.Venda = venda;

            // Baixa no estoque: o salão não controla estoque das comidas, então nunca fica negativo.
            // Combo baixa os itens de dentro.
            var combos = await Combos.CarregarAsync(Context, conta.Itens.Select(i => i.ProdutoId));
            var baixas = Combos.BaixasDeEstoque(conta.Itens.Select(i => (i.ProdutoId, i.Quantidade)), combos);
            var ids = baixas.Select(b => b.ProdutoId).ToList();
            var produtos = await Context.Produtos.Where(p => ids.Contains(p.Id)).ToListAsync();
            foreach (var p in produtos)
                p.Estoque = Math.Max(0, p.Estoque - baixas.Where(b => b.ProdutoId == p.Id).Sum(b => b.Quantidade));
        }

        conta.FechadaEm = DateTime.UtcNow;
        conta.FormaPagamento = forma.Value.Rotulo;
        await Context.SaveChangesAsync();
        return Ok(new { total, formaPagamento = forma.Value.Rotulo });
    }
}

public static class ContasDoSalao
{
    public static DateTime AgoraBrasilia() => DateTime.SpecifyKind(DateTime.UtcNow.AddHours(-3), DateTimeKind.Utc);

    // O dia de hoje em Brasília, no mesmo jeito que a agenda grava os horários.
    public static (DateTime Inicio, DateTime Fim) Hoje()
    {
        var hoje = DateTime.SpecifyKind(AgoraBrasilia().Date, DateTimeKind.Utc);
        return (hoje, hoje.AddDays(1));
    }

    // Os mesmos textos que o resto do sistema usa em Venda.FormaPagamento.
    public static (string Rotulo, FormaPagamentoRecebido Recebida)? Forma(string? forma) => (forma ?? "").Trim().ToLowerInvariant() switch
    {
        "pix" => ("PIX", FormaPagamentoRecebido.Pix),
        "dinheiro" => ("Dinheiro", FormaPagamentoRecebido.Dinheiro),
        "credito" or "crédito" => ("Crédito", FormaPagamentoRecebido.CartaoCredito),
        "debito" or "débito" => ("Débito", FormaPagamentoRecebido.CartaoDebito),
        _ => null,
    };

    public static void Somar(ContaAtendimento conta, int produtoId, string nome, decimal preco, int quantidade)
    {
        var item = conta.Itens.FirstOrDefault(i => i.ProdutoId == produtoId && i.PrecoUnitario == preco);
        if (item is not null)
            item.Quantidade += quantidade;
        else
            conta.Itens.Add(new ItemConta { EmpresaId = conta.EmpresaId, ProdutoId = produtoId, Nome = nome, Quantidade = quantidade, PrecoUnitario = preco });
    }

    // Todo horário de hoje (que não foi cancelado) ganha a sua conta. Pode ser chamado várias vezes: só cria a que falta.
    public static async Task AbrirContasDosHorariosDeHojeAsync(AppDbContext context, int empresaId)
    {
        var (hoje, amanha) = Hoje();
        var semConta = await context.Agendamentos
            .Where(a => a.DataHora >= hoje && a.DataHora < amanha && a.Status != StatusAgendamento.Cancelado && a.Status != StatusAgendamento.Faltou)
            .Where(a => !context.ContasAtendimento.Any(c => c.AgendamentoId == a.Id))
            .Select(a => new { a.Id, a.DataHora, a.ClienteId, Nome = a.Cliente.Nome, a.Status })
            .ToListAsync();
        foreach (var a in semConta)
        {
            context.ContasAtendimento.Add(new ContaAtendimento
            {
                EmpresaId = empresaId,
                AgendamentoId = a.Id,
                ClienteId = a.ClienteId,
                Nome = a.Nome,
                DataAbertura = a.DataHora,
                // Atendimento já concluído pela agenda: a conta nasce fechada (o pagamento já foi lançado lá).
                FechadaEm = a.Status == StatusAgendamento.Concluido ? DateTime.UtcNow : null,
            });
        }
        if (semConta.Count > 0)
            await context.SaveChangesAsync();
    }

    // Conta onde entra um pedido do celular: a do horário de hoje (pelo celular da cliente) ou uma conta avulsa aberta
    // com o mesmo celular ou nome; se não houver, abre uma nova com o nome dela.
    public static async Task<(ContaAtendimento Conta, Agendamento? Atendimento)> ContaParaPedidoAsync(AppDbContext context, int empresaId, string nome, string? telefone)
    {
        var (hoje, amanha) = Hoje();
        Agendamento? atendimento = null;
        if (telefone is not null)
        {
            var candidatos = await context.Agendamentos
                .Where(a => a.DataHora >= hoje && a.DataHora < amanha && (a.Status == StatusAgendamento.Agendado || a.Status == StatusAgendamento.Confirmado))
                .Select(a => new { a.Id, a.DataHora, a.Cliente.Telefone })
                .ToListAsync();
            var id = candidatos.Where(c => TelefoneUtil.Normalizar(c.Telefone) == telefone).OrderBy(c => c.DataHora).Select(c => (int?)c.Id).FirstOrDefault();
            if (id is not null)
            {
                atendimento = await context.Agendamentos.Include(a => a.Cliente).FirstAsync(a => a.Id == id);
                var daAgenda = await context.ContasAtendimento.Include(c => c.Itens).FirstOrDefaultAsync(c => c.AgendamentoId == id);
                if (daAgenda is null)
                {
                    daAgenda = new ContaAtendimento { EmpresaId = empresaId, AgendamentoId = atendimento.Id, ClienteId = atendimento.ClienteId, Nome = atendimento.Cliente.Nome, DataAbertura = atendimento.DataHora };
                    context.ContasAtendimento.Add(daAgenda);
                }
                if (daAgenda.FechadaEm is null)
                    return (daAgenda, atendimento);
                atendimento = null; // conta do horário já fechada: o pedido vai para uma conta avulsa
            }
        }

        var abertas = await context.ContasAtendimento.Include(c => c.Itens)
            .Where(c => c.AgendamentoId == null && c.FechadaEm == null && c.DataAbertura >= hoje && c.DataAbertura < amanha)
            .ToListAsync();
        var avulsa = abertas.FirstOrDefault(c => telefone is not null && TelefoneUtil.Normalizar(c.Telefone) == telefone)
            ?? abertas.FirstOrDefault(c => string.Equals(c.Nome.Trim(), nome.Trim(), StringComparison.OrdinalIgnoreCase));
        if (avulsa is null)
        {
            avulsa = new ContaAtendimento { EmpresaId = empresaId, Nome = nome, Telefone = telefone, DataAbertura = AgoraBrasilia() };
            context.ContasAtendimento.Add(avulsa);
        }
        return (avulsa, null);
    }
}
