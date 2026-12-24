using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Pix;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Interesses;

public record CriarInteresseRequest(string NomeCliente, string Celular, int Quantidade = 1);

// Consumo público (sem login) da Story: o produto nunca é identificado pelo
// Id, só pelo token opaco gerado em ProdutosController.GerarLinkStory.
[ApiController]
[Route("api/publico/interesses/{token}")]
[EnableRateLimiting("publico")]
// Página pública (sem login), de propósito: o login obrigatório por padrão não vale aqui.
[Microsoft.AspNetCore.Authorization.AllowAnonymous]
public class InteressePublicoController : ControllerBase
{
    private readonly AppDbContext Context;

    public InteressePublicoController(AppDbContext context)
    {
        Context = context;
    }

    private async Task<Produto?> BuscarProdutoAsync(string token)
    {
        var produto = await Context.Produtos.IgnoreQueryFilters().FirstOrDefaultAsync(p => p.LinkStoryToken == token);
        if (produto is null && LinkCurto.Codigo(token) is { } codigo)
        {
            // Link curto: /p/mini-jesus-92a29738. Só o código do fim vale (o nome é enfeite, pode mudar).
            var achados = await Context.Produtos.IgnoreQueryFilters()
                .Where(p => p.LinkStoryToken != null && p.LinkStoryToken.StartsWith(codigo)).Take(2).ToListAsync();
            produto = achados.Count == 1 ? achados[0] : null;
        }
        if (produto is null)
            return null;

        Context.EmpresaAtualId = produto.EmpresaId;
        return produto;
    }

    // O pedido de interesse cai na tela Interesses. Se a empresa não tem esse módulo (ex.: lanchonete ou salão com
    // geladeira), o pedido ficaria perdido numa tela que ela nem vê; então o link não aceita pedidos.
    // Empresa antiga, sem configuração de módulos, continua com tudo liberado.
    private async Task<bool> InteressesLigadoAsync(int empresaId)
    {
        var temConfiguracao = await Context.ModulosEmpresa.AnyAsync(m => m.EmpresaId == empresaId);
        return !temConfiguracao || await Context.ModulosEmpresa.AnyAsync(m => m.EmpresaId == empresaId && m.Modulo == Modulo.Interesses && m.Habilitado);
    }

    [HttpGet]
    public async Task<IActionResult> Obter(string token)
    {
        var produto = await BuscarProdutoAsync(token);
        if (produto is null)
            return NotFound(new { mensagem = "Link inválido." });

        var empresa = await Context.Empresas.FirstOrDefaultAsync(e => e.Id == produto.EmpresaId);
        var disponivel = produto.Ativo && produto.LinkStoryAtivo && await Combos.EstoqueParaVenderAsync(Context, produto) > 0 && await InteressesLigadoAsync(produto.EmpresaId);

        // Combo: o que vem dentro ("Saquinho + 2 Jesus + Folha"), para a cliente saber o que está levando.
        string? itensDoCombo = null;
        if (produto.EhCombo && produto.MostrarItensCombo)
        {
            var itens = await Context.ItensCombo.IgnoreQueryFilters().AsNoTracking()
                .Where(i => i.ComboId == produto.Id && i.EmpresaId == produto.EmpresaId)
                .OrderBy(i => i.Id)
                .Select(i => new { i.Produto.Nome, i.Quantidade })
                .ToListAsync();
            itensDoCombo = itens.Count == 0 ? null : string.Join(" + ", itens.Select(i => i.Quantidade > 1 ? $"{i.Quantidade} {i.Nome}" : i.Nome));
        }

        // Pix da loja com o total certo de cada opção (1 unidade e cada "N por R$ X"): a cliente escolhe e já paga.
        // A chave é a mesma que a loja usa no caixa e nas cobranças; o dinheiro cai direto na conta dela.
        var faixas = PrecoPorQuantidade.Ler(produto.FaixasPrecoJson);
        object? pix = null;
        var pixDaLoja = disponivel ? await PixDaLoja.ObterAsync(Context, produto.EmpresaId) : null;
        if (pixDaLoja is not null)
        {
            var quantidades = new[] { 1 }.Concat(faixas.Select(f => f.Quantidade)).Where(q => q >= 1).Distinct().OrderBy(q => q);
            pix = new
            {
                recebedor = pixDaLoja.NomeRecebedor,
                opcoes = quantidades.Select(q =>
                {
                    var total = PrecoPorQuantidade.Total(produto.Preco, faixas, q);
                    return new { quantidade = q, total, copiaECola = total > 0 ? PixDaLoja.Gerar(pixDaLoja, total, $"LINK{produto.Id}Q{q}") : null };
                }).Where(o => o.copiaECola is not null).ToList(),
            };
        }

        return Ok(new
        {
            disponivel,
            mensagem = disponivel ? null : "Essa peça não está mais disponível.",
            empresaNome = empresa?.Nome,
            produtoNome = produto.Nome,
            preco = produto.Preco,
            fotoUrl = produto.FotoUrl,
            // Preço por quantidade ("2 por R$ 25") e o WhatsApp da loja, para o botão "Quero" abrir a conversa.
            faixasPreco = faixas,
            itensDoCombo,
            frase = produto.Frase,
            whatsApp = disponivel ? empresa?.WhatsApp : null,
            pix,
        });
    }

    [HttpPost]
    public async Task<IActionResult> Criar(string token, CriarInteresseRequest request)
    {
        var produto = await BuscarProdutoAsync(token);
        if (produto is null)
            return NotFound(new { mensagem = "Link inválido." });

        if (!produto.Ativo || !produto.LinkStoryAtivo || await Combos.EstoqueParaVenderAsync(Context, produto) <= 0 || !await InteressesLigadoAsync(produto.EmpresaId))
            return Conflict(new { mensagem = "Essa peça não está mais disponível." });

        if (string.IsNullOrWhiteSpace(request.NomeCliente))
            return BadRequest(new { mensagem = "Informe seu nome." });
        if (Campos.NomeDePessoa(request.NomeCliente, "o seu nome") is { } erroNome)
            return BadRequest(new { mensagem = erroNome });

        // A cliente escolhe na página "1 por R$ 15" ou uma das ofertas ("2 por R$ 25"). Outra quantidade não vale.
        var faixas = PrecoPorQuantidade.Ler(produto.FaixasPrecoJson);
        var quantidade = request.Quantidade < 1 ? 1 : request.Quantidade;
        if (quantidade != 1 && !faixas.Any(f => f.Quantidade == quantidade))
            return BadRequest(new { mensagem = "Escolha uma das opções de preço." });
        if (await Combos.EstoqueParaVenderAsync(Context, produto) < quantidade)
            return Conflict(new { mensagem = $"No momento só tem {await Combos.EstoqueParaVenderAsync(Context, produto)} disponível. Escolha uma quantidade menor." });

        var telefoneNormalizado = TelefoneUtil.Normalizar(request.Celular);
        if (telefoneNormalizado is null)
            return BadRequest(new { mensagem = "Informe um celular válido." });

        var cliente = await BuscaCliente.PorCelularAsync(Context, telefoneNormalizado);
        if (cliente is null)
        {
            cliente = new Cliente
            {
                EmpresaId = produto.EmpresaId,
                Nome = request.NomeCliente.Trim(),
                Telefone = request.Celular.Trim(),
            };
            Context.Clientes.Add(cliente);
            await Context.SaveChangesAsync();
        }

        // Clique duplicado / retry de rede pro mesmo produto+cliente: devolve o
        // interesse já criado em vez de registrar outro igual.
        var jaExistente = await Context.Interesses.FirstOrDefaultAsync(i =>
            i.ProdutoId == produto.Id &&
            i.ClienteId == cliente.Id &&
            i.DataCriacao > DateTime.UtcNow.AddMinutes(-1));
        if (jaExistente is not null)
        {
            return Ok(new { jaExistente.Id, mensagem = "Interesse registrado! A loja pode demorar um pouco para responder." });
        }

        var interesse = new Interesse
        {
            EmpresaId = produto.EmpresaId,
            ProdutoId = produto.Id,
            ProdutoNome = produto.Nome,
            ProdutoPreco = PrecoPorQuantidade.Total(produto.Preco, faixas, quantidade),
            Quantidade = quantidade,
            ClienteId = cliente.Id,
            Status = StatusInteresse.Novo,
        };
        Context.Interesses.Add(interesse);
        await Context.SaveChangesAsync();

        return Ok(new { interesse.Id, mensagem = "Interesse registrado! A loja pode demorar um pouco para responder." });
    }
}

// Link curto do produto: o nome vira enfeite e só os 8 primeiros caracteres do código contam.
public static class LinkCurto
{
    public const int Tamanho = 8;

    public static string? Codigo(string? texto)
    {
        if (string.IsNullOrWhiteSpace(texto))
            return null;
        var fim = texto.Trim().ToLowerInvariant().Split('-').Last();
        return fim.Length == Tamanho && fim.All(Uri.IsHexDigit) ? fim : null;
    }
}
