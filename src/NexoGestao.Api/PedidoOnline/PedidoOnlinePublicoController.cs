using System.Security.Cryptography;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Pix;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.PedidoOnline;

public record ItemPedidoOnline(int ProdutoId, int Quantidade);
public record PedidoOnlineRequest(
    string? NomeCliente,
    string? Celular,
    ModoPedido? Modo,
    string? Mesa,
    string? Endereco,
    string? Observacao,
    bool PagarPorPix,
    List<ItemPedidoOnline>? Itens,
    string? TrocarCodigo = null); // o cliente voltou da tela do pedido e está mudando o que já mandou

// Pedido pelo site da lanchonete, restaurante ou bar: o cliente abre o cardápio pelo link (ou QR Code na mesa),
// escolhe, manda o pedido e, se a loja cadastrou a chave Pix, paga pelo QR Code com o valor certo.
// O pedido vira uma COMANDA "pelo site" na tela de Comandas; a dona fecha como qualquer comanda (baixa o estoque
// e entra nos relatórios). Só para quem tem Comandas e Produtos e ligou "Pedidos pelo site". Salão tem o seu próprio.
[ApiController]
[Route("api/publico/pedido-online")]
[Microsoft.AspNetCore.Authorization.AllowAnonymous]
public class PedidoOnlinePublicoController : ControllerBase
{
    public const int MaximoPorItem = 20;
    public const int MaximoDeLinhas = 30;
    private static readonly TimeSpan JanelaDeRepeticao = TimeSpan.FromMinutes(2);
    // Até quando o cliente ainda muda o pedido pelo site (voltou, trocou o lanche ou a forma de pagar).
    public static readonly TimeSpan JanelaParaMudar = TimeSpan.FromMinutes(15);

    private readonly AppDbContext Context;

    public PedidoOnlinePublicoController(AppDbContext context)
    {
        Context = context;
    }

    // Liga só se: empresa existe, não é salão, comandas ligadas, módulos Comandas e Produtos (ou empresa antiga sem
    // configuração de módulos) e a dona ligou "Pedidos pelo site".
    private async Task<(Empresa Empresa, ConfiguracaoPedidoOnline Config)?> LojaAbertaAsync(int empresaId)
    {
        var empresa = await Context.Empresas.AsNoTracking().FirstOrDefaultAsync(e => e.Id == empresaId);
        if (empresa is null || empresa.TipoNegocio == TipoNegocio.Beleza || !empresa.ComandasHabilitadas)
            return null;
        var modulos = await Context.ModulosEmpresa.AsNoTracking().Where(m => m.EmpresaId == empresaId).ToListAsync();
        var liberado = modulos.Count == 0
            || (modulos.Any(m => m.Modulo == Modulo.Comandas && m.Habilitado) && modulos.Any(m => m.Modulo == Modulo.Produtos && m.Habilitado));
        if (!liberado)
            return null;
        var config = await Context.ConfiguracoesPedidoOnline.AsNoTracking().FirstOrDefaultAsync(c => c.EmpresaId == empresaId);
        if (config is null || !config.Ativo || !(config.AceitaNoLocal || config.AceitaRetirar || config.AceitaEntrega))
            return null;
        return (empresa, config);
    }

    [HttpGet("{empresaId:int}")]
    [EnableRateLimiting("publico-leitura")]
    public async Task<IActionResult> Cardapio(int empresaId)
    {
        var loja = await LojaAbertaAsync(empresaId);
        if (loja is null)
            return NotFound(new { mensagem = "Esta loja não está recebendo pedidos pelo site agora." });
        var (empresa, config) = loja.Value;

        Context.EmpresaAtualId = empresaId;
        // Mostra só o que dá para vender: ativo e com estoque; combo enquanto der pra montar com os itens (a comanda
        // confere o estoque ao fechar). Preço por quantidade ("2 por R$ 25") vai junto. Nunca custo nem estoque.
        var lidos = await Context.Produtos.AsNoTracking()
            .Where(p => p.Ativo && !p.Excluido && (p.EhCombo
                ? p.ItensCombo.Any() && p.ItensCombo.All(i => i.Produto.Estoque >= i.Quantidade)
                : p.Estoque > 0))
            .OrderBy(p => p.Categoria).ThenBy(p => p.Nome)
            .Take(200)
            .Select(p => new { p.Id, p.Nome, p.Preco, p.Categoria, p.FotoUrl, p.FaixasPrecoJson })
            .ToListAsync();
        var itens = lidos.Select(p => new { p.Id, p.Nome, p.Preco, p.Categoria, p.FotoUrl, faixasPreco = PrecoPorQuantidade.Ler(p.FaixasPrecoJson) });

        Response.Headers.CacheControl = "no-store";
        return Ok(new
        {
            loja = new { empresa.Nome, empresa.WhatsApp },
            config.Aviso,
            corCardapio = config.CorCardapio,
            modos = new { noLocal = config.AceitaNoLocal, retirar = config.AceitaRetirar, entrega = config.AceitaEntrega },
            temPix = await PixDaLoja.ObterAsync(Context, empresaId) is not null,
            itens,
        });
    }

    [HttpPost("{empresaId:int}/pedido")]
    [EnableRateLimiting("publico")]
    public async Task<IActionResult> Pedir(int empresaId, PedidoOnlineRequest request)
    {
        var loja = await LojaAbertaAsync(empresaId);
        if (loja is null)
            return NotFound(new { mensagem = "Esta loja não está recebendo pedidos pelo site agora." });
        var (_, config) = loja.Value;

        var nome = Cortar(request.NomeCliente, 80);
        if (nome is null)
            return BadRequest(new { mensagem = "Informe seu nome." });

        var modo = request.Modo;
        if (modo is null || !Enum.IsDefined(modo.Value))
            return BadRequest(new { mensagem = "Escolha como quer receber o pedido." });
        var aceito = modo switch
        {
            ModoPedido.NoLocal => config.AceitaNoLocal,
            ModoPedido.Retirar => config.AceitaRetirar,
            _ => config.AceitaEntrega,
        };
        if (!aceito)
            return BadRequest(new { mensagem = "A loja não está aceitando esse jeito de receber agora." });

        var celular = Cortar(request.Celular, 20);
        var mesa = modo == ModoPedido.NoLocal ? Cortar(request.Mesa, 10) : null;
        var endereco = modo == ModoPedido.Entrega ? Cortar(request.Endereco, 200) : null;
        if (modo == ModoPedido.Entrega && endereco is null)
            return BadRequest(new { mensagem = "Informe o endereço da entrega." });
        if (modo == ModoPedido.Entrega && celular is null)
            return BadRequest(new { mensagem = "Informe um celular para a entrega." });
        if (request.PagarPorPix && await PixDaLoja.ObterAsync(Context, empresaId) is null)
            return BadRequest(new { mensagem = "A loja não recebe Pix pelo site agora. Escolha pagar na hora." });

        var linhas = (request.Itens ?? new List<ItemPedidoOnline>())
            .Where(i => i.Quantidade > 0)
            .GroupBy(i => i.ProdutoId)
            .Select(g => new { ProdutoId = g.Key, Quantidade = g.Sum(i => i.Quantidade) })
            .ToList();
        if (linhas.Count == 0)
            return BadRequest(new { mensagem = "Escolha pelo menos um item." });
        if (linhas.Count > MaximoDeLinhas || linhas.Any(l => l.Quantidade > MaximoPorItem))
            return BadRequest(new { mensagem = $"Peça no máximo {MaximoPorItem} de cada item." });

        Context.EmpresaAtualId = empresaId;
        var ids = linhas.Select(l => l.ProdutoId).ToList();
        var produtos = await Context.Produtos.AsNoTracking()
            .Where(p => ids.Contains(p.Id) && p.Ativo && !p.Excluido)
            .Select(p => new { p.Id, p.Nome, p.Preco, p.Estoque, p.EhCombo, p.FaixasPrecoJson })
            .ToListAsync();
        if (produtos.Count != ids.Count)
            return BadRequest(new { mensagem = "Algum item saiu do cardápio. Atualize a página e peça de novo." });

        // Estoque: combo conta pelos itens de dentro (o mesmo que a comanda baixa ao fechar).
        var combos = await Combos.CarregarAsync(Context, ids);
        var baixas = Combos.BaixasDeEstoque(linhas.Select(l => (l.ProdutoId, l.Quantidade)), combos);
        var idsDoEstoque = baixas.Select(b => b.ProdutoId).ToList();
        var estoques = await Context.Produtos.AsNoTracking()
            .Where(p => idsDoEstoque.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, p => new { p.Nome, p.Estoque });
        foreach (var (produtoId, quantidade) in baixas)
        {
            var e = estoques.GetValueOrDefault(produtoId);
            if (e is null || e.Estoque < quantidade)
            {
                var pedido = produtos.FirstOrDefault(x => x.Id == produtoId);
                if (pedido is not null && !pedido.EhCombo)
                    return BadRequest(new { mensagem = pedido.Estoque <= 0 ? $"{pedido.Nome} acabou." : $"Só temos {pedido.Estoque} de {pedido.Nome}." });
                return BadRequest(new { mensagem = $"Não temos {e?.Nome ?? "um dos itens"} para montar tudo o que você pediu. Tire um pouco e peça de novo." });
            }
        }

        // Mesma conta da comanda ao fechar: preço por quantidade, se a loja usa.
        var total = linhas.Sum(l =>
        {
            var p = produtos.First(x => x.Id == l.ProdutoId);
            return PrecoPorQuantidade.Total(p.Preco, PrecoPorQuantidade.Ler(p.FaixasPrecoJson), l.Quantidade);
        });
        var observacao = Cortar(request.Observacao, 200);

        // O cliente voltou da tela do pedido e mudou alguma coisa (o lanche, comer aqui ou retirar, Pix agora ou pagar
        // na hora): muda o MESMO pedido, sem criar outro na tela de Comandas. Só dá enquanto a loja não começou.
        if (CodigoValido(request.TrocarCodigo))
        {
            var antigo = await Context.Comandas.Include(c => c.Itens)
                .FirstOrDefaultAsync(c => c.CodigoPublico == request.TrocarCodigo && c.Origem == OrigemComanda.Site && c.EmpresaId == empresaId);
            if (antigo is not null && antigo.Status == StatusComanda.Aberta)
            {
                if (!PodeMudar(antigo, DateTime.UtcNow))
                    return Conflict(new
                    {
                        mensagem = $"A loja já começou o seu pedido nº {antigo.Numero}, então ele não muda mais por aqui. Fale com a loja ou faça um pedido novo.",
                        numero = antigo.Numero,
                        codigo = antigo.CodigoPublico,
                    });
                antigo.NomeCliente = nome;
                antigo.Celular = celular;
                antigo.Modo = modo;
                antigo.Mesa = mesa;
                antigo.Endereco = endereco;
                antigo.Observacao = observacao;
                antigo.PagarPorPix = request.PagarPorPix;
                Context.ItensComanda.RemoveRange(antigo.Itens);
                foreach (var l in linhas)
                    Context.ItensComanda.Add(new ItemComanda { ComandaId = antigo.Id, ProdutoId = l.ProdutoId, Quantidade = l.Quantidade });
                var pedidosAntigos = await Context.Pedidos.Include(x => x.Itens)
                    .Where(x => x.ComandaId == antigo.Id && x.Producao != StatusProducao.Cancelado).ToListAsync();
                if (pedidosAntigos.Count == 1)
                {
                    pedidosAntigos[0].Modalidade = modo.Value;
                    PedidoFluxo.SincronizarItens(pedidosAntigos[0], linhas.Select(l =>
                    {
                        var produto = produtos.First(x => x.Id == l.ProdutoId);
                        return ((int?)l.ProdutoId, produto.Nome, l.Quantidade, produto.Preco);
                    }));
                }
                await Context.SaveChangesAsync();
                return Ok(new { numero = antigo.Numero, codigo = antigo.CodigoPublico, total, repetido = false, mudado = true });
            }
            // Pedido já fechado ou cancelado pela loja: segue como pedido novo.
        }

        // Toque duplo, internet que oscila ou "enviar" de novo: o mesmo pedido em menos de 2 minutos volta o que já existe,
        // com as escolhas que o cliente mandou agora (se trocou Pix agora por pagar na hora, o QR não aparece mais).
        var desde = DateTime.UtcNow - JanelaDeRepeticao;
        var recentes = await Context.Comandas.Include(c => c.Itens)
            .Where(c => c.Origem == OrigemComanda.Site && c.Status == StatusComanda.Aberta && c.DataAbertura >= desde
                        && c.NomeCliente == nome && c.Celular == celular && c.Modo == modo)
            .ToListAsync();
        var igual = recentes.FirstOrDefault(r => r.Itens.Count == linhas.Count && linhas.All(l => r.Itens.Any(i => i.ProdutoId == l.ProdutoId && i.Quantidade == l.Quantidade)));
        if (igual is not null)
        {
            if (PodeMudar(igual, DateTime.UtcNow))
            {
                igual.Mesa = mesa;
                igual.Endereco = endereco;
                igual.Observacao = observacao;
                igual.PagarPorPix = request.PagarPorPix;
                await Context.SaveChangesAsync();
            }
            return Ok(new { numero = igual.Numero, codigo = igual.CodigoPublico, total, repetido = true });
        }

        var ultimoNumero = await Context.Comandas.MaxAsync(c => (int?)c.Numero) ?? 0;
        var comanda = new Comanda
        {
            EmpresaId = empresaId,
            Numero = ultimoNumero + 1,
            NomeCliente = nome,
            Origem = OrigemComanda.Site,
            CodigoPublico = NovoCodigo(),
            Celular = celular,
            Modo = modo,
            Mesa = mesa,
            Endereco = endereco,
            Observacao = observacao,
            PagarPorPix = request.PagarPorPix,
        };
        foreach (var l in linhas)
            comanda.Itens.Add(new ItemComanda { ProdutoId = l.ProdutoId, Quantidade = l.Quantidade });
        Context.Comandas.Add(comanda);
        var numeroPedido = (await Context.Pedidos.MaxAsync(x => (int?)x.Numero) ?? 0) + 1;
        Context.Pedidos.Add(PedidoFluxo.CriarAPartirDaComanda(comanda,
            linhas.Select(l =>
            {
                var produto = produtos.First(x => x.Id == l.ProdutoId);
                return ((int?)l.ProdutoId, produto.Nome, l.Quantidade, produto.Preco);
            }), numero: numeroPedido));
        await Context.SaveChangesAsync();

        return Ok(new { numero = comanda.Numero, codigo = comanda.CodigoPublico, total, repetido = false });
    }

    // Página do cliente acompanhar o pedido (e pagar o Pix). Só pelo código aleatório do link.
    [HttpGet("acompanhar/{codigo}")]
    [EnableRateLimiting("publico-leitura")]
    public async Task<IActionResult> Acompanhar(string codigo)
    {
        var comanda = await BuscarPeloCodigoAsync(codigo);
        if (comanda is null)
            return NotFound(new { mensagem = "Pedido não encontrado. Ele pode ter sido cancelado pela loja." });

        var empresa = await Context.Empresas.AsNoTracking().FirstAsync(e => e.Id == comanda.EmpresaId);
        var pixDaLoja = await PixDaLoja.ObterAsync(Context, comanda.EmpresaId);
        var itens = comanda.Itens.Select(i => new
        {
            i.ProdutoId, // para o "Mudar o pedido" montar o carrinho de novo em outro aparelho
            i.Produto.Nome,
            i.Quantidade,
            i.Produto.Preco,
            subtotal = PrecoPorQuantidade.Total(i.Produto.Preco, PrecoPorQuantidade.Ler(i.Produto.FaixasPrecoJson), i.Quantidade),
        }).ToList();
        var total = itens.Sum(i => i.subtotal);
        var aberta = comanda.Status == StatusComanda.Aberta;

        object? pix = null;
        if (aberta && comanda.PagarPorPix && pixDaLoja is not null && total > 0)
            pix = new
            {
                copiaECola = PixDaLoja.Gerar(pixDaLoja, total, $"PEDIDO{comanda.Numero}"),
                recebedor = pixDaLoja.NomeRecebedor,
            };

        Response.Headers.CacheControl = "no-store";
        return Ok(new
        {
            loja = new { empresa.Nome, empresa.WhatsApp },
            empresaId = comanda.EmpresaId, // para o "← Mudar o pedido" voltar ao cardápio certo
            podeMudar = PodeMudar(comanda, DateTime.UtcNow),
            comanda.Numero,
            status = aberta ? "Recebido" : "Concluido",
            // Comanda fechada sem a loja marcar as etapas conta como entregue/concluída.
            etapa = aberta ? comanda.Etapa : EtapaPedido.Entregue,
            motoboy = comanda.Modo == ModoPedido.Entrega && comanda.Etapa == EtapaPedido.Pronto ? PrimeiroNome(comanda.Entregador) : null,
            comanda.SaiuEm,
            comanda.Modo,
            comanda.Mesa,
            comanda.NomeCliente,
            comanda.PagarPorPix,
            comanda.ClienteAvisouPix,
            itens,
            total,
            pix,
        });
    }

    // O cliente avisa que pagou o Pix. É só um aviso para a loja: quem confirma é a loja, olhando o banco.
    [HttpPost("acompanhar/{codigo}/paguei")]
    [EnableRateLimiting("publico")]
    public async Task<IActionResult> AvisarQuePagou(string codigo)
    {
        if (!CodigoValido(codigo))
            return NotFound(new { mensagem = "Pedido não encontrado." });
        var comanda = await Context.Comandas.IgnoreQueryFilters()
            .FirstOrDefaultAsync(c => c.CodigoPublico == codigo && c.Origem == OrigemComanda.Site);
        if (comanda is null || comanda.Status != StatusComanda.Aberta || !comanda.PagarPorPix)
            return NotFound(new { mensagem = "Pedido não encontrado ou já concluído." });
        comanda.ClienteAvisouPix = true;
        Context.EmpresaAtualId = comanda.EmpresaId;
        foreach (var pedidoDaComanda in await Context.Pedidos.Include(x => x.Historico).Where(x => x.ComandaId == comanda.Id).ToListAsync())
            PedidoFluxo.SincronizarPix(pedidoDaComanda, clienteAvisou: true, lojaConfirmou: false);
        await Context.SaveChangesAsync();
        return Ok(new { avisado = true });
    }

    private async Task<Comanda?> BuscarPeloCodigoAsync(string codigo)
    {
        if (!CodigoValido(codigo))
            return null;
        return await Context.Comandas.IgnoreQueryFilters().AsNoTracking()
            .Include(c => c.Itens).ThenInclude(i => i.Produto)
            .FirstOrDefaultAsync(c => c.CodigoPublico == codigo && c.Origem == OrigemComanda.Site);
    }

    // O cliente ainda muda o pedido pelo site: aberto, a loja não começou a preparar, ele não avisou que pagou o Pix e
    // faz pouco tempo que mandou. Depois disso, quem muda é a loja.
    public static bool PodeMudar(Comanda c, DateTime agoraUtc) =>
        c.Origem == OrigemComanda.Site && c.Status == StatusComanda.Aberta && c.Etapa == EtapaPedido.Recebido
        && !c.ClienteAvisouPix && c.VendaId is null && c.DataAbertura >= agoraUtc - JanelaParaMudar;

    // Para o cliente, só o primeiro nome de quem leva o pedido.
    public static string? PrimeiroNome(string? nome) =>
        string.IsNullOrWhiteSpace(nome) ? null : nome.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries)[0];

    public static bool CodigoValido(string? codigo) =>
        codigo is { Length: >= 16 and <= 40 } && codigo.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');

    public static string NovoCodigo() =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(16)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static string? Cortar(string? texto, int maximo)
    {
        var t = (texto ?? "").Trim();
        if (t.Length == 0) return null;
        return t.Length > maximo ? t[..maximo] : t;
    }
}
