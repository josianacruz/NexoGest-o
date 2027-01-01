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

// Gelada: bebida do depósito que o cliente escolheu gelada (true) ou natural (false). Nos outros produtos, ignorado.
public record ItemPedidoOnline(int ProdutoId, int Quantidade, bool? Gelada = null);
public record PedidoOnlineRequest(
    string? NomeCliente,
    string? Celular,
    ModoPedido? Modo,
    string? Mesa,
    string? Endereco,
    string? Observacao,
    bool PagarPorPix,
    List<ItemPedidoOnline>? Itens,
    string? TrocarCodigo = null, // o cliente voltou da tela do pedido e está mudando o que já mandou
    string? Chave = null, // chave aleatória de cada envio: o mesmo envio repetido (toque duplo) não soma duas vezes na mesa
    bool MesaDoQrCode = false, // a mesa veio do QR Code colado na mesa (não digitada): o pedido entra na conta da mesa
    string? Bairro = null, // entrega: o bairro da lista da loja (a taxa vem dele)
    bool ConfirmouIdade = false); // marcou "tenho 18 anos ou mais" (quando a loja pede)
public record ChamarRequest(ChamadoMesa? Tipo);
public record LinhaDoPedido(int ProdutoId, int Quantidade, bool? Gelada);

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
        if (config is null || !config.Ativo || !(ComerNoLocal(empresa, config) || config.AceitaRetirar || config.AceitaEntrega))
            return null;
        return (empresa, config);
    }

    // Depósito (Comércio): entrega ou retirada de bebida, não tem "comer aqui". Lanchonete, bar e restaurante seguem a dona.
    internal static bool EhDeposito(Empresa e) => e.TipoNegocio == TipoNegocio.Comercio;
    internal static bool ComerNoLocal(Empresa e, ConfiguracaoPedidoOnline c) => c.AceitaNoLocal && !EhDeposito(e);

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
                ? p.ItensCombo.Any() && p.ItensCombo.All(i => i.Ml > 0
                    ? i.Produto.Estoque * (decimal)i.Produto.ConteudoMl + i.Produto.EstoqueMl >= i.Ml
                    : i.Produto.Estoque >= i.Quantidade)
                : p.Estoque > 0))
            .OrderBy(p => p.Categoria).ThenBy(p => p.Nome)
            .Take(200)
            .Select(p => new { p.Id, p.Nome, p.Preco, p.Categoria, p.FotoUrl, p.FaixasPrecoJson, p.Frase, p.AtributosJson, p.EhCombo, p.MostrarItensCombo })
            .ToListAsync();
        var deposito = EhDeposito(empresa);
        // Kit (combo): sem frase, a descrição mostra o que vem dentro ("1x Whisky + 2x Energético + 1x Gelo").
        var idsDosKits = lidos.Where(p => p.EhCombo && p.MostrarItensCombo).Select(p => p.Id).ToList();
        var dentroDosKits = idsDosKits.Count == 0 ? new Dictionary<int, string>() : (await Context.ItensCombo.AsNoTracking()
                .Where(i => idsDosKits.Contains(i.ComboId))
                .OrderBy(i => i.Id) // na ordem em que a dona montou o kit
                .Select(i => new { i.ComboId, i.Quantidade, i.Ml, i.Produto.Nome })
                .ToListAsync())
            .GroupBy(i => i.ComboId)
            .ToDictionary(g => g.Key, g => string.Join(" + ", g.Select(i => i.Ml > 0 ? $"{i.Nome} ({i.Ml} ml)" : $"{i.Quantidade}x {i.Nome}")));
        // Descrição curta embaixo do nome: a frase do produto ou, na comida, os ingredientes.
        var itens = lidos.Select(p => new
        {
            p.Id,
            p.Nome,
            p.Preco,
            // Kit sem categoria entra em "Kits", que aparece primeiro no cardápio.
            Categoria = p.EhCombo && string.IsNullOrWhiteSpace(p.Categoria) ? CategoriaDosKits : p.Categoria,
            p.FotoUrl,
            faixasPreco = PrecoPorQuantidade.Ler(p.FaixasPrecoJson),
            descricao = DescricaoDoItem(p.Frase, p.AtributosJson) ?? dentroDosKits.GetValueOrDefault(p.Id),
            kit = p.EhCombo,
            escolheGelada = BebidaGelada.Escolhe(deposito, p.AtributosJson, p.Nome, p.Categoria),
        })
        .OrderBy(p => p.Categoria == CategoriaDosKits ? 0 : 1) // estável: o resto segue a ordem por categoria e nome
        .ToList();

        var horarios = RegrasDaEntrega.LerHorarios(config.HorariosJson);
        Response.Headers.CacheControl = "no-store";
        return Ok(new
        {
            loja = new { empresa.Nome, empresa.WhatsApp },
            config.Aviso,
            corCardapio = config.CorCardapio,
            linkDaLoja = config.LinkDaLoja,
            modos = new { noLocal = ComerNoLocal(empresa, config), retirar = config.AceitaRetirar, entrega = config.AceitaEntrega },
            deposito,
            tempoEntrega = TempoDeEntrega(config),
            temPix = await PixDaLoja.ObterAsync(Context, empresaId) is not null,
            aberta = RegrasDaEntrega.EstaAberta(horarios, DateTime.UtcNow),
            quandoAbre = RegrasDaEntrega.QuandoAbre(horarios, DateTime.UtcNow),
            horarios,
            confirmarIdade = config.ConfirmarIdade,
            // Fidelidade: "a cada 10 pedidos, ganhe R$ 10" (o cardápio mostra a regra; o desconto entra sozinho no pedido).
            fidelidade = Fidelidade.Ligada(config) ? new { pedidos = config.FidelidadePedidos, desconto = config.FidelidadeDesconto } : null,
            entrega = config.AceitaEntrega ? new
            {
                pedidoMinimo = config.PedidoMinimo,
                bairros = RegrasDaEntrega.LerBairros(config.TaxasPorBairroJson),
                taxaOutrosBairros = config.TaxaOutrosBairros,
            } : null,
            itens,
        });
    }

    // Link com o nome da loja (site/deposito-mg): descobre qual loja é, para a página abrir o cardápio dela.
    [HttpGet("loja/{link}")]
    [EnableRateLimiting("publico-leitura")]
    public async Task<IActionResult> LojaPeloLink(string link)
    {
        var normalizado = LinkDaLoja.Normalizar(link);
        if (normalizado.Length == 0 || normalizado != (link ?? "").ToLowerInvariant())
            return NotFound(new { mensagem = "Não achamos essa loja. Confira o link." });
        var empresaId = await Context.ConfiguracoesPedidoOnline.AsNoTracking()
            .Where(c => c.LinkDaLoja == normalizado).Select(c => (int?)c.EmpresaId).FirstOrDefaultAsync();
        if (empresaId is null)
            return NotFound(new { mensagem = "Não achamos essa loja. Confira o link." });
        if (await LojaAbertaAsync(empresaId.Value) is null)
            return NotFound(new { mensagem = "Esta loja não está recebendo pedidos pelo site agora." });
        Response.Headers.CacheControl = "no-store";
        return Ok(new { empresaId = empresaId.Value });
    }

    public const string CategoriaDosKits = "Kits";

    // "30 a 45 min" que a dona pôs nas regras da entrega. Sem tempo: null (a página não mostra previsão).
    internal static object? TempoDeEntrega(ConfiguracaoPedidoOnline c) =>
        c.TempoEntregaMin is > 0 && c.TempoEntregaMax is > 0 ? new { min = c.TempoEntregaMin.Value, max = Math.Max(c.TempoEntregaMin.Value, c.TempoEntregaMax.Value) }
        : c.TempoEntregaMin is > 0 || c.TempoEntregaMax is > 0 ? new { min = c.TempoEntregaMin ?? c.TempoEntregaMax!.Value, max = c.TempoEntregaMax ?? c.TempoEntregaMin!.Value }
        : null;

    internal static string? DescricaoDoItem(string? frase, string? atributosJson)
    {
        if (!string.IsNullOrWhiteSpace(frase))
            return frase.Trim();
        if (string.IsNullOrWhiteSpace(atributosJson))
            return null;
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(atributosJson);
            if (doc.RootElement.ValueKind == System.Text.Json.JsonValueKind.Object
                && doc.RootElement.TryGetProperty("ingredientes", out var ing)
                && ing.ValueKind == System.Text.Json.JsonValueKind.String
                && !string.IsNullOrWhiteSpace(ing.GetString()))
                return ing.GetString()!.Trim();
        }
        catch (System.Text.Json.JsonException)
        {
        }
        return null;
    }

    [HttpPost("{empresaId:int}/pedido")]
    [EnableRateLimiting("publico")]
    public async Task<IActionResult> Pedir(int empresaId, PedidoOnlineRequest request)
    {
        var loja = await LojaAbertaAsync(empresaId);
        if (loja is null)
            return NotFound(new { mensagem = "Esta loja não está recebendo pedidos pelo site agora." });
        var (empresaDoPedido, config) = loja.Value;
        var horariosDaLoja = RegrasDaEntrega.LerHorarios(config.HorariosJson);
        if (!CodigoValido(request.TrocarCodigo) && !RegrasDaEntrega.EstaAberta(horariosDaLoja, DateTime.UtcNow))
            return BadRequest(new { mensagem = $"A loja está fechada agora. {RegrasDaEntrega.QuandoAbre(horariosDaLoja, DateTime.UtcNow) ?? ""}".Trim() });
        if (config.ConfirmarIdade && !request.ConfirmouIdade)
            return BadRequest(new { mensagem = "Confirme que você tem 18 anos ou mais para pedir." });

        var nome = Cortar(request.NomeCliente, 80);
        if (nome is null)
            return BadRequest(new { mensagem = "Informe seu nome." });

        var modo = request.Modo;
        if (modo is null || !Enum.IsDefined(modo.Value))
            return BadRequest(new { mensagem = "Escolha como quer receber o pedido." });
        var aceito = modo switch
        {
            ModoPedido.NoLocal => ComerNoLocal(empresaDoPedido, config),
            ModoPedido.Retirar => config.AceitaRetirar,
            _ => config.AceitaEntrega,
        };
        if (!aceito)
            return BadRequest(new { mensagem = "A loja não está aceitando esse jeito de receber agora." });

        var celular = Cortar(request.Celular, 20);
        var mesa = modo == ModoPedido.NoLocal ? MesaDaComanda.Normalizar(request.Mesa) : null;
        // Pedido da mesa (QR Code colado na mesa): entra na conta da mesa e é pago no fim, em "Pedir a conta".
        var contaDaMesa = mesa is not null && request.MesaDoQrCode;
        var pagarPorPix = request.PagarPorPix && !contaDaMesa;
        var chave = ChaveValida(request.Chave) ? request.Chave : null;
        var endereco = modo == ModoPedido.Entrega ? Cortar(request.Endereco, 200) : null;
        if (modo == ModoPedido.Entrega && endereco is null)
            return BadRequest(new { mensagem = "Informe o endereço da entrega." });
        if (modo == ModoPedido.Entrega && celular is null)
            return BadRequest(new { mensagem = "Informe um celular para a entrega." });
        if (pagarPorPix && await PixDaLoja.ObterAsync(Context, empresaId) is null)
            return BadRequest(new { mensagem = "A loja não recebe Pix pelo site agora. Escolha pagar na hora." });

        var linhas = (request.Itens ?? new List<ItemPedidoOnline>())
            .Where(i => i.Quantidade > 0)
            .GroupBy(i => new { i.ProdutoId, i.Gelada })
            .Select(g => new LinhaDoPedido(g.Key.ProdutoId, g.Sum(i => i.Quantidade), g.Key.Gelada))
            .ToList();
        if (linhas.Count == 0)
            return BadRequest(new { mensagem = "Escolha pelo menos um item." });
        if (linhas.Count > MaximoDeLinhas || linhas.Any(l => l.Quantidade > MaximoPorItem))
            return BadRequest(new { mensagem = $"Peça no máximo {MaximoPorItem} de cada item." });

        Context.EmpresaAtualId = empresaId;
        var ids = linhas.Select(l => l.ProdutoId).Distinct().ToList();
        var produtos = await Context.Produtos.AsNoTracking()
            .Where(p => ids.Contains(p.Id) && p.Ativo && !p.Excluido)
            .Select(p => new { p.Id, p.Nome, p.Preco, p.Estoque, p.EhCombo, p.FaixasPrecoJson, p.AtributosJson, p.Categoria })
            .ToListAsync();
        if (produtos.Count != ids.Count)
            return BadRequest(new { mensagem = "Algum item saiu do cardápio. Atualize a página e peça de novo." });

        // Gelada ou natural: só nas bebidas em que a loja oferece a escolha (sem escolha do cliente, vai gelada).
        // Nos outros produtos a escolha é ignorada. Gelada e natural do mesmo produto viram duas linhas.
        linhas = linhas
            .Select(l =>
            {
                var p = produtos.First(x => x.Id == l.ProdutoId);
                var escolhe = BebidaGelada.Escolhe(EhDeposito(empresaDoPedido), p.AtributosJson, p.Nome, p.Categoria);
                return l with { Gelada = escolhe ? l.Gelada ?? true : null };
            })
            .GroupBy(l => new { l.ProdutoId, l.Gelada })
            .Select(g => new LinhaDoPedido(g.Key.ProdutoId, g.Sum(l => l.Quantidade), g.Key.Gelada))
            .ToList();
        if (linhas.GroupBy(l => l.ProdutoId).Any(g => g.Sum(l => l.Quantidade) > MaximoPorItem))
            return BadRequest(new { mensagem = $"Peça no máximo {MaximoPorItem} de cada item." });
        // Estoque e preço contam o produto inteiro (gelada + natural juntas).
        var porProduto = linhas.GroupBy(l => l.ProdutoId).Select(g => (ProdutoId: g.Key, Quantidade: g.Sum(l => l.Quantidade))).ToList();

        // Estoque: combo conta pelos itens de dentro (o mesmo que a comanda baixa ao fechar).
        var combos = await Combos.CarregarAsync(Context, ids);
        var baixas = Combos.BaixasDeEstoque(porProduto, combos);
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

        // Copão: a dose em ml (ou g) da ficha também precisa ter, senão a comanda não fecha depois.
        var combosMl = await Combos.CarregarMlAsync(Context, ids);
        foreach (var (produtoId, ml) in Combos.BaixasMl(porProduto, combosMl))
        {
            var garrafa = await Context.Produtos.AsNoTracking().FirstOrDefaultAsync(p => p.Id == produtoId);
            if (garrafa is null || Combos.MlDisponivel(garrafa) < ml)
                return BadRequest(new { mensagem = $"Não temos {garrafa?.Nome ?? "um dos itens"} para montar tudo o que você pediu. Tire um pouco e peça de novo." });
        }

        // Mesma conta da comanda ao fechar: preço por quantidade, se a loja usa.
        var total = porProduto.Sum(l =>
        {
            var p = produtos.First(x => x.Id == l.ProdutoId);
            return PrecoPorQuantidade.Total(p.Preco, PrecoPorQuantidade.Ler(p.FaixasPrecoJson), l.Quantidade);
        });
        var observacao = Cortar(request.Observacao, 200);

        // Entrega: taxa do bairro e pedido mínimo (o mínimo conta só os itens, sem a taxa).
        decimal taxaEntrega = 0;
        string? bairro = null;
        if (modo == ModoPedido.Entrega)
        {
            var bairros = RegrasDaEntrega.LerBairros(config.TaxasPorBairroJson);
            if (bairros.Count > 0 && string.IsNullOrWhiteSpace(request.Bairro))
                return BadRequest(new { mensagem = "Escolha o seu bairro." });
            var (taxa, nomeDoBairro) = RegrasDaEntrega.TaxaPara(config, Cortar(request.Bairro, 60));
            if (taxa is null)
                return BadRequest(new { mensagem = "A loja não entrega nesse bairro. Escolha retirar ou fale com a loja." });
            taxaEntrega = taxa.Value;
            bairro = nomeDoBairro;
            if (config.PedidoMinimo is { } minimo && total < minimo)
                return BadRequest(new { mensagem = $"O pedido mínimo para entrega é {Reais(minimo)}. Falta {Reais(minimo - total)}." });
        }
        var totalComTaxa = total + taxaEntrega;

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
                        mensagem = antigo.PedidosNaMesa > 1
                            ? $"Outra pessoa da mesa já pediu junto, então o pedido nº {antigo.Numero} não muda mais por aqui. Peça só o que faltar, que entra na conta da mesa, ou fale com o atendente."
                            : $"A loja já começou o seu pedido nº {antigo.Numero}, então ele não muda mais por aqui. Fale com a loja ou faça um pedido novo.",
                        numero = antigo.Numero,
                        codigo = antigo.CodigoPublico,
                    });
                antigo.NomeCliente = nome;
                antigo.Celular = celular;
                antigo.Modo = modo;
                antigo.Mesa = mesa;
                antigo.Endereco = endereco;
                antigo.Bairro = bairro;
                antigo.TaxaEntrega = taxaEntrega;
                antigo.ConfirmouIdade = request.ConfirmouIdade;
                antigo.Observacao = observacao;
                antigo.PagarPorPix = pagarPorPix;
                if (!contaDaMesa)
                {
                    antigo.PedidosNaMesa = 0;
                    antigo.AguardandoAceite = false;
                }
                else if (antigo.PedidosNaMesa == 0)
                {
                    antigo.PedidosNaMesa = 1;
                    antigo.AguardandoAceite = config.ConfirmarPrimeiroPedidoDaMesa;
                }
                // O desconto da fidelidade que o pedido já tinha continua (nunca mais do que os itens novos).
                antigo.DescontoFidelidade = contaDaMesa ? 0 : Math.Min(antigo.DescontoFidelidade, total);
                Context.ItensComanda.RemoveRange(antigo.Itens);
                foreach (var l in linhas)
                    Context.ItensComanda.Add(new ItemComanda { ComandaId = antigo.Id, ProdutoId = l.ProdutoId, Quantidade = l.Quantidade, Gelada = l.Gelada });
                await Context.SaveChangesAsync();
                return Ok(new { numero = antigo.Numero, codigo = antigo.CodigoPublico, total = totalComTaxa - antigo.DescontoFidelidade, taxaEntrega, descontoFidelidade = antigo.DescontoFidelidade, repetido = false, mudado = true });
            }
            // Pedido já fechado ou cancelado pela loja: segue como pedido novo.
        }

        // O mesmo envio chegou de novo (toque duplo ou a internet repetiu): volta o pedido que ele já fez, sem somar.
        if (chave is not null)
        {
            var jaVeio = await Context.Comandas
                .Where(c => c.Status == StatusComanda.Aberta && c.UltimaChaveDoPedido == chave)
                .Select(c => new { c.Numero, c.CodigoPublico, c.Mesa, c.AguardandoAceite })
                .FirstOrDefaultAsync();
            if (jaVeio is not null)
                return Ok(new { numero = jaVeio.Numero, codigo = jaVeio.CodigoPublico, total = totalComTaxa, taxaEntrega, repetido = true, mesa = jaVeio.Mesa, aguardandoAceite = jaVeio.AguardandoAceite });
        }

        // Mesa que já tem conta aberta: o pedido novo entra nela (a mesa 3 que pede duas vezes tem uma comanda só).
        if (contaDaMesa)
        {
            var daMesa = await Context.Comandas.Include(c => c.Itens)
                .Where(c => c.Status == StatusComanda.Aberta && c.Origem == OrigemComanda.Site && c.Modo == ModoPedido.NoLocal && c.Mesa == mesa && c.PedidosNaMesa > 0)
                .OrderBy(c => c.DataAbertura)
                .FirstOrDefaultAsync();
            if (daMesa is not null)
            {
                foreach (var l in linhas)
                {
                    var existente = daMesa.Itens.FirstOrDefault(i => i.ProdutoId == l.ProdutoId && i.Gelada == l.Gelada);
                    if (existente is not null)
                        existente.Quantidade += l.Quantidade;
                    else
                        Context.ItensComanda.Add(new ItemComanda { ComandaId = daMesa.Id, ProdutoId = l.ProdutoId, Quantidade = l.Quantidade, Gelada = l.Gelada });
                }
                daMesa.PedidosNaMesa = Math.Max(1, daMesa.PedidosNaMesa) + 1;
                daMesa.Etapa = EtapaPedido.Recebido; // chegou coisa nova para preparar
                daMesa.ContaPedidaEm = null; // a conta mudou: se quiser pagar, pede de novo e vê o total novo
                daMesa.UltimaChaveDoPedido = chave;
                if (observacao is not null)
                    daMesa.Observacao = MesaDaComanda.JuntarObservacao(daMesa.Observacao, $"{nome}: {observacao}");
                await Context.SaveChangesAsync();
                return Ok(new { numero = daMesa.Numero, codigo = daMesa.CodigoPublico, total, repetido = false, mesa, juntou = true, aguardandoAceite = daMesa.AguardandoAceite });
            }
        }

        // Toque duplo, internet que oscila ou "enviar" de novo: o mesmo pedido em menos de 2 minutos volta o que já existe,
        // com as escolhas que o cliente mandou agora (se trocou Pix agora por pagar na hora, o QR não aparece mais).
        var desde = DateTime.UtcNow - JanelaDeRepeticao;
        var recentes = await Context.Comandas.Include(c => c.Itens)
            .Where(c => c.Origem == OrigemComanda.Site && c.Status == StatusComanda.Aberta && c.DataAbertura >= desde
                        && c.NomeCliente == nome && c.Celular == celular && c.Modo == modo)
            .ToListAsync();
        var igual = recentes.FirstOrDefault(r => r.Itens.Count == linhas.Count && linhas.All(l => r.Itens.Any(i => i.ProdutoId == l.ProdutoId && i.Quantidade == l.Quantidade && i.Gelada == l.Gelada)));
        if (igual is not null)
        {
            if (PodeMudar(igual, DateTime.UtcNow))
            {
                igual.Mesa = mesa;
                igual.Endereco = endereco;
                igual.Bairro = bairro;
                igual.TaxaEntrega = taxaEntrega;
                igual.Observacao = observacao;
                igual.PagarPorPix = pagarPorPix;
                await Context.SaveChangesAsync();
            }
            return Ok(new { numero = igual.Numero, codigo = igual.CodigoPublico, total = totalComTaxa, taxaEntrega, repetido = true });
        }

        // Fidelidade: o cliente juntou os pedidos (pelo celular) e este ganha o desconto. Na conta da mesa não entra.
        var descontoFidelidade = contaDaMesa ? 0 : Fidelidade.DescontoPara(config, await Fidelidade.SituacaoAsync(Context, config, celular), total);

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
            Bairro = bairro,
            TaxaEntrega = taxaEntrega,
            ConfirmouIdade = request.ConfirmouIdade,
            Observacao = observacao,
            PagarPorPix = pagarPorPix,
            DescontoFidelidade = descontoFidelidade,
            PedidosNaMesa = contaDaMesa ? 1 : 0,
            AguardandoAceite = contaDaMesa && config.ConfirmarPrimeiroPedidoDaMesa,
            UltimaChaveDoPedido = chave,
        };
        foreach (var l in linhas)
            comanda.Itens.Add(new ItemComanda { ProdutoId = l.ProdutoId, Quantidade = l.Quantidade, Gelada = l.Gelada });
        Context.Comandas.Add(comanda);
        await Context.SaveChangesAsync();

        return Ok(new { numero = comanda.Numero, codigo = comanda.CodigoPublico, total = totalComTaxa - descontoFidelidade, taxaEntrega, descontoFidelidade, repetido = false, mesa, aguardandoAceite = comanda.AguardandoAceite });
    }

    private async Task<object?> CartaoAsync(ConfiguracaoPedidoOnline config, Comanda comanda)
    {
        var s = await Fidelidade.SituacaoAsync(Context, config, comanda.Celular);
        if (s is null) return null;
        return new { pedidos = config.FidelidadePedidos, desconto = config.FidelidadeDesconto, noCartao = Math.Min(s.NoCartao, s.Meta), faltam = s.Faltam };
    }

    internal static string Reais(decimal v) => v.ToString("C2", System.Globalization.CultureInfo.GetCultureInfo("pt-BR")).Replace('\u00a0', ' ');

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
        var configDaLoja = await Context.ConfiguracoesPedidoOnline.IgnoreQueryFilters().AsNoTracking()
            .FirstOrDefaultAsync(c => c.EmpresaId == comanda.EmpresaId);
        var itens = comanda.Itens.Select(i => new
        {
            i.ProdutoId, // para o "Mudar o pedido" montar o carrinho de novo em outro aparelho
            Nome = BebidaGelada.NomeComEscolha(i.Produto.Nome, i.Gelada),
            i.Gelada,
            i.Quantidade,
            i.Produto.Preco,
            subtotal = PrecoPorQuantidade.Total(i.Produto.Preco, PrecoPorQuantidade.Ler(i.Produto.FaixasPrecoJson), i.Quantidade),
        }).ToList();
        var total = itens.Sum(i => i.subtotal) + comanda.TaxaEntrega - comanda.DescontoFidelidade;
        var aberta = comanda.Status == StatusComanda.Aberta;
        var contaDaMesa = MesaDaComanda.EhContaDaMesa(comanda);

        object? pix = null;
        if (aberta && MesaDaComanda.MostraPix(comanda) && pixDaLoja is not null && total > 0)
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
            deposito = EhDeposito(empresa), // depósito: "separando" em vez de "preparando"
            podeMudar = PodeMudar(comanda, DateTime.UtcNow),
            comanda.Numero,
            status = aberta ? "Recebido" : "Concluido",
            // Comanda fechada sem a loja marcar as etapas conta como entregue/concluída.
            etapa = aberta ? comanda.Etapa : EtapaPedido.Entregue,
            motoboy = comanda.Modo == ModoPedido.Entrega && comanda.Etapa == EtapaPedido.Pronto ? PrimeiroNome(comanda.Entregador) : null,
            comanda.SaiuEm,
            // Previsão da entrega: a página soma o tempo da loja ("30 a 45 min") à hora do pedido.
            pedidoEm = comanda.DataAbertura,
            tempoEntrega = comanda.Modo == ModoPedido.Entrega && configDaLoja is not null ? TempoDeEntrega(configDaLoja) : null,
            comanda.Modo,
            comanda.Mesa,
            comanda.NomeCliente,
            comanda.PagarPorPix,
            comanda.ClienteAvisouPix,
            itens,
            taxaEntrega = comanda.TaxaEntrega,
            descontoFidelidade = comanda.DescontoFidelidade, // já tirado do total
            // Cartão fidelidade do cliente (só pelo link secreto do pedido): quantos faltam para o próximo desconto.
            fidelidade = configDaLoja is not null && Fidelidade.Ligada(configDaLoja) && !contaDaMesa
                ? await CartaoAsync(configDaLoja, comanda)
                : null,
            comanda.Bairro,
            total,
            pix,
            // Mesa pelo QR Code: a página mostra "Chamar o garçom" e "Pedir a conta".
            contaDaMesa,
            pedidosNaMesa = comanda.PedidosNaMesa,
            aguardandoAceite = aberta && comanda.AguardandoAceite,
            garcomChamado = aberta && MesaDaComanda.ChamadoAberto(comanda) == ChamadoMesa.Garcom,
            contaPedida = aberta && comanda.ContaPedidaEm is not null,
        });
    }

    // O cliente da mesa chama o garçom ou pede a conta: a mesa acende na tela de Comandas, com som.
    [HttpPost("acompanhar/{codigo}/chamar")]
    [EnableRateLimiting("publico")]
    public async Task<IActionResult> Chamar(string codigo, ChamarRequest request)
    {
        if (!CodigoValido(codigo) || request.Tipo is null || !Enum.IsDefined(request.Tipo.Value))
            return NotFound(new { mensagem = "Pedido não encontrado." });
        var comanda = await Context.Comandas.IgnoreQueryFilters()
            .FirstOrDefaultAsync(c => c.CodigoPublico == codigo && c.Origem == OrigemComanda.Site);
        if (comanda is null || comanda.Status != StatusComanda.Aberta || !MesaDaComanda.EhContaDaMesa(comanda))
            return NotFound(new { mensagem = "Essa conta já foi fechada. Fale com o atendente." });
        var agora = DateTime.UtcNow;
        if (request.Tipo == ChamadoMesa.Conta)
            comanda.ContaPedidaEm = agora;
        else
            comanda.GarcomChamadoEm = agora;
        await Context.SaveChangesAsync();
        return Ok(new { chamado = request.Tipo });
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
        if (comanda is null || comanda.Status != StatusComanda.Aberta || !MesaDaComanda.MostraPix(comanda))
            return NotFound(new { mensagem = "Pedido não encontrado ou já concluído." });
        comanda.ClienteAvisouPix = true;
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
    // Na mesa, só enquanto ninguém mais pediu junto (trocar apagaria o que a outra pessoa pediu).
    public static bool PodeMudar(Comanda c, DateTime agoraUtc) =>
        c.Origem == OrigemComanda.Site && c.Status == StatusComanda.Aberta && c.Etapa == EtapaPedido.Recebido && c.PedidosNaMesa <= 1
        && !c.ClienteAvisouPix && c.VendaId is null && c.DataAbertura >= agoraUtc - JanelaParaMudar;

    // Para o cliente, só o primeiro nome de quem leva o pedido.
    public static string? PrimeiroNome(string? nome) =>
        string.IsNullOrWhiteSpace(nome) ? null : nome.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries)[0];

    public static bool CodigoValido(string? codigo) =>
        codigo is { Length: >= 16 and <= 40 } && codigo.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');

    public static bool ChaveValida(string? chave) =>
        chave is { Length: >= 8 and <= 40 } && chave.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');

    public static string NovoCodigo() =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(16)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static string? Cortar(string? texto, int maximo)
    {
        var t = (texto ?? "").Trim();
        if (t.Length == 0) return null;
        return t.Length > maximo ? t[..maximo] : t;
    }
}
