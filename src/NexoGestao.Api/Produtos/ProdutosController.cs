using System.Security.Cryptography;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Produtos;

public record CriarProdutoRequest(string Nome, string? Categoria, decimal Preco, decimal Custo, int Estoque, int EstoqueMinimo, string? FotoUrl = null, AtributosProduto? Atributos = null, string? CodigoBarras = null, List<ItemComboRequest>? ItensCombo = null, List<FaixaPreco>? FaixasPreco = null, bool? MostrarItensCombo = null, string? Frase = null, string? Ncm = null, int? ConteudoMl = null, string? UnidadeMedida = null, string? CstIbsCbs = null, string? CClassTrib = null, string? Cest = null);
// ItensCombo: lista com itens transforma o produto em combo (preço fechado, baixa o estoque dos itens).
// CodigoBarras: null mantém o que está gravado (telas antigas não mandam o campo); "" apaga.
public record AtualizarProdutoRequest(string Nome, string? Categoria, decimal Preco, decimal Custo, int Estoque, int EstoqueMinimo, string? FotoUrl = null, AtributosProduto? Atributos = null, bool? Ativo = null, string? CodigoBarras = null, List<ItemComboRequest>? ItensCombo = null, List<FaixaPreco>? FaixasPreco = null, bool? MostrarItensCombo = null, string? Frase = null, int? EstoqueAnterior = null, string? Ncm = null, int? ConteudoMl = null, string? UnidadeMedida = null, string? CstIbsCbs = null, string? CClassTrib = null, string? Cest = null);
// FaixasPreco na edição: null mantém, lista vazia apaga.
// Na edição, ItensCombo null mantém como está (telas antigas), lista vazia deixa de ser combo.
public record AtivarLinkStoryRequest(bool Ativo);
internal record ItemComboResposta(int ProdutoId, string Nome, int Quantidade, int Estoque, decimal Custo, int Ml, int ConteudoMl, decimal EstoqueMl);

[ApiController]
[Route("api/empresas/{empresaId:int}/produtos")]
[Authorize]
public class ProdutosController : TenantControllerBase
{
    public const int TamanhoNome = 120;
    public const int TamanhoCategoria = 60;

    public ProdutosController(AppDbContext context) : base(context) { }

    [HttpPost]
    public async Task<IActionResult> Criar(int empresaId, CriarProdutoRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos);
        if (empresaAutorizada is null)
            return Forbid();
        if (PapelAtual == PapelUsuario.Caixa)
            return Forbid(); // caixa vende; cadastro e custo são da dona

        if (string.IsNullOrWhiteSpace(request.Nome))
            return BadRequest(new { mensagem = "O nome do produto é obrigatório." });

        if ((Campos.NomeDeItem(request.Nome, "o nome do produto", TamanhoNome) ?? Campos.NomeDeItem(request.Categoria, "a categoria", TamanhoCategoria, obrigatorio: false)) is { } erroTexto)
            return BadRequest(new { mensagem = erroTexto, campo = "nome" });

        if (request.Preco < 0 || request.Custo < 0)
            return BadRequest(new { mensagem = "Preço e custo não podem ser negativos." });

        if (request.Estoque < 0 || request.EstoqueMinimo < 0)
            return BadRequest(new { mensagem = "Estoque e estoque mínimo não podem ser negativos." });

        if ((Campos.Valor(request.Preco, "o preço") ?? Campos.Valor(request.Custo, "o custo")
            ?? Campos.Quantidade(request.Estoque, "o estoque") ?? Campos.Quantidade(request.EstoqueMinimo, "o estoque mínimo")) is { } erroNumero)
            return BadRequest(new { mensagem = erroNumero });

        if (FotoDoProduto.Validar(request.FotoUrl) is { } erroFoto)
            return BadRequest(new { mensagem = erroFoto });

        var (erroAtributos, atributosJson) = AtributosProdutoRegras.Sanitizar(request.Atributos);
        if (erroAtributos is not null)
            return BadRequest(new { mensagem = erroAtributos });

        var codigo = CodigoDeBarras.Normalizar(request.CodigoBarras);
        if (CodigoDeBarras.Validar(codigo) is { } erroCodigo)
            return BadRequest(new { mensagem = erroCodigo });
        var ncm = NormalizarNcm(request.Ncm);
        if (request.Ncm is not null && request.Ncm.Trim().Length > 0 && ncm is null)
            return BadRequest(new { mensagem = "O NCM tem 8 números (ex.: 22030000). Confira no cadastro ou com o contador." });
        if (CodigosReforma.Invalido(request.CstIbsCbs, CodigosReforma.TamanhoCst))
            return BadRequest(new { mensagem = CodigosReforma.ErroCst });
        if (CodigosReforma.Invalido(request.CClassTrib, CodigosReforma.TamanhoClassTrib))
            return BadRequest(new { mensagem = CodigosReforma.ErroClassTrib });
        if (CodigosReforma.Invalido(request.Cest, CodigosReforma.TamanhoCest))
            return BadRequest(new { mensagem = CodigosReforma.ErroCest });
        var (cstNovo, classTribNovo, erroReforma) = CodigosReforma.Combinar(
            CodigosReforma.Normalizar(request.CstIbsCbs, CodigosReforma.TamanhoCst),
            CodigosReforma.Normalizar(request.CClassTrib, CodigosReforma.TamanhoClassTrib));
        if (erroReforma is not null)
            return BadRequest(new { mensagem = erroReforma });
        if (await ProdutoComCodigoAsync(codigo, ignorarId: null) is { } dono)
            return CodigoEmUso(codigo!, dono);

        var (erroFaixas, faixasJson) = PrecoPorQuantidade.Sanitizar(request.FaixasPreco);
        if (erroFaixas is not null)
            return BadRequest(new { mensagem = erroFaixas });

        if (request.ConteudoMl is < 0 or > 100000)
            return BadRequest(new { mensagem = "O conteúdo da garrafa vai de 1 a 100000 ml (ex.: 1000)." });
        var (erroUnidade, unidade) = ResolverUnidade(request.UnidadeMedida, request.ConteudoMl ?? 0, null);
        if (erroUnidade is not null)
            return BadRequest(new { mensagem = erroUnidade });

        List<ItemCombo>? itensCombo = null;
        decimal custoDoCombo = 0;
        if (request.ItensCombo is { Count: > 0 })
        {
            var (erroCombo, itens, custo) = await Combos.ValidarAsync(Context, empresaAutorizada.Value, null, request.ItensCombo);
            if (erroCombo is not null)
                return BadRequest(new { mensagem = erroCombo });
            itensCombo = itens;
            custoDoCombo = custo;
        }

        var produto = new Produto
        {
            EmpresaId = empresaAutorizada.Value,
            Nome = Campos.Limpar(request.Nome),
            Categoria = string.IsNullOrWhiteSpace(request.Categoria) ? null : Campos.Limpar(request.Categoria),
            Preco = request.Preco,
            // Combo: custo é a soma do custo dos itens (saquinho + Jesus + folha), não o que veio digitado.
            Custo = itensCombo is null ? request.Custo : custoDoCombo,
            // Combo não tem estoque próprio: o que conta é o estoque dos itens de dentro.
            Estoque = itensCombo is null ? request.Estoque : 0,
            EstoqueMinimo = request.EstoqueMinimo,
            FotoUrl = request.FotoUrl,
            EhCombo = itensCombo is not null,
            FaixasPrecoJson = faixasJson,
            MostrarItensCombo = request.MostrarItensCombo ?? true,
            Frase = FraseDoProduto.Limpar(request.Frase),
            ItensCombo = itensCombo ?? new(),
            AtributosJson = atributosJson,
            CodigoBarras = codigo,
            Ncm = ncm,
            CstIbsCbs = cstNovo,
            CClassTrib = classTribNovo,
            Cest = CodigosReforma.Normalizar(request.Cest, CodigosReforma.TamanhoCest),
            ConteudoMl = request.ConteudoMl ?? 0,
            UnidadeMedida = unidade,
        };
        Context.Produtos.Add(produto);
        if (!await SalvarSemCodigoRepetidoAsync())
            return CodigoEmUsoGenerico();

        // Kardex começa com o estoque do cadastro.
        if (!produto.EhCombo && Kardex.Saldo(produto) > 0)
        {
            Kardex.Registrar(Context, produto, TiposMovimentacao.Ajuste, Kardex.Saldo(produto), UsuarioId, "Estoque do cadastro");
            await Context.SaveChangesAsync();
        }

        return Ok(new { produto.Id, produto.Nome, produto.Preco, produto.CodigoBarras, produto.Ncm });
    }

    [HttpGet]
    public async Task<IActionResult> Listar(int empresaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos);
        if (empresaAutorizada is null)
            return Forbid();

        var linhas = await Context.Produtos
            .Where(p => !p.Excluido)
            .OrderBy(p => p.Nome)
            .Select(p => new
            {
                p.Id, p.Nome, p.Categoria, p.Preco, p.Custo, p.Estoque, p.EstoqueMinimo, p.Ativo,
                p.FotoUrl, p.LinkStoryToken, p.LinkStoryAtivo, p.AtributosJson, p.CodigoBarras, p.Ncm, p.CstIbsCbs, p.CClassTrib, p.Cest, p.EhCombo, p.FaixasPrecoJson, p.MostrarItensCombo, p.Frase, p.ConteudoMl, p.EstoqueMl, p.UnidadeMedida,
            })
            .ToListAsync();

        var itensCombo = await Context.ItensCombo
            .AsNoTracking()
            .Select(i => new { i.ComboId, i.ProdutoId, i.Quantidade, i.Ml })
            .ToListAsync();
        var porId = linhas.ToDictionary(p => p.Id);
        var itensPorCombo = itensCombo
            .Where(i => porId.ContainsKey(i.ProdutoId))
            .GroupBy(i => i.ComboId)
            .ToDictionary(g => g.Key, g => g.Select(i => new ItemComboResposta(i.ProdutoId, porId[i.ProdutoId].Nome, i.Quantidade, porId[i.ProdutoId].Estoque, porId[i.ProdutoId].Custo, i.Ml, porId[i.ProdutoId].ConteudoMl, porId[i.ProdutoId].EstoqueMl)).ToList());

        return Ok(linhas.Select(p =>
        {
            var itens = p.EhCombo && itensPorCombo.TryGetValue(p.Id, out var lista) ? lista : null;
            return new
            {
                p.Id, p.Nome, p.Categoria, p.Preco,
                // No combo, o custo é sempre a soma atual dos itens (se o custo de um item mudar, o combo acompanha).
                // Caixa vende pelo preço, sem ver custo (nem o do combo).
                Custo = PapelAtual == PapelUsuario.Caixa ? 0 : itens is null ? p.Custo : itens.Sum(i => Combos.CustoItem(i.Custo, i.ConteudoMl, i.Quantidade, i.Ml)),
                // No combo, "estoque" é quantos combos dá pra montar com o que tem dos itens.
                Estoque = p.EhCombo ? ((itens ?? new()).Count == 0 ? 0 : Math.Max(0, (itens ?? new()).Min(i => i.Ml > 0 ? (int)((i.Estoque * (decimal)i.ConteudoMl + i.EstoqueMl) / i.Ml) : i.Quantidade <= 0 ? 0 : i.Estoque / i.Quantidade))) : p.Estoque,
                p.EstoqueMinimo, p.Ativo,
                p.FotoUrl, p.LinkStoryToken, p.LinkStoryAtivo, p.CodigoBarras, p.Ncm, p.CstIbsCbs, p.CClassTrib, p.Cest,
                Atributos = AtributosProdutoRegras.Ler(p.AtributosJson),
                // Depósito: o sistema já liga "gelada ou natural" nas bebidas que costumam ir geladas (a dona muda no cadastro).
                SugereGelada = NexoGestao.Api.PedidoOnline.BebidaGelada.Sugere(p.Nome, p.Categoria),
                p.EhCombo,
                ItensCombo = itens?.Select(i => new { i.ProdutoId, i.Nome, i.Quantidade, i.Ml, Unidade = porId[i.ProdutoId].UnidadeMedida == UnidadesMedida.Grama ? UnidadesMedida.Grama : UnidadesMedida.Ml }),
                FaixasPreco = PrecoPorQuantidade.Ler(p.FaixasPrecoJson),
                p.MostrarItensCombo,
                p.Frase,
                p.ConteudoMl,
                p.EstoqueMl,
                UnidadeMedida = p.ConteudoMl > 0 ? (p.UnidadeMedida == UnidadesMedida.Grama ? UnidadesMedida.Grama : UnidadesMedida.Ml) : UnidadesMedida.Unidade,
                CustoPorMl = PapelAtual == PapelUsuario.Caixa ? 0 : Combos.CustoPorMl(p.Custo, p.ConteudoMl),
                // Lucro do copão/combo: preço menos o custo da ficha (caixa não vê).
                Lucro = PapelAtual == PapelUsuario.Caixa ? 0 : p.Preco - (itens is null ? p.Custo : itens.Sum(i => Combos.CustoItem(i.Custo, i.ConteudoMl, i.Quantidade, i.Ml))),
            };
        }));
    }

    [HttpPut("{produtoId:int}")]
    public async Task<IActionResult> Atualizar(int empresaId, int produtoId, AtualizarProdutoRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos);
        if (empresaAutorizada is null)
            return Forbid();
        if (PapelAtual == PapelUsuario.Caixa)
            return Forbid(); // caixa vende; cadastro e custo são da dona

        if (string.IsNullOrWhiteSpace(request.Nome))
            return BadRequest(new { mensagem = "O nome do produto é obrigatório." });

        if (request.Preco < 0 || request.Custo < 0)
            return BadRequest(new { mensagem = "Preço e custo não podem ser negativos." });

        if (request.Estoque < 0 || request.EstoqueMinimo < 0)
            return BadRequest(new { mensagem = "Estoque e estoque mínimo não podem ser negativos." });

        if ((Campos.Valor(request.Preco, "o preço") ?? Campos.Valor(request.Custo, "o custo")
            ?? Campos.Quantidade(request.Estoque, "o estoque") ?? Campos.Quantidade(request.EstoqueMinimo, "o estoque mínimo")) is { } erroNumero)
            return BadRequest(new { mensagem = erroNumero });

        var (erroAtributos, atributosJson) = AtributosProdutoRegras.Sanitizar(request.Atributos);
        if (erroAtributos is not null)
            return BadRequest(new { mensagem = erroAtributos });

        var (erroFaixas, faixasJson) = PrecoPorQuantidade.Sanitizar(request.FaixasPreco);
        if (erroFaixas is not null)
            return BadRequest(new { mensagem = erroFaixas });

        var produto = await Context.Produtos.Include(p => p.ItensCombo).FirstOrDefaultAsync(p => p.Id == produtoId);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });
        var eraCombo = produto.EhCombo;
        var saldoAntes = Kardex.Saldo(produto);

        // Nome e categoria: só confere quando mudou (produto antigo com símbolo continua editável no resto).
        if (Campos.Limpar(request.Nome) != Campos.Limpar(produto.Nome) && Campos.NomeDeItem(request.Nome, "o nome do produto", TamanhoNome) is { } erroNome)
            return BadRequest(new { mensagem = erroNome, campo = "nome" });
        if (Campos.Limpar(request.Categoria) != Campos.Limpar(produto.Categoria) && Campos.NomeDeItem(request.Categoria, "a categoria", TamanhoCategoria, obrigatorio: false) is { } erroCategoria)
            return BadRequest(new { mensagem = erroCategoria, campo = "categoria" });

        // Foto que já estava salva passa (mesmo as antigas grandes), para a dona conseguir editar o resto do produto.
        if (request.FotoUrl != produto.FotoUrl && FotoDoProduto.Validar(request.FotoUrl) is { } erroFoto)
            return BadRequest(new { mensagem = erroFoto });

        List<ItemCombo>? novosItensCombo = null;
        decimal custoNovoCombo = 0;
        if (request.ItensCombo is { Count: > 0 })
        {
            if (!produto.EhCombo && await Context.ItensCombo.AnyAsync(i => i.ProdutoId == produto.Id))
                return BadRequest(new { mensagem = "Esse produto está dentro de outro combo, então ele não pode virar combo." });
            // Produto com estoque próprio (ex.: a figura Jesus) não vira combo: o estoque dele sumiria das vendas.
            if (!produto.EhCombo && produto.Estoque != 0)
                return BadRequest(new { mensagem = $"\"{produto.Nome}\" tem estoque próprio ({produto.Estoque}). Para o combo, crie um produto novo (ex.: Kit {produto.Nome}) e coloque {produto.Nome} dentro dele." });
            var (erroCombo, itens, custo) = await Combos.ValidarAsync(Context, empresaAutorizada.Value, produto.Id, request.ItensCombo);
            if (erroCombo is not null)
                return BadRequest(new { mensagem = erroCombo });
            novosItensCombo = itens;
            custoNovoCombo = custo;
        }

        if (request.CodigoBarras is not null)
        {
            var codigo = CodigoDeBarras.Normalizar(request.CodigoBarras);
            if (CodigoDeBarras.Validar(codigo) is { } erroCodigo)
                return BadRequest(new { mensagem = erroCodigo });
            if (await ProdutoComCodigoAsync(codigo, ignorarId: produto.Id) is { } dono)
                return CodigoEmUso(codigo!, dono);
            produto.CodigoBarras = codigo;
        }

        // NCM: null mantém (telas antigas), texto vazio apaga, 8 números grava.
        if (request.Ncm is not null)
        {
            var ncm = NormalizarNcm(request.Ncm);
            if (request.Ncm.Trim().Length > 0 && ncm is null)
                return BadRequest(new { mensagem = "O NCM tem 8 números (ex.: 22030000). Confira no cadastro ou com o contador." });
            produto.Ncm = ncm;
        }

        // Reforma tributária (IBS/CBS): mesma regra do NCM. null mantém, vazio apaga, tamanho certo grava.
        if (request.CstIbsCbs is not null)
        {
            if (CodigosReforma.Invalido(request.CstIbsCbs, CodigosReforma.TamanhoCst))
                return BadRequest(new { mensagem = CodigosReforma.ErroCst });
            produto.CstIbsCbs = CodigosReforma.Normalizar(request.CstIbsCbs, CodigosReforma.TamanhoCst);
        }
        if (request.CClassTrib is not null)
        {
            if (CodigosReforma.Invalido(request.CClassTrib, CodigosReforma.TamanhoClassTrib))
                return BadRequest(new { mensagem = CodigosReforma.ErroClassTrib });
            produto.CClassTrib = CodigosReforma.Normalizar(request.CClassTrib, CodigosReforma.TamanhoClassTrib);
        }
        if (request.CstIbsCbs is not null || request.CClassTrib is not null)
        {
            // cClassTrib tem que existir na tabela oficial e começar pelo CST; sem CST, o sistema usa o do cClassTrib.
            var (cstOk, classOk, erroReforma) = CodigosReforma.Combinar(produto.CstIbsCbs, produto.CClassTrib);
            if (erroReforma is not null)
                return BadRequest(new { mensagem = erroReforma });
            produto.CstIbsCbs = cstOk;
            produto.CClassTrib = classOk;
        }
        if (request.Cest is not null)
        {
            if (CodigosReforma.Invalido(request.Cest, CodigosReforma.TamanhoCest))
                return BadRequest(new { mensagem = CodigosReforma.ErroCest });
            produto.Cest = CodigosReforma.Normalizar(request.Cest, CodigosReforma.TamanhoCest);
        }

        produto.Nome = Campos.Limpar(request.Nome);
        produto.Categoria = string.IsNullOrWhiteSpace(request.Categoria) ? null : Campos.Limpar(request.Categoria);
        produto.Preco = request.Preco;
        produto.Custo = request.Custo;
        produto.EstoqueMinimo = request.EstoqueMinimo;
        produto.FotoUrl = request.FotoUrl;
        if (request.FaixasPreco is not null)
            produto.FaixasPrecoJson = faixasJson;
        if (request.MostrarItensCombo is { } mostrar)
            produto.MostrarItensCombo = mostrar;
        // Frase: só muda quando a tela manda (texto vazio apaga).
        if (request.Frase is not null)
            produto.Frase = FraseDoProduto.Limpar(request.Frase);
        if (novosItensCombo is not null)
        {
            // Troca a lista inteira: o que a tela mandou é o combo como ele fica.
            Context.ItensCombo.RemoveRange(produto.ItensCombo);
            produto.ItensCombo = novosItensCombo;
            produto.EhCombo = true;
            produto.Custo = custoNovoCombo;
        }
        else if (request.ItensCombo is { Count: 0 } && produto.EhCombo)
        {
            // Deixou de ser combo: volta a ser produto comum, com o estoque que a tela mandou.
            Context.ItensCombo.RemoveRange(produto.ItensCombo);
            produto.EhCombo = false;
        }
        // Combo não guarda estoque próprio; a tela manda o "disponível" calculado e ele é ignorado.
        // Com EstoqueAnterior (o número que estava na tela ao abrir), soma só a diferença: uma venda feita
        // enquanto a tela estava aberta não é desfeita pelo "Salvar".
        if (produto.EhCombo)
            produto.Estoque = 0;
        else if (request.EstoqueAnterior is { } anterior && !eraCombo)
            produto.Estoque += request.Estoque - anterior;
        else
            produto.Estoque = request.Estoque;
        // Quem ainda não manda "atributos" (versões antigas da tela) não apaga o que já estava cadastrado.
        if (request.Atributos is not null)
            produto.AtributosJson = atributosJson;
        // "Tirar do cardápio" no salão: some da vitrine sem apagar o histórico de vendas.
        if (request.Ativo is { } ativo)
            produto.Ativo = ativo;
        if (request.ConteudoMl is { } conteudoMl)
        {
            if (conteudoMl < 0 || conteudoMl > 100000)
                return BadRequest(new { mensagem = "O conteúdo da garrafa vai de 1 a 100000 ml (ex.: 1000)." });
            produto.ConteudoMl = conteudoMl;
        }
        var (erroUnidade, unidade) = ResolverUnidade(request.UnidadeMedida, produto.ConteudoMl, produto.UnidadeMedida);
        if (erroUnidade is not null)
            return BadRequest(new { mensagem = erroUnidade });
        produto.UnidadeMedida = unidade;

        // Kardex: mexer no estoque pelo cadastro (+ Entrada / − Saída ou número novo) vira um ajuste com quem fez.
        if (!produto.EhCombo && !eraCombo && Kardex.Saldo(produto) - saldoAntes is var diferenca and not 0)
            Kardex.Registrar(Context, produto, TiposMovimentacao.Ajuste, diferenca, UsuarioId, "Ajuste no cadastro");

        if (!await SalvarSemCodigoRepetidoAsync())
            return CodigoEmUsoGenerico();

        return Ok(new { produto.Id, produto.Nome, produto.Estoque, produto.CodigoBarras, produto.Ncm });
    }

    // Unidade do produto: "un", "ml" ou "g". Sem unidade na tela (versões antigas), segue o conteúdo:
    // com conteúdo é ml (ou mantém g), sem conteúdo é unidade. Em ml/g precisa do conteúdo da embalagem.
    public static (string? Erro, string Unidade) ResolverUnidade(string? pedida, int conteudo, string? atual)
    {
        if (string.IsNullOrWhiteSpace(pedida))
            return (null, conteudo <= 0 ? UnidadesMedida.Unidade : atual == UnidadesMedida.Grama ? UnidadesMedida.Grama : UnidadesMedida.Ml);
        var unidade = pedida.Trim().ToLowerInvariant();
        if (!UnidadesMedida.Todas.Contains(unidade))
            return ("A unidade do produto é un, ml ou g.", UnidadesMedida.Unidade);
        if (unidade != UnidadesMedida.Unidade && conteudo <= 0)
            return ($"Informe o conteúdo da embalagem em {unidade} (ex.: 1000 ml na garrafa, 5000 g no saco de gelo).", unidade);
        if (unidade == UnidadesMedida.Unidade && conteudo > 0)
            return ("Produto por unidade não tem conteúdo em ml ou g. Escolha ml ou g, ou apague o conteúdo.", unidade);
        return (null, unidade);
    }

    // Ficha kardex de um produto: entradas, saídas e saldo, no período (padrão: últimos 30 dias, horário de Brasília).
    [HttpGet("{produtoId:int}/kardex")]
    public async Task<IActionResult> FichaKardex(int empresaId, int produtoId, [FromQuery] DateOnly? de = null, [FromQuery] DateOnly? ate = null)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos);
        if (empresaAutorizada is null || PapelAtual == PapelUsuario.Caixa)
            return Forbid();
        // Inventário em contagem: quem conta não vê o saldo do sistema (nem pelo histórico).
        if (!Deposito.DepositoController.PodeAutorizar(PapelAtual) && await Deposito.InventariosController.EmContagemAsync(Context, empresaAutorizada.Value))
            return StatusCode(403, new { mensagem = "O inventário está em contagem: o histórico volta a aparecer quando a contagem for enviada." });
        var produto = await Context.Produtos.AsNoTracking().FirstOrDefaultAsync(p => p.Id == produtoId && !p.Excluido);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });

        var hojeBr = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-3));
        var fim = ate ?? hojeBr;
        var inicio = de ?? fim.AddDays(-30);
        if (inicio > fim)
            return BadRequest(new { mensagem = "A data inicial ficou depois da final." });
        if (fim.DayNumber - inicio.DayNumber > 366)
            return BadRequest(new { mensagem = "Escolha um período de até 1 ano." });
        // Meia-noite de Brasília = 03:00 UTC.
        var inicioUtc = DateTime.SpecifyKind(inicio.ToDateTime(TimeOnly.MinValue).AddHours(3), DateTimeKind.Utc);
        var fimUtc = DateTime.SpecifyKind(fim.AddDays(1).ToDateTime(TimeOnly.MinValue).AddHours(3), DateTimeKind.Utc);

        var movimentos = await Context.MovimentacoesEstoque.AsNoTracking()
            .Where(m => m.ProdutoId == produtoId && m.Data >= inicioUtc && m.Data < fimUtc)
            .OrderBy(m => m.Data).ThenBy(m => m.Id)
            .Take(1000)
            .Select(m => new { m.Id, m.Data, m.Tipo, m.Quantidade, m.Unidade, m.SaldoDepois, m.VendaId, m.ProdutoVendidoId, m.UsuarioId, m.Motivo })
            .ToListAsync();
        var anterior = await Context.MovimentacoesEstoque.AsNoTracking()
            .Where(m => m.ProdutoId == produtoId && m.Data < inicioUtc)
            .OrderByDescending(m => m.Data).ThenByDescending(m => m.Id)
            .Select(m => (decimal?)m.SaldoDepois)
            .FirstOrDefaultAsync();

        var vendidosIds = movimentos.Where(m => m.ProdutoVendidoId != null).Select(m => m.ProdutoVendidoId!.Value).Distinct().ToList();
        var vendidos = await Context.Produtos.AsNoTracking().Where(p => vendidosIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, p => p.Nome);
        var usuariosIds = movimentos.Where(m => m.UsuarioId != null).Select(m => m.UsuarioId!).Distinct().ToList();
        var usuarios = await Context.Users.AsNoTracking().Where(u => usuariosIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.UserName ?? u.Email ?? "");

        return Ok(new
        {
            produto = new
            {
                produto.Id, produto.Nome, Unidade = Kardex.Unidade(produto), produto.ConteudoMl, produto.EhCombo, produto.EstoqueMinimo,
                produto.Estoque, produto.EstoqueMl, Saldo = Kardex.Saldo(produto), TextoSaldo = Kardex.TextoSaldo(produto),
            },
            de = inicio, ate = fim,
            // Saldo no começo do período: o da última linha antes dele (sem linha antes, o kardex ainda não existia).
            saldoInicial = anterior,
            entradas = movimentos.Where(m => m.Quantidade > 0).Sum(m => m.Quantidade),
            saidas = -movimentos.Where(m => m.Quantidade < 0).Sum(m => m.Quantidade),
            linhas = movimentos.Select(m => new
            {
                m.Id, m.Data, m.Tipo, m.Quantidade, m.Unidade, m.SaldoDepois, m.VendaId, m.Motivo,
                ProdutoVendido = m.ProdutoVendidoId is { } v && vendidos.TryGetValue(v, out var nome) ? nome : null,
                Usuario = m.UsuarioId is { } u && usuarios.TryGetValue(u, out var quem) ? quem : null,
            }),
        });
    }

    // Leitor (câmera, USB ou digitado): acha o produto da empresa por esse código.
    // 404 com mensagem clara quando não tem, para a tela oferecer o cadastro com o código já preenchido.
    [HttpGet("por-codigo/{codigo}")]
    public async Task<IActionResult> BuscarPorCodigo(int empresaId, string codigo)
    {
        // Venda e Comandas também leem código; basta a empresa ter um dos três módulos.
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos)
            ?? await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Vendas)
            ?? await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (empresaAutorizada is null)
            return Forbid();

        var normalizado = CodigoDeBarras.Normalizar(codigo);
        if (normalizado is null || CodigoDeBarras.Validar(normalizado) is not null)
            return BadRequest(new { mensagem = "Esse código não parece um código de barras." });

        var p = await Context.Produtos.AsNoTracking().FirstOrDefaultAsync(x => x.CodigoBarras == normalizado && !x.Excluido);
        if (p is null)
            return NotFound(new { mensagem = "Nenhum produto com esse código.", codigoBarras = normalizado });

        var estoque = p.Estoque;
        if (p.EhCombo)
        {
            var itens = await Context.ItensCombo.AsNoTracking().Where(i => i.ComboId == p.Id)
                .Select(i => new { i.Produto.Estoque, i.Produto.ConteudoMl, i.Produto.EstoqueMl, i.Quantidade, i.Ml }).ToListAsync();
            estoque = itens.Count == 0 ? 0 : Math.Max(0, itens.Min(i => i.Ml > 0 ? (int)((i.Estoque * (decimal)i.ConteudoMl + i.EstoqueMl) / i.Ml) : i.Quantidade <= 0 ? 0 : i.Estoque / i.Quantidade));
        }
        return Ok(new { p.Id, p.Nome, p.Preco, Estoque = estoque, p.Ativo, p.CodigoBarras, p.EhCombo });
    }

    private Task<Produto?> ProdutoComCodigoAsync(string? codigo, int? ignorarId) =>
        codigo is null
            ? Task.FromResult<Produto?>(null)
            : Context.Produtos.AsNoTracking().FirstOrDefaultAsync(p => p.CodigoBarras == codigo && p.Id != ignorarId);

    private ConflictObjectResult CodigoEmUso(string codigo, Produto dono) =>
        Conflict(new { mensagem = $"O código {codigo} já está no produto \"{dono.Nome}\".", produtoId = dono.Id });

    private ConflictObjectResult CodigoEmUsoGenerico() =>
        Conflict(new { mensagem = "Esse código de barras já está em outro produto." });

    // Dois celulares cadastrando o mesmo código no mesmo segundo: o índice único do banco segura o segundo.
    private static string? NormalizarNcm(string? ncm)
    {
        var digitos = new string((ncm ?? "").Where(char.IsDigit).ToArray());
        return digitos.Length == 8 ? digitos : null;
    }

    private async Task<bool> SalvarSemCodigoRepetidoAsync()
    {
        try
        {
            await Context.SaveChangesAsync();
            return true;
        }
        catch (DbUpdateException e) when (e.InnerException?.Message.Contains("CodigoBarras", StringComparison.OrdinalIgnoreCase) == true)
        {
            return false;
        }
    }

    // Gera (ou reaproveita) o token opaco do link público da Story — o produtoId
    // nunca é exposto, só esse token aleatório de 192 bits.
    [HttpPost("{produtoId:int}/link-story")]
    public async Task<IActionResult> GerarLinkStory(int empresaId, int produtoId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos);
        if (empresaAutorizada is null)
            return Forbid();
        if (PapelAtual == PapelUsuario.Caixa)
            return Forbid(); // caixa vende; cadastro e custo são da dona

        var produto = await Context.Produtos.FirstOrDefaultAsync(p => p.Id == produtoId);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });

        if (produto.LinkStoryToken is null)
        {
            // O começo do código vira o link curto, então ele não pode repetir entre produtos.
            string novo;
            do
                novo = Convert.ToHexString(RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();
            while (await Context.Produtos.IgnoreQueryFilters().AnyAsync(p => p.LinkStoryToken != null && p.LinkStoryToken.StartsWith(novo.Substring(0, 8))));
            produto.LinkStoryToken = novo;
        }
        produto.LinkStoryAtivo = true;

        await Context.SaveChangesAsync();

        return Ok(new { produto.LinkStoryToken, produto.LinkStoryAtivo });
    }

    [HttpPut("{produtoId:int}/link-story")]
    public async Task<IActionResult> AtualizarLinkStory(int empresaId, int produtoId, AtivarLinkStoryRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos);
        if (empresaAutorizada is null)
            return Forbid();
        if (PapelAtual == PapelUsuario.Caixa)
            return Forbid(); // caixa vende; cadastro e custo são da dona

        var produto = await Context.Produtos.FirstOrDefaultAsync(p => p.Id == produtoId);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });

        produto.LinkStoryAtivo = request.Ativo;
        await Context.SaveChangesAsync();

        return Ok(new { produto.LinkStoryToken, produto.LinkStoryAtivo });
    }

    // Excluir produto: some da lista, da venda, do cardápio e do link, mas as vendas antigas continuam com o nome dele.
    // Produto que está dentro de um combo não sai: o combo continuaria tirando estoque dele sem a dona ver.
    [HttpDelete("{produtoId:int}")]
    public async Task<IActionResult> Excluir(int empresaId, int produtoId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Produtos);
        if (empresaAutorizada is null)
            return Forbid();
        if (PapelAtual == PapelUsuario.Caixa)
            return Forbid(); // caixa vende; cadastro e custo são da dona

        var produto = await Context.Produtos.FirstOrDefaultAsync(p => p.Id == produtoId && !p.Excluido);
        if (produto is null)
            return NotFound(new { mensagem = "Produto não encontrado." });

        var combos = await Context.ItensCombo
            .Where(i => i.ProdutoId == produtoId && !i.Combo.Excluido)
            .Select(i => i.Combo.Nome)
            .Distinct()
            .ToListAsync();
        if (combos.Count > 0)
        {
            var nomes = string.Join(", ", combos.Select(n => $"\"{n}\""));
            return Conflict(new { mensagem = $"{produto.Nome} está dentro do combo {nomes}. Tire ele do combo (ou exclua o combo) e depois exclua.", combos });
        }

        produto.Excluido = true;
        produto.Ativo = false;
        produto.LinkStoryAtivo = false;
        // O código de barras fica livre para outro produto.
        produto.CodigoBarras = null;
        await Context.SaveChangesAsync();

        return Ok(new { excluido = true });
    }
}
