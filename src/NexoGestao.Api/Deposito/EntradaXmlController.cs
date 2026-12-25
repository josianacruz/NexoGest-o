using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Deposito;

// Como a dona quer cada item da nota: ligado a um produto (ProdutoId), produto novo (ProdutoId nulo) ou fora (Ignorar).
// UnidadesPorEmbalagem: a nota veio em caixa/fardo e o estoque conta unidade (caixa com 12 latas = 12).
public record ItemEntradaXml(int Indice, int? ProdutoId = null, bool Ignorar = false, int UnidadesPorEmbalagem = 1, decimal? PrecoVenda = null);
public record EntradaXmlRequest(string? Xml, List<ItemEntradaXml>? Itens = null, bool LancarBoletos = false);

// Entrada de mercadoria pelo XML da nota do fornecedor (dentro do Depósito): primeiro confere (nada grava), depois confirma.
// Cada item vira uma entrada no histórico de estoque, com o fornecedor e o número da nota, igual à entrada feita à mão.
// A mesma nota não entra duas vezes na loja (chave de 44 números). Os boletos da nota podem ir para Contas a pagar.
[ApiController]
[Route("api/empresas/{empresaId:int}/deposito/entrada-xml")]
[Authorize]
[RequestSizeLimit(4_000_000)]
public class EntradaXmlController : TenantControllerBase
{
    public EntradaXmlController(AppDbContext context) : base(context) { }

    public const int EmbalagemMaxima = 1000;

    private static readonly string[] Embalagens = { "CX", "FD", "FARDO", "PCT", "PC", "CJ", "DZ", "PAC", "CAIXA", "BD", "ENG" };
    private static bool PareceEmbalagem(string? unidade) => unidade is not null && Embalagens.Contains(unidade.Trim().ToUpperInvariant());

    // Pelo código de barras (mesmo de produto apagado, que volta); sem código, pelo nome igual. Combo e copão nunca recebem entrada.
    private async Task<Produto?> AcharAsync(ItemNotaFornecedor item)
    {
        if (item.CodigoBarras is not null)
        {
            var porCodigo = await Context.Produtos.FirstOrDefaultAsync(p => p.CodigoBarras == item.CodigoBarras && !p.EhCombo);
            if (porCodigo is not null) return porCodigo;
        }
        var nome = item.Nome.Trim().ToLower();
        return await Context.Produtos.FirstOrDefaultAsync(p => !p.Excluido && !p.EhCombo && p.Nome.ToLower() == nome);
    }

    [HttpPost("conferir")]
    public async Task<IActionResult> Conferir(int empresaId, EntradaXmlRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        if (empresa is null)
            return Forbid();
        var (erro, nota) = NotaFornecedorXml.Ler(request.Xml);
        if (erro is not null)
            return BadRequest(new { mensagem = erro });

        var jaImportada = await Context.NotasFornecedorImportadas.AnyAsync(n => n.Chave == nota!.Chave);
        var itens = new List<object>();
        for (var i = 0; i < nota!.Itens.Count; i++)
        {
            var item = nota.Itens[i];
            var achado = await AcharAsync(item);
            itens.Add(new
            {
                indice = i,
                item.Nome, item.CodigoBarras, item.Ncm, item.Unidade, item.Quantidade, item.CustoUnitario, item.ValorTotal,
                produtoId = achado?.Id,
                produtoNome = achado?.Nome,
                textoSaldo = achado is null ? null : Kardex.TextoSaldo(achado),
                precoAtual = achado?.Preco,
                emEmbalagem = PareceEmbalagem(item.Unidade),
            });
        }
        var produtos = await Context.Produtos.AsNoTracking().Where(p => !p.Excluido && !p.EhCombo).OrderBy(p => p.Nome)
            .Select(p => new { p.Id, p.Nome }).ToListAsync();
        return Ok(new
        {
            nota.Chave, nota.Fornecedor, nota.Numero, nota.ValorTotal, jaImportada, itens,
            duplicatas = nota.Duplicatas,
            podeLancarBoletos = DepositoController.PodeAutorizar(PapelAtual),
            produtos,
        });
    }

    [HttpPost("confirmar")]
    public async Task<IActionResult> Confirmar(int empresaId, EntradaXmlRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        if (empresa is null)
            return Forbid();
        var (erro, nota) = NotaFornecedorXml.Ler(request.Xml);
        if (erro is not null)
            return BadRequest(new { mensagem = erro });
        if (await Context.NotasFornecedorImportadas.AnyAsync(n => n.Chave == nota!.Chave))
            return Conflict(new { mensagem = "Essa nota já entrou no estoque. Nada foi lançado de novo." });
        var escolhas = (request.Itens ?? new()).GroupBy(e => e.Indice).ToDictionary(g => g.Key, g => g.Last());
        if (escolhas.Values.Any(e => e.Indice < 0 || e.Indice >= nota!.Itens.Count || e.UnidadesPorEmbalagem is < 1 or > EmbalagemMaxima || e.PrecoVenda is < 0 || e.PrecoVenda > Campos.ValorMaximo))
            return BadRequest(new { mensagem = "Confira os itens: a quantidade por embalagem vai de 1 a 1000." });

        await using var transacao = Context.Database.IsRelational() ? await Context.Database.BeginTransactionAsync() : null;
        var entradas = 0;
        var novos = 0;
        var fornecedor = nota!.Fornecedor;
        var numero = nota.Numero is { Length: > 0 } n ? (n.Length > MovimentacaoEstoque.MaxNotaFiscal ? n[..MovimentacaoEstoque.MaxNotaFiscal] : n) : null;
        for (var i = 0; i < nota.Itens.Count; i++)
        {
            var item = nota.Itens[i];
            var escolha = escolhas.GetValueOrDefault(i) ?? new ItemEntradaXml(i, (await AcharAsync(item))?.Id);
            if (escolha.Ignorar)
                continue;
            var unidades = (int)Math.Round(item.Quantidade * escolha.UnidadesPorEmbalagem, MidpointRounding.AwayFromZero);
            if (unidades < 1 || Campos.Quantidade(unidades, "a quantidade") is not null)
                continue;
            var totalItem = item.ValorTotal > 0 ? item.ValorTotal : item.CustoUnitario * item.Quantidade;
            var custo = decimal.Round(totalItem / unidades, 4);

            Produto produto;
            if (escolha.ProdutoId is { } id)
            {
                var travado = await Kardex.TravarAsync(Context, id);
                if (travado is null || travado.EmpresaId != empresa.Value || travado.EhCombo)
                {
                    if (transacao is not null) await transacao.RollbackAsync();
                    Context.ChangeTracker.Clear();
                    return BadRequest(new { mensagem = $"O produto escolhido para {item.Nome} não existe mais. Confira de novo." });
                }
                produto = travado;
                var antes = Kardex.Saldo(produto);
                produto.Estoque += unidades;
                await Kardex.GravarEstoqueAsync(Context, produto);
                if (custo > 0) produto.Custo = decimal.Round(custo, 2);
                if (item.Ncm is not null && string.IsNullOrWhiteSpace(produto.Ncm)) produto.Ncm = item.Ncm;
                if (produto.CodigoBarras is null && item.CodigoBarras is not null
                    && !await Context.Produtos.AnyAsync(p => p.CodigoBarras == item.CodigoBarras && p.Id != produto.Id))
                    produto.CodigoBarras = item.CodigoBarras;
                if (produto.Excluido) { produto.Excluido = false; produto.Ativo = true; }
                Context.MovimentacoesEstoque.Add(new MovimentacaoEstoque
                {
                    EmpresaId = empresa.Value, ProdutoId = produto.Id, Tipo = TiposMovimentacao.Compra,
                    Quantidade = Kardex.Saldo(produto) - antes, Unidade = Kardex.Unidade(produto), SaldoDepois = Kardex.Saldo(produto),
                    UsuarioId = UsuarioId, Fornecedor = fornecedor, NotaFiscal = numero, Motivo = "Entrada pela nota (XML)",
                });
            }
            else
            {
                var codigoLivre = item.CodigoBarras is not null && !await Context.Produtos.AnyAsync(p => p.CodigoBarras == item.CodigoBarras);
                produto = new Produto
                {
                    EmpresaId = empresa.Value,
                    Nome = Campos.Limpar(item.Nome),
                    Preco = escolha.PrecoVenda is > 0 ? decimal.Round(escolha.PrecoVenda.Value, 2) : decimal.Round(custo, 2),
                    Custo = decimal.Round(custo, 2),
                    Estoque = unidades,
                    CodigoBarras = codigoLivre ? item.CodigoBarras : null,
                    Ncm = item.Ncm,
                    Categoria = "Bebidas",
                };
                Context.Produtos.Add(produto);
                Context.MovimentacoesEstoque.Add(new MovimentacaoEstoque
                {
                    EmpresaId = empresa.Value, Produto = produto, Tipo = TiposMovimentacao.Compra,
                    Quantidade = unidades, Unidade = UnidadesMedida.Unidade, SaldoDepois = unidades,
                    UsuarioId = UsuarioId, Fornecedor = fornecedor, NotaFiscal = numero, Motivo = "Entrada pela nota (XML), produto novo",
                });
                novos++;
            }
            entradas++;
        }
        if (entradas == 0)
        {
            if (transacao is not null) await transacao.RollbackAsync();
            Context.ChangeTracker.Clear();
            return BadRequest(new { mensagem = "Nenhum item ficou para dar entrada." });
        }

        // Boletos da nota em Contas a pagar: só a dona e a gerente (é a parte do dinheiro).
        var boletos = 0;
        if (request.LancarBoletos && DepositoController.PodeAutorizar(PapelAtual) && nota.Duplicatas.Count > 0)
        {
            var grupo = nota.Duplicatas.Count > 1 ? Guid.NewGuid() : (Guid?)null;
            for (var d = 0; d < nota.Duplicatas.Count; d++)
            {
                var dup = nota.Duplicatas[d];
                var descricao = $"Nota {numero ?? ""} {fornecedor ?? "fornecedor"}".Replace("  ", " ").Trim();
                Context.ContasPagar.Add(new ContaPagar
                {
                    EmpresaId = empresa.Value,
                    Descricao = descricao.Length > ContaPagar.MaxDescricao ? descricao[..ContaPagar.MaxDescricao] : descricao,
                    Fornecedor = fornecedor,
                    Categoria = CategoriasContaPagar.Fornecedor,
                    Documento = dup.Numero is { Length: > 0 } nd ? (nd.Length > ContaPagar.MaxDocumento ? nd[..ContaPagar.MaxDocumento] : nd) : numero,
                    Valor = decimal.Round(dup.Valor, 2),
                    Vencimento = dup.Vencimento,
                    Grupo = grupo,
                    Parcela = d + 1,
                    TotalParcelas = nota.Duplicatas.Count,
                    UsuarioId = UsuarioId,
                });
                boletos++;
            }
        }

        Context.NotasFornecedorImportadas.Add(new NotaFornecedorImportada
        {
            EmpresaId = empresa.Value, Chave = nota.Chave, Fornecedor = fornecedor, Numero = numero,
            ValorTotal = nota.ValorTotal, UsuarioId = UsuarioId,
        });
        try
        {
            await Context.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            if (transacao is not null) await transacao.RollbackAsync();
            Context.ChangeTracker.Clear();
            return Conflict(new { mensagem = "Essa nota já entrou no estoque. Nada foi lançado de novo." });
        }
        if (transacao is not null) await transacao.CommitAsync();
        return Ok(new
        {
            mensagem = $"Entrada feita: {entradas} {(entradas == 1 ? "item" : "itens")}{(novos > 0 ? $", {novos} produto(s) novo(s)" : "")}{(boletos > 0 ? $" e {boletos} boleto(s) em Contas a pagar" : "")}.",
            entradas, novos, boletos,
        });
    }
}
