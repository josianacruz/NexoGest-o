using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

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
    // A cliente pede pelo celular o que está no cardápio do salão. O pedido chega para a dona em Avisos e,
    // se a cliente tem atendimento hoje, o valor entra na conta do atendimento. O pagamento continua no salão.
    // Só no salão (perfil Beleza) com Agenda e Produtos ligados, e só itens de comida/bebida ativos desta empresa.
    [HttpPost("pedido")]
    [EnableRateLimiting("publico")]
    public async Task<IActionResult> Pedir(int empresaId, PedidoCardapioRequest request)
    {
        var modulos = await Context.Empresas.AsNoTracking()
            .Where(e => e.Id == empresaId)
            .Select(e => new
            {
                Salao = e.TipoNegocio == TipoNegocio.Beleza,
                TemConfiguracao = e.Modulos.Any(),
                Agenda = e.Modulos.Any(m => m.Modulo == Modulo.Agenda && m.Habilitado),
                Produtos = e.Modulos.Any(m => m.Modulo == Modulo.Produtos && m.Habilitado),
            })
            .FirstOrDefaultAsync();
        if (modulos is null || !modulos.Salao || (modulos.TemConfiguracao && !(modulos.Agenda && modulos.Produtos)))
            return NotFound(new { mensagem = "Pedido pelo celular indisponível." });

        var nome = (request.NomeCliente ?? "").Trim();
        if (nome.Length == 0)
            return BadRequest(new { mensagem = "Informe seu nome." });
        if (nome.Length > 80)
            nome = nome[..80];

        var linhas = (request.Itens ?? new List<ItemPedidoCardapio>())
            .Where(i => i.Quantidade > 0)
            .GroupBy(i => i.ProdutoId)
            .Select(g => new { ProdutoId = g.Key, Quantidade = g.Sum(i => i.Quantidade) })
            .ToList();
        if (linhas.Count == 0)
            return BadRequest(new { mensagem = "Escolha pelo menos um item." });
        if (linhas.Count > 20 || linhas.Any(l => l.Quantidade > PedidoDoCardapio.MaximoPorItem))
            return BadRequest(new { mensagem = $"Peça no máximo {PedidoDoCardapio.MaximoPorItem} de cada item." });

        Context.EmpresaAtualId = empresaId;
        var ids = linhas.Select(l => l.ProdutoId).ToList();
        var produtos = await Context.Produtos.AsNoTracking()
            .Where(p => ids.Contains(p.Id) && p.Ativo && CardapioDoSalao.Categorias.Contains(p.Categoria!))
            .Select(p => new { p.Id, p.Nome, p.Preco })
            .ToListAsync();
        if (produtos.Count != ids.Count)
            return BadRequest(new { mensagem = "Algum item saiu do cardápio. Atualize a página e peça de novo." });

        // Quem decide o preço é o servidor, nunca a tela.
        var itens = linhas.Select(l => { var p = produtos.First(x => x.Id == l.ProdutoId); return (p.Nome, l.Quantidade, p.Preco); }).ToList();
        var total = PedidoDoCardapio.Total(itens);
        var resumo = PedidoDoCardapio.Resumo(itens);

        // Cliente com atendimento hoje (pelo celular): o pedido entra na conta do atendimento.
        Agendamento? atendimento = null;
        var telefone = TelefoneUtil.Normalizar(request.Celular);
        if (telefone is not null)
        {
            var hoje = DateTime.SpecifyKind(DateTime.UtcNow.AddHours(-3).Date, DateTimeKind.Utc);
            var amanha = hoje.AddDays(1);
            var candidatos = await Context.Agendamentos
                .Where(a => a.DataHora >= hoje && a.DataHora < amanha
                    && (a.Status == StatusAgendamento.Agendado || a.Status == StatusAgendamento.Confirmado))
                .Select(a => new { a.Id, a.DataHora, a.Cliente.Telefone })
                .ToListAsync();
            var id = candidatos.Where(c => TelefoneUtil.Normalizar(c.Telefone) == telefone).OrderBy(c => c.DataHora).Select(c => (int?)c.Id).FirstOrDefault();
            if (id is not null)
            {
                atendimento = await Context.Agendamentos.FirstAsync(a => a.Id == id);
                atendimento.Valor += total;
                var nota = $"Cardápio: {resumo}";
                atendimento.Observacao = string.IsNullOrWhiteSpace(atendimento.Observacao) ? nota : $"{atendimento.Observacao}\n{nota}";
            }
        }

        Context.Notificacoes.Add(new Notificacao
        {
            EmpresaId = empresaId,
            Titulo = PedidoDoCardapio.TituloNotificacao,
            ClienteNome = nome,
            ServicoNome = $"{resumo} · {total.ToString("C", new System.Globalization.CultureInfo("pt-BR"))}",
            DataHoraAgendamento = DateTime.SpecifyKind(DateTime.UtcNow.AddHours(-3), DateTimeKind.Utc),
            AgendamentoId = atendimento?.Id,
        });
        await Context.SaveChangesAsync();

        return Ok(new { total, resumo, naConta = atendimento is not null });
    }
}

public record ItemPedidoCardapio(int ProdutoId, int Quantidade);
public record PedidoCardapioRequest(string? NomeCliente, string? Celular, List<ItemPedidoCardapio>? Itens);

public static class PedidoDoCardapio
{
    // Mesmo texto que a tela de Avisos procura para mostrar o botão "Entregue".
    public const string TituloNotificacao = "Pedido do cardápio";
    public const int MaximoPorItem = 10;

    public static decimal Total(IEnumerable<(string Nome, int Quantidade, decimal Preco)> itens) => itens.Sum(i => i.Quantidade * i.Preco);

    public static string Resumo(IEnumerable<(string Nome, int Quantidade, decimal Preco)> itens) => string.Join(", ", itens.Select(i => $"{i.Quantidade}x {i.Nome}"));
}

public static class CardapioDoSalao
{
    public const string Comida = "Comida";
    public const string Bebida = "Bebida";
    // Aceita o plural e a primeira letra minúscula, que já existem em cadastros antigos.
    public static readonly string[] Categorias = { "Comida", "Comidas", "comida", "comidas", "Bebida", "Bebidas", "bebida", "bebidas" };
}
