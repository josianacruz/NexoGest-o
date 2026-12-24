using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using NexoGestao.Api.Comandas;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.PedidoOnline;
using NexoGestao.Api.Pix;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Lanchonete, restaurante ou bar: o cliente pede pelo site, o pedido vira comanda "pelo site" e,
// se a loja cadastrou o Pix, o cliente paga pelo QR Code com o valor certo.
public class PedidoPeloSiteTests
{
    private const string ChaveAleatoria = "123e4567-e12b-12d1-a456-426655440000";

    private static ControllerContext Contexto(string? usuario = null)
    {
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        var http = new DefaultHttpContext { RequestServices = new ServiceCollection().AddSingleton<IConfiguration>(cfg).BuildServiceProvider() };
        if (usuario is not null)
            http.User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, usuario) }, "teste"));
        return new ControllerContext { HttpContext = http };
    }

    private static async Task<(AppDbContext Db, int XBacon, int Refri)> Lanchonete(bool ligado = true, bool pix = true, string perfil = "Alimentacao", int estoqueRefri = 5)
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var empresa = new Empresa { Id = 1, Nome = "Lanchonete da Ana", WhatsApp = "5516999990000" };
        var outra = new Empresa { Id = 2, Nome = "Outra" };
        db.Empresas.AddRange(empresa, outra);
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "atendente", EmpresaId = 1, Papel = PapelUsuario.Atendente });
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, empresa, perfil);
        var xbacon = new Produto { EmpresaId = 1, Nome = "X-bacon", Categoria = "Lanches", Preco = 21.9m, Estoque = 50, Ativo = true };
        var refri = new Produto { EmpresaId = 1, Nome = "Refrigerante", Categoria = "Bebidas", Preco = 6, Estoque = estoqueRefri, Ativo = true };
        db.Produtos.AddRange(xbacon, refri,
            new Produto { EmpresaId = 1, Nome = "Esgotado", Preco = 3, Estoque = 0, Ativo = true },
            new Produto { EmpresaId = 1, Nome = "Inativo", Preco = 3, Estoque = 9, Ativo = false },
            new Produto { EmpresaId = 2, Nome = "Da outra loja", Preco = 1, Estoque = 9, Ativo = true });
        db.ConfiguracoesPedidoOnline.Add(new ConfiguracaoPedidoOnline
        {
            EmpresaId = 1,
            Ativo = ligado,
            AceitaNoLocal = true,
            AceitaRetirar = true,
            AceitaEntrega = true,
        });
        if (pix)
            db.ConfiguracoesPix.Add(new ConfiguracaoPix { EmpresaId = 1, TipoChavePix = TipoChavePix.Aleatoria, ChavePix = ChaveAleatoria, NomeRecebedor = "ANA LANCHES", CidadeRecebedor = "RIBEIRAO PRETO" });
        await db.SaveChangesAsync();
        return (db, xbacon.Id, refri.Id);
    }

    private static PedidoOnlinePublicoController Publico(AppDbContext db) => new(db) { ControllerContext = Contexto() };

    private static PedidoOnlineRequest Pedido(params (int Id, int Qtd)[] itens) =>
        new("Maria", "(16) 99123-4567", ModoPedido.NoLocal, "4", null, "sem cebola", true, itens.Select(i => new ItemPedidoOnline(i.Id, i.Qtd)).ToList());

    private static JsonElement Json(IActionResult r) => JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(r).Value);

    private static string Mensagem(IActionResult r) => JsonSerializer.SerializeToElement(((ObjectResult)r).Value).GetProperty("mensagem").GetString()!;

    // ---------- Pix copia e cola ----------

    [Fact]
    public void Crc_do_Pix_bate_com_o_valor_de_referencia_do_padrao()
    {
        Assert.Equal("29B1", PixCopiaECola.Crc16("123456789")); // CRC-16/CCITT-FALSE de "123456789"
    }

    [Fact]
    public void Pix_sai_com_chave_valor_nome_cidade_e_codigo_que_confere()
    {
        var pix = PixCopiaECola.Gerar(TipoChavePix.Aleatoria, ChaveAleatoria.ToUpperInvariant(), "Ana Lanches & Cia", "Ribeirão Preto", 43.8m, "PEDIDO-12");

        Assert.StartsWith("000201", pix);
        Assert.Contains("0014br.gov.bcb.pix0136" + ChaveAleatoria, pix);
        Assert.Contains("5303986", pix);
        Assert.Contains("540543.80", pix);
        Assert.Contains("5802BR", pix);
        Assert.Contains("5915ANA LANCHES CIA", pix);
        Assert.Contains("6014RIBEIRAO PRETO", pix);
        Assert.Contains("62120508PEDIDO12", pix);
        Assert.Equal(PixCopiaECola.Crc16(pix[..^4]), pix[^4..]);
    }

    [Theory]
    [InlineData(TipoChavePix.Celular, "(16) 99123-4567", "+5516991234567")]
    [InlineData(TipoChavePix.Celular, "+55 16 99123-4567", "+5516991234567")]
    [InlineData(TipoChavePix.Cpf, "529.982.247-25", "52998224725")]
    [InlineData(TipoChavePix.Cnpj, "11.222.333/0001-81", "11222333000181")]
    [InlineData(TipoChavePix.Email, " Ana@Lanches.com ", "ana@lanches.com")]
    [InlineData(TipoChavePix.Cpf, "111.111.111-11", null)]
    [InlineData(TipoChavePix.Cpf, "529.982.247-24", null)]
    [InlineData(TipoChavePix.Cpf, "16991234567", null)] // celular digitado como CPF: recusa em vez de gerar Pix errado
    [InlineData(TipoChavePix.Email, "ana@", null)]
    [InlineData(TipoChavePix.Aleatoria, "nao-e-chave", null)]
    public void Chave_Pix_e_normalizada_ou_recusada(TipoChavePix tipo, string digitado, string? esperado)
    {
        Assert.Equal(esperado, PixCopiaECola.NormalizarChave(tipo, digitado));
    }

    // ---------- cardápio público ----------

    [Fact]
    public async Task Cardapio_mostra_so_o_que_esta_ativo_com_estoque_desta_loja_sem_custo()
    {
        var (db, _, _) = await Lanchonete();
        var json = Json(await Publico(db).Cardapio(1));
        var nomes = json.GetProperty("itens").EnumerateArray().Select(i => i.GetProperty("Nome").GetString()).ToList();
        Assert.Equal(new[] { "Refrigerante", "X-bacon" }, nomes);
        Assert.True(json.GetProperty("temPix").GetBoolean());
        Assert.DoesNotContain("Custo", json.GetRawText());
        Assert.DoesNotContain("Estoque", json.GetRawText());
    }

    [Fact]
    public async Task Loja_desligada_salao_ou_sem_comandas_nao_recebe_pedido()
    {
        var (desligada, x, _) = await Lanchonete(ligado: false);
        Assert.IsType<NotFoundObjectResult>(await Publico(desligada).Cardapio(1));
        Assert.IsType<NotFoundObjectResult>(await Publico(desligada).Pedir(1, Pedido((x, 1))));

        var (salao, x2, _) = await Lanchonete(perfil: "Salao");
        Assert.IsType<NotFoundObjectResult>(await Publico(salao).Cardapio(1));

        var (semComandas, x3, _) = await Lanchonete();
        (await semComandas.Empresas.FindAsync(1))!.ComandasHabilitadas = false;
        await semComandas.SaveChangesAsync();
        Assert.IsType<NotFoundObjectResult>(await Publico(semComandas).Pedir(1, Pedido((x3, 1))));
        Assert.Equal(0, await salao.Comandas.IgnoreQueryFilters().CountAsync() + await semComandas.Comandas.IgnoreQueryFilters().CountAsync());
        _ = x2;
    }

    // ---------- pedido ----------

    [Fact]
    public async Task Pedido_vira_comanda_pelo_site_com_preco_do_servidor()
    {
        var (db, xbacon, refri) = await Lanchonete();
        var json = Json(await Publico(db).Pedir(1, Pedido((xbacon, 2), (refri, 1))));
        Assert.Equal(49.8m, json.GetProperty("total").GetDecimal());
        Assert.Equal(1, json.GetProperty("numero").GetInt32());

        var comanda = await db.Comandas.IgnoreQueryFilters().Include(c => c.Itens).SingleAsync();
        Assert.Equal(OrigemComanda.Site, comanda.Origem);
        Assert.Equal(StatusComanda.Aberta, comanda.Status);
        Assert.Equal("Maria", comanda.NomeCliente);
        Assert.Equal("4", comanda.Mesa);
        Assert.Equal("sem cebola", comanda.Observacao);
        Assert.True(comanda.PagarPorPix);
        Assert.Equal(json.GetProperty("codigo").GetString(), comanda.CodigoPublico);
        Assert.True(PedidoOnlinePublicoController.CodigoValido(comanda.CodigoPublico));
        Assert.Equal(2, comanda.Itens.Single(i => i.ProdutoId == xbacon).Quantidade);
    }

    [Fact]
    public async Task Mesmo_pedido_enviado_de_novo_nao_duplica()
    {
        var (db, xbacon, _) = await Lanchonete();
        var a = Json(await Publico(db).Pedir(1, Pedido((xbacon, 1))));
        var b = Json(await Publico(db).Pedir(1, Pedido((xbacon, 1))));
        Assert.Equal(a.GetProperty("codigo").GetString(), b.GetProperty("codigo").GetString());
        Assert.True(b.GetProperty("repetido").GetBoolean());
        Assert.Equal(1, await db.Comandas.IgnoreQueryFilters().CountAsync());

        Json(await Publico(db).Pedir(1, Pedido((xbacon, 2)))); // outro pedido de verdade
        Assert.Equal(2, await db.Comandas.IgnoreQueryFilters().CountAsync());
    }

    [Fact]
    public async Task Pedido_recusa_item_de_outra_loja_inativo_esgotado_ou_acima_do_estoque()
    {
        var (db, xbacon, refri) = await Lanchonete(estoqueRefri: 2);
        var daOutra = await db.Produtos.IgnoreQueryFilters().Where(p => p.EmpresaId == 2).Select(p => p.Id).SingleAsync();
        var inativo = await db.Produtos.IgnoreQueryFilters().Where(p => p.Nome == "Inativo").Select(p => p.Id).SingleAsync();
        var esgotado = await db.Produtos.IgnoreQueryFilters().Where(p => p.Nome == "Esgotado").Select(p => p.Id).SingleAsync();

        Assert.IsType<BadRequestObjectResult>(await Publico(db).Pedir(1, Pedido((xbacon, 1), (daOutra, 1))));
        Assert.IsType<BadRequestObjectResult>(await Publico(db).Pedir(1, Pedido((inativo, 1))));
        Assert.Contains("acabou", Mensagem(await Publico(db).Pedir(1, Pedido((esgotado, 1)))));
        Assert.Contains("Só temos 2", Mensagem(await Publico(db).Pedir(1, Pedido((refri, 3)))));
        Assert.IsType<BadRequestObjectResult>(await Publico(db).Pedir(1, Pedido((xbacon, 21))));
        Assert.IsType<BadRequestObjectResult>(await Publico(db).Pedir(1, Pedido()));
        Assert.Equal(0, await db.Comandas.IgnoreQueryFilters().CountAsync());
    }

    [Fact]
    public async Task Entrega_pede_endereco_e_celular_e_pix_so_se_a_loja_tem()
    {
        var (db, xbacon, _) = await Lanchonete(pix: false);
        var itens = new List<ItemPedidoOnline> { new(xbacon, 1) };
        Assert.Contains("endereço", Mensagem(await Publico(db).Pedir(1, new("Maria", "16991234567", ModoPedido.Entrega, null, null, null, false, itens))));
        Assert.Contains("celular", Mensagem(await Publico(db).Pedir(1, new("Maria", null, ModoPedido.Entrega, null, "Rua A, 10", null, false, itens))));
        Assert.Contains("Pix", Mensagem(await Publico(db).Pedir(1, new("Maria", null, ModoPedido.Retirar, null, null, null, true, itens))));
        Assert.Contains("Informe seu nome", Mensagem(await Publico(db).Pedir(1, new("  ", null, ModoPedido.Retirar, null, null, null, false, itens))));
        Assert.IsType<OkObjectResult>(await Publico(db).Pedir(1, new("Maria", "16991234567", ModoPedido.Entrega, "9", "Rua A, 10", null, false, itens)));
        var c = await db.Comandas.IgnoreQueryFilters().SingleAsync();
        Assert.Null(c.Mesa); // mesa só vale para comer no local
        Assert.Equal("Rua A, 10", c.Endereco);
    }

    // ---------- acompanhar e pagar ----------

    [Fact]
    public async Task Cliente_acompanha_pelo_codigo_e_ve_o_pix_com_o_total()
    {
        var (db, xbacon, refri) = await Lanchonete();
        var codigo = Json(await Publico(db).Pedir(1, Pedido((xbacon, 2), (refri, 1)))).GetProperty("codigo").GetString()!;

        var json = Json(await Publico(db).Acompanhar(codigo));
        Assert.Equal("Recebido", json.GetProperty("status").GetString());
        Assert.Equal(49.8m, json.GetProperty("total").GetDecimal());
        var pix = json.GetProperty("pix").GetProperty("copiaECola").GetString()!;
        Assert.Contains("540549.80", pix);
        Assert.Contains(ChaveAleatoria, pix);

        Assert.IsType<NotFoundObjectResult>(await Publico(db).Acompanhar("codigo-que-nao-existe-123"));
        Assert.IsType<NotFoundObjectResult>(await Publico(db).Acompanhar("1"));
    }

    [Fact]
    public async Task Ja_paguei_avisa_a_loja_e_comanda_mostra_tudo_para_a_dona()
    {
        var (db, xbacon, _) = await Lanchonete();
        var codigo = Json(await Publico(db).Pedir(1, Pedido((xbacon, 1)))).GetProperty("codigo").GetString()!;
        Assert.IsType<OkObjectResult>(await Publico(db).AvisarQuePagou(codigo));

        var comandas = new ComandasController(db) { ControllerContext = Contexto("dona") };
        var lista = Json(await comandas.Listar(1));
        var c = lista.EnumerateArray().Single();
        Assert.Equal((int)OrigemComanda.Site, c.GetProperty("Origem").GetInt32());
        Assert.True(c.GetProperty("ClienteAvisouPix").GetBoolean());
        Assert.Equal("4", c.GetProperty("Mesa").GetString());
    }

    [Fact]
    public async Task Comanda_do_site_fechada_mostra_concluido_e_some_o_pix()
    {
        var (db, xbacon, _) = await Lanchonete();
        var codigo = Json(await Publico(db).Pedir(1, Pedido((xbacon, 2)))).GetProperty("codigo").GetString()!;
        var id = await db.Comandas.IgnoreQueryFilters().Select(c => c.Id).SingleAsync();

        // Fechar usa trava de linha do Postgres (não roda no banco de memória): aqui só marca como fechada.
        // O fechamento de verdade (baixa de estoque) foi conferido num Postgres local.
        (await db.Comandas.IgnoreQueryFilters().SingleAsync(c => c.Id == id)).Status = StatusComanda.Fechada;
        await db.SaveChangesAsync();

        var json = Json(await Publico(db).Acompanhar(codigo));
        Assert.Equal("Concluido", json.GetProperty("status").GetString());
        Assert.Equal(JsonValueKind.Null, json.GetProperty("pix").ValueKind);
        Assert.IsType<NotFoundObjectResult>(await Publico(db).AvisarQuePagou(codigo));
    }

    // ---------- configuração da dona ----------

    [Fact]
    public async Task So_a_dona_configura_o_pedido_pelo_site_e_o_pix_vem_da_loja()
    {
        var (db, _, _) = await Lanchonete(pix: false);
        var pedido = new ConfigPedidoOnlineRequest(true, true, true, false, " Entrega só no Centro ");

        Assert.IsType<ForbidResult>(await new PedidoOnlineController(db) { ControllerContext = Contexto("atendente") }.Salvar(1, pedido));
        Assert.IsType<ForbidResult>(await new PedidoOnlineController(db) { ControllerContext = Contexto("estranha") }.Salvar(1, pedido));

        var dona = new PedidoOnlineController(db) { ControllerContext = Contexto("dona") };
        Assert.IsType<BadRequestObjectResult>(await dona.Salvar(1, pedido with { AceitaNoLocal = false, AceitaRetirar = false }));

        var json = Json(await dona.Salvar(1, pedido));
        Assert.Equal("Entrega só no Centro", json.GetProperty("Aviso").GetString());
        Assert.False(json.GetProperty("TemPix").GetBoolean());

        // Cadastrou o Pix da loja (uma vez, em Configurações): o pedido pelo site já oferece Pix.
        await new PixDaLojaController(db) { ControllerContext = Contexto("dona") }.Salvar(1, new PixDaLojaRequest(TipoChavePix.Celular, "(16) 99123-4567", "Ana Lanches", "Ribeirão Preto"));
        Assert.True(Json(await dona.Obter(1)).GetProperty("TemPix").GetBoolean());
        Assert.True(Json(await Publico(db).Cardapio(1)).GetProperty("temPix").GetBoolean());
        Assert.Equal(1, await db.ConfiguracoesPedidoOnline.CountAsync());
    }

    [Fact]
    public async Task Preco_por_quantidade_vale_no_pedido_e_no_pix()
    {
        var (db, xbacon, _) = await Lanchonete();
        var produto = await db.Produtos.IgnoreQueryFilters().SingleAsync(p => p.Id == xbacon);
        produto.Preco = 15;
        produto.FaixasPrecoJson = "[{\"quantidade\":2,\"preco\":25}]";
        await db.SaveChangesAsync();

        var cardapio = Json(await Publico(db).Cardapio(1));
        var item = cardapio.GetProperty("itens").EnumerateArray().Single(i => i.GetProperty("Id").GetInt32() == xbacon);
        Assert.Equal(25m, item.GetProperty("faixasPreco")[0].GetProperty("Preco").GetDecimal());

        var json = Json(await Publico(db).Pedir(1, Pedido((xbacon, 3))));
        Assert.Equal(40m, json.GetProperty("total").GetDecimal()); // 2 por 25 + 1 por 15
        var acompanhar = Json(await Publico(db).Acompanhar(json.GetProperty("codigo").GetString()!));
        Assert.Equal(40m, acompanhar.GetProperty("total").GetDecimal());
        Assert.Contains("540540.00", acompanhar.GetProperty("pix").GetProperty("copiaECola").GetString());
    }

    [Fact]
    public async Task Produto_excluido_nao_aparece_nem_entra_no_pedido()
    {
        var (db, xbacon, refri) = await Lanchonete();
        var p = await db.Produtos.IgnoreQueryFilters().SingleAsync(x => x.Id == refri);
        p.Excluido = true;
        await db.SaveChangesAsync();
        var nomes = Json(await Publico(db).Cardapio(1)).GetProperty("itens").EnumerateArray().Select(i => i.GetProperty("Nome").GetString());
        Assert.DoesNotContain("Refrigerante", nomes);
        Assert.IsType<BadRequestObjectResult>(await Publico(db).Pedir(1, Pedido((refri, 1))));
        Assert.IsType<OkObjectResult>(await Publico(db).Pedir(1, Pedido((xbacon, 1))));
    }

    // ---------- voltar da tela do pedido e mudar ----------

    private static PedidoOnlineRequest Mudado(PedidoOnlineRequest r, string? trocar = null, bool? pix = null, ModoPedido? modo = null, params (int Id, int Qtd)[] itens) =>
        r with
        {
            TrocarCodigo = trocar,
            PagarPorPix = pix ?? r.PagarPorPix,
            Modo = modo ?? r.Modo,
            Itens = itens.Length > 0 ? itens.Select(i => new ItemPedidoOnline(i.Id, i.Qtd)).ToList() : r.Itens,
        };

    [Fact]
    public async Task Trocar_Pix_agora_por_pagar_na_hora_no_mesmo_pedido_tira_o_QR()
    {
        // Era o erro: mandou com Pix, voltou, escolheu pagar na mesa e mandou de novo; o servidor devolvia o pedido
        // antigo (com Pix) e o QR abria do mesmo jeito.
        var (db, xbacon, _) = await Lanchonete();
        var comPix = Pedido((xbacon, 1));
        var codigo = Json(await Publico(db).Pedir(1, comPix)).GetProperty("codigo").GetString()!;
        Assert.NotEqual(JsonValueKind.Null, Json(await Publico(db).Acompanhar(codigo)).GetProperty("pix").ValueKind);

        // Aparelho antigo, sem o código: cai no "mesmo pedido em 2 minutos" e leva a escolha nova.
        var b = Json(await Publico(db).Pedir(1, Mudado(comPix, pix: false)));
        Assert.Equal(codigo, b.GetProperty("codigo").GetString());
        var semPix = Json(await Publico(db).Acompanhar(codigo));
        Assert.Equal(JsonValueKind.Null, semPix.GetProperty("pix").ValueKind);
        Assert.False(semPix.GetProperty("PagarPorPix").GetBoolean());

        // E volta para o Pix agora pelo código do pedido.
        Json(await Publico(db).Pedir(1, Mudado(comPix, trocar: codigo, pix: true)));
        Assert.NotEqual(JsonValueKind.Null, Json(await Publico(db).Acompanhar(codigo)).GetProperty("pix").ValueKind);
        Assert.Equal(1, await db.Comandas.IgnoreQueryFilters().CountAsync());
    }

    [Fact]
    public async Task Mudar_o_pedido_troca_itens_e_jeito_de_receber_sem_criar_outro()
    {
        var (db, xbacon, refri) = await Lanchonete();
        var primeiro = Pedido((xbacon, 1));
        var a = Json(await Publico(db).Pedir(1, primeiro));
        var codigo = a.GetProperty("codigo").GetString()!;

        var b = Json(await Publico(db).Pedir(1, Mudado(primeiro, trocar: codigo, pix: false, modo: ModoPedido.Retirar, itens: new[] { (xbacon, 2), (refri, 1) })));
        Assert.Equal(codigo, b.GetProperty("codigo").GetString());
        Assert.Equal(a.GetProperty("numero").GetInt32(), b.GetProperty("numero").GetInt32());
        Assert.True(b.GetProperty("mudado").GetBoolean());
        Assert.Equal(49.8m, b.GetProperty("total").GetDecimal());

        var c = await db.Comandas.IgnoreQueryFilters().Include(x => x.Itens).SingleAsync();
        Assert.Equal(ModoPedido.Retirar, c.Modo);
        Assert.Null(c.Mesa); // mesa só para comer aqui
        Assert.False(c.PagarPorPix);
        Assert.Equal(2, c.Itens.Count);
        Assert.Equal(2, await db.ItensComanda.CountAsync());

        var acompanhar = Json(await Publico(db).Acompanhar(codigo));
        Assert.True(acompanhar.GetProperty("podeMudar").GetBoolean());
        Assert.Equal(1, acompanhar.GetProperty("empresaId").GetInt32());
        Assert.Equal(49.8m, acompanhar.GetProperty("total").GetDecimal());
    }

    [Fact]
    public async Task Depois_que_a_loja_comeca_ou_o_cliente_avisa_que_pagou_o_pedido_nao_muda_mais()
    {
        var (db, xbacon, _) = await Lanchonete();
        var primeiro = Pedido((xbacon, 1));
        var codigo = Json(await Publico(db).Pedir(1, primeiro)).GetProperty("codigo").GetString()!;
        var c = await db.Comandas.IgnoreQueryFilters().SingleAsync();

        c.Etapa = EtapaPedido.Preparando;
        await db.SaveChangesAsync();
        var r = await Publico(db).Pedir(1, Mudado(primeiro, trocar: codigo, itens: new[] { (xbacon, 3) }));
        Assert.IsType<ConflictObjectResult>(r);
        Assert.Contains("já começou", Mensagem(r));
        Assert.False(Json(await Publico(db).Acompanhar(codigo)).GetProperty("podeMudar").GetBoolean());

        c.Etapa = EtapaPedido.Recebido;
        c.ClienteAvisouPix = true;
        await db.SaveChangesAsync();
        Assert.IsType<ConflictObjectResult>(await Publico(db).Pedir(1, Mudado(primeiro, trocar: codigo, pix: false)));

        // O mesmo pedido mandado de novo em 2 minutos também não troca o Pix de quem já avisou que pagou.
        Json(await Publico(db).Pedir(1, Mudado(primeiro, pix: false)));
        Assert.True((await db.Comandas.IgnoreQueryFilters().AsNoTracking().SingleAsync()).PagarPorPix);
        Assert.Equal(1, await db.ItensComanda.CountAsync());
    }

    [Fact]
    public async Task Codigo_de_pedido_fechado_ou_de_outra_loja_nao_muda_nada_e_vira_pedido_novo()
    {
        var (db, xbacon, _) = await Lanchonete();
        var primeiro = Pedido((xbacon, 1));
        var codigo = Json(await Publico(db).Pedir(1, primeiro)).GetProperty("codigo").GetString()!;
        var c = await db.Comandas.IgnoreQueryFilters().SingleAsync();
        c.EmpresaId = 2; // como se o código fosse de outra loja
        await db.SaveChangesAsync();

        var novo = Json(await Publico(db).Pedir(1, Mudado(primeiro, trocar: codigo, itens: new[] { (xbacon, 2) })));
        Assert.NotEqual(codigo, novo.GetProperty("codigo").GetString());
        Assert.Equal(2, await db.Comandas.IgnoreQueryFilters().CountAsync());
        Assert.Equal(1, (await db.Comandas.IgnoreQueryFilters().Include(x => x.Itens).SingleAsync(x => x.CodigoPublico == codigo)).Itens.Single().Quantidade);
    }

    [Fact]
    public void Pode_mudar_so_nos_primeiros_minutos()
    {
        var agora = DateTime.UtcNow;
        var c = new Comanda { Origem = OrigemComanda.Site, DataAbertura = agora.AddMinutes(-5) };
        Assert.True(PedidoOnlinePublicoController.PodeMudar(c, agora));
        c.DataAbertura = agora - PedidoOnlinePublicoController.JanelaParaMudar - TimeSpan.FromMinutes(1);
        Assert.False(PedidoOnlinePublicoController.PodeMudar(c, agora));
        Assert.False(PedidoOnlinePublicoController.PodeMudar(new Comanda { Origem = OrigemComanda.Balcao, DataAbertura = agora }, agora));
    }
}
