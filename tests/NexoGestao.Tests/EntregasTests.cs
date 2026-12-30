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
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Etapas do pedido pelo site (o cliente acompanha), link do motoboy com "Entreguei" e painel de entregas da loja.
public class EntregasTests
{
    private static ControllerContext Contexto(string? usuario = null)
    {
        var cfg = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>()).Build();
        var http = new DefaultHttpContext { RequestServices = new ServiceCollection().AddSingleton<IConfiguration>(cfg).BuildServiceProvider() };
        if (usuario is not null)
            http.User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, usuario) }, "teste"));
        return new ControllerContext { HttpContext = http };
    }

    private static async Task<(AppDbContext Db, int Lanche)> Lanchonete()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(w => w.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.InMemoryEventId.TransactionIgnoredWarning)).Options);
        var empresa = new Empresa { Id = 1, Nome = "Lanchonete da Ana", WhatsApp = "5516999990000" };
        db.Empresas.AddRange(empresa, new Empresa { Id = 2, Nome = "Outra" });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "de-fora", EmpresaId = 2, Papel = PapelUsuario.Dono });
        await db.SaveChangesAsync();
        await AplicadorDePerfil.AplicarAsync(db, empresa, "Alimentacao");
        var lanche = new Produto { EmpresaId = 1, Nome = "X-bacon", Categoria = "Lanches", Preco = 20, Estoque = 50, Ativo = true };
        db.Produtos.Add(lanche);
        db.ConfiguracoesPedidoOnline.Add(new ConfiguracaoPedidoOnline { EmpresaId = 1, Ativo = true, AceitaNoLocal = true, AceitaRetirar = true, AceitaEntrega = true });
        await db.SaveChangesAsync();
        return (db, lanche.Id);
    }

    private static PedidoOnlinePublicoController Publico(AppDbContext db) => new(db) { ControllerContext = Contexto() };
    private static EntregaPublicaController Motoboy(AppDbContext db) => new(db) { ControllerContext = Contexto() };
    private static EntregasController Loja(AppDbContext db, string usuario = "dona") => new(db) { ControllerContext = Contexto(usuario) };

    private static JsonElement Json(IActionResult r) => JsonSerializer.SerializeToElement(Assert.IsType<OkObjectResult>(r).Value);
    private static string Mensagem(IActionResult r) => JsonSerializer.SerializeToElement(((ObjectResult)r).Value).GetProperty("mensagem").GetString()!;

    private static async Task<(string Codigo, int Id)> PedirEntrega(AppDbContext db, int lanche, ModoPedido modo = ModoPedido.Entrega)
    {
        var req = new PedidoOnlineRequest("Maria Souza", "(16) 99123-4567", modo, modo == ModoPedido.NoLocal ? "4" : null,
            modo == ModoPedido.Entrega ? "Rua das Flores, 10" : null, "sem cebola", false, new List<ItemPedidoOnline> { new(lanche, 2) });
        var codigo = Json(await Publico(db).Pedir(1, req)).GetProperty("codigo").GetString()!;
        var id = await db.Comandas.IgnoreQueryFilters().Where(c => c.CodigoPublico == codigo).Select(c => c.Id).SingleAsync();
        return (codigo, id);
    }

    [Fact]
    public async Task Cliente_ve_as_etapas_que_a_loja_marca()
    {
        var (db, lanche) = await Lanchonete();
        var (codigo, id) = await PedirEntrega(db, lanche);

        Assert.Equal((int)EtapaPedido.Recebido, Json(await Publico(db).Acompanhar(codigo)).GetProperty("etapa").GetInt32());

        Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Preparando)));
        Assert.Equal((int)EtapaPedido.Preparando, Json(await Publico(db).Acompanhar(codigo)).GetProperty("etapa").GetInt32());

        Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "João da Silva")));
        var acompanhar = Json(await Publico(db).Acompanhar(codigo));
        Assert.Equal((int)EtapaPedido.Pronto, acompanhar.GetProperty("etapa").GetInt32());
        Assert.Equal("João", acompanhar.GetProperty("motoboy").GetString()); // só o primeiro nome para o cliente
    }

    [Fact]
    public async Task Saiu_para_entrega_pede_o_motoboy_e_cria_um_link_dificil_de_adivinhar()
    {
        var (db, lanche) = await Lanchonete();
        var (codigoCliente, id) = await PedirEntrega(db, lanche);

        Assert.Contains("quem vai levar", Mensagem(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "   "))));

        var r = Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "  João   da Silva ")));
        var codigo = r.GetProperty("CodigoEntregador").GetString()!;
        Assert.True(PedidoOnlinePublicoController.CodigoValido(codigo));
        Assert.NotEqual(codigoCliente, codigo);
        Assert.Equal("João da Silva", r.GetProperty("Entregador").GetString());

        // Marcar de novo com o mesmo motoboy não troca o link.
        Assert.Equal(codigo, Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "joão da silva"))).GetProperty("CodigoEntregador").GetString());
        // Outro motoboy: link novo, e o antigo para de abrir.
        var novo = Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "Pedro"))).GetProperty("CodigoEntregador").GetString()!;
        Assert.NotEqual(codigo, novo);
        Assert.IsType<NotFoundObjectResult>(await Motoboy(db).Ver(codigo));
        Assert.IsType<OkObjectResult>(await Motoboy(db).Ver(novo));
    }

    [Fact]
    public async Task Link_do_motoboy_mostra_so_o_necessario_e_entreguei_marca_entregue()
    {
        var (db, lanche) = await Lanchonete();
        var (codigoCliente, id) = await PedirEntrega(db, lanche);
        var codigo = Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "João"))).GetProperty("CodigoEntregador").GetString()!;

        var ver = Json(await Motoboy(db).Ver(codigo));
        Assert.Equal("Rua das Flores, 10", ver.GetProperty("Endereco").GetString());
        Assert.Equal("Maria Souza", ver.GetProperty("NomeCliente").GetString());
        Assert.Equal(40m, ver.GetProperty("total").GetDecimal());
        var texto = ver.GetRawText();
        Assert.DoesNotContain(codigoCliente, texto); // o link do cliente (e o Pix dele) não vai para o motoboy
        Assert.DoesNotContain("Custo", texto);
        Assert.DoesNotContain("Estoque", texto);
        Assert.DoesNotContain("EmpresaId", texto);

        Assert.IsType<OkObjectResult>(await Motoboy(db).Entreguei(codigo));
        var c = await db.Comandas.IgnoreQueryFilters().SingleAsync(x => x.Id == id);
        Assert.Equal(EtapaPedido.Entregue, c.Etapa);
        Assert.NotNull(c.EntregueEm);
        Assert.Equal(StatusComanda.Aberta, c.Status); // a loja ainda fecha a comanda com a forma de pagamento

        // Depois de entregue, o link não mostra mais nada do cliente.
        var depois = Json(await Motoboy(db).Ver(codigo)).GetRawText();
        Assert.DoesNotContain("Rua das Flores", depois);
        Assert.DoesNotContain("Maria", depois);
        Assert.DoesNotContain("99123", depois);
        Assert.IsType<OkObjectResult>(await Motoboy(db).Entreguei(codigo)); // tocar de novo não dá erro
        Assert.Equal((int)EtapaPedido.Entregue, Json(await Publico(db).Acompanhar(codigoCliente)).GetProperty("etapa").GetInt32());
    }

    [Fact]
    public async Task Link_do_motoboy_vence_e_some_se_o_pedido_volta_para_a_cozinha()
    {
        var (db, lanche) = await Lanchonete();
        var (_, id) = await PedirEntrega(db, lanche);
        var codigo = Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "João"))).GetProperty("CodigoEntregador").GetString()!;

        var c = await db.Comandas.IgnoreQueryFilters().SingleAsync(x => x.Id == id);
        c.SaiuEm = DateTime.UtcNow - EntregaPublicaController.ValidadeDoLink - TimeSpan.FromMinutes(1);
        await db.SaveChangesAsync();
        Assert.DoesNotContain("Rua das Flores", Json(await Motoboy(db).Ver(codigo)).GetRawText());
        Assert.IsType<NotFoundObjectResult>(await Motoboy(db).Entreguei(codigo));

        Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Preparando)));
        Assert.IsType<NotFoundObjectResult>(await Motoboy(db).Ver(codigo));
        Assert.Null((await db.Comandas.IgnoreQueryFilters().SingleAsync(x => x.Id == id)).CodigoEntregador);
        Assert.IsType<NotFoundObjectResult>(await Motoboy(db).Ver("codigo-que-nao-existe-123"));
        Assert.IsType<NotFoundObjectResult>(await Motoboy(db).Ver("1"));
    }

    [Fact]
    public async Task Na_mesa_ou_retirada_pronto_nao_pede_motoboy_nem_cria_link()
    {
        var (db, lanche) = await Lanchonete();
        var (codigo, id) = await PedirEntrega(db, lanche, ModoPedido.Retirar);
        var r = Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto)));
        Assert.Equal(JsonValueKind.Null, r.GetProperty("CodigoEntregador").ValueKind);
        Assert.Equal(JsonValueKind.Null, Json(await Publico(db).Acompanhar(codigo)).GetProperty("motoboy").ValueKind);
    }

    [Fact]
    public async Task Comanda_do_balcao_nao_tem_etapas_e_outra_loja_nao_mexe()
    {
        var (db, lanche) = await Lanchonete();
        var balcao = new Comanda { EmpresaId = 1, Numero = 99 };
        db.Comandas.Add(balcao);
        await db.SaveChangesAsync();
        Assert.IsType<BadRequestObjectResult>(await Loja(db).MudarEtapa(1, balcao.Id, new(EtapaPedido.Preparando)));
        Assert.IsType<BadRequestObjectResult>(await Loja(db).MudarEtapa(1, balcao.Id, new(null)));

        var (_, id) = await PedirEntrega(db, lanche);
        Assert.IsType<ForbidResult>(await Loja(db, "de-fora").MudarEtapa(1, id, new(EtapaPedido.Entregue)));
        var pelaOutra = await Loja(db, "de-fora").MudarEtapa(2, id, new(EtapaPedido.Entregue));
        Assert.True(pelaOutra is NotFoundObjectResult or ForbidResult);
        Assert.Equal(EtapaPedido.Recebido, (await db.Comandas.IgnoreQueryFilters().SingleAsync(x => x.Id == id)).Etapa);
    }

    [Fact]
    public async Task Painel_separa_cozinha_a_caminho_e_entregues_e_lembra_os_motoboys()
    {
        var (db, lanche) = await Lanchonete();
        var (_, a) = await PedirEntrega(db, lanche);
        var reqB = new PedidoOnlineRequest("Ana", "16988887777", ModoPedido.Entrega, null, "Rua B, 2", null, false, new List<ItemPedidoOnline> { new(lanche, 1) });
        Json(await Publico(db).Pedir(1, reqB));
        var b = await db.Comandas.IgnoreQueryFilters().Where(c => c.NomeCliente == "Ana").Select(c => c.Id).SingleAsync();
        var reqC = new PedidoOnlineRequest("Bia", "16977776666", ModoPedido.Entrega, null, "Rua C, 3", null, false, new List<ItemPedidoOnline> { new(lanche, 3) });
        Json(await Publico(db).Pedir(1, reqC));
        var c = await db.Comandas.IgnoreQueryFilters().Where(x => x.NomeCliente == "Bia").Select(x => x.Id).SingleAsync();
        await PedirEntrega(db, lanche, ModoPedido.NoLocal); // pedido da mesa não entra no painel de entregas

        Json(await Loja(db).MudarEtapa(1, b, new(EtapaPedido.Pronto, "João")));
        var codigoC = Json(await Loja(db).MudarEtapa(1, c, new(EtapaPedido.Pronto, "Pedro"))).GetProperty("CodigoEntregador").GetString()!;
        await Motoboy(db).Entreguei(codigoC);

        var painel = Json(await Loja(db).Painel(1));
        Assert.Equal(new[] { a }, painel.GetProperty("naCozinha").EnumerateArray().Select(p => p.GetProperty("Id").GetInt32()));
        var caminho = painel.GetProperty("aCaminho").EnumerateArray().Single();
        Assert.Equal(b, caminho.GetProperty("Id").GetInt32());
        Assert.Equal("João", caminho.GetProperty("Entregador").GetString());
        Assert.Equal(20m, caminho.GetProperty("total").GetDecimal());
        Assert.Equal(new[] { c }, painel.GetProperty("entregues").EnumerateArray().Select(p => p.GetProperty("Id").GetInt32()));
        Assert.Equal(new[] { "Pedro", "João" }.OrderBy(x => x), painel.GetProperty("motoboys").EnumerateArray().Select(m => m.GetString()).OrderBy(x => x));

        Assert.IsType<ForbidResult>(await Loja(db, "de-fora").Painel(1));
    }

    [Fact]
    public async Task Comandas_mostra_a_etapa_e_o_motoboy_para_a_loja()
    {
        var (db, lanche) = await Lanchonete();
        var (_, id) = await PedirEntrega(db, lanche);
        Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "João")));
        var lista = Json(await new ComandasController(db) { ControllerContext = Contexto("dona") }.Listar(1));
        var c = lista.EnumerateArray().Single();
        Assert.Equal((int)EtapaPedido.Pronto, c.GetProperty("Etapa").GetInt32());
        Assert.Equal("João", c.GetProperty("Entregador").GetString());
        Assert.True(PedidoOnlinePublicoController.CodigoValido(c.GetProperty("CodigoEntregador").GetString()));
    }

    // ---------- cadastro de entregadores ----------

    [Fact]
    public async Task Cadastro_de_entregador_pede_nome_e_whatsapp_e_guarda_so_digitos()
    {
        var (db, _) = await Lanchonete();
        Assert.Contains("nome", Mensagem(await Loja(db).CriarEntregador(1, new("  ", "16991234567"))));
        Assert.Contains("WhatsApp", Mensagem(await Loja(db).CriarEntregador(1, new("Mariana", null))));
        Assert.Contains("DDD", Mensagem(await Loja(db).CriarEntregador(1, new("Mariana", "1234"))));

        var r = Json(await Loja(db).CriarEntregador(1, new(" Mariana  Lima ", "(16) 99309-0151")));
        Assert.Equal("Mariana Lima", r.GetProperty("Nome").GetString());
        Assert.Equal("5516993090151", r.GetProperty("Telefone").GetString());

        // Mesmo WhatsApp de novo não duplica: só atualiza o nome.
        Json(await Loja(db).CriarEntregador(1, new("Mari", "16993090151")));
        var lista = Json(await Loja(db).ListarEntregadores(1)).EnumerateArray().ToList();
        Assert.Single(lista);
        Assert.Equal("Mari", lista[0].GetProperty("Nome").GetString());
    }

    [Fact]
    public async Task Entregador_de_uma_loja_nao_aparece_nem_vale_em_outra()
    {
        var (db, lanche) = await Lanchonete();
        var id = Json(await Loja(db).CriarEntregador(1, new("Mariana", "16993090151"))).GetProperty("Id").GetInt32();

        Assert.Empty(Json(await Loja(db, "de-fora").ListarEntregadores(2)).EnumerateArray());
        Assert.IsType<NotFoundObjectResult>(await Loja(db, "de-fora").EditarEntregador(2, id, new("Outro", "16988887777")));
        Assert.IsType<NotFoundObjectResult>(await Loja(db, "de-fora").RemoverEntregador(2, id));
        Assert.IsType<ForbidResult>(await Loja(db, "de-fora").ListarEntregadores(1));

        // A outra loja não consegue mandar o pedido dela com o entregador desta.
        db.ConfiguracoesPedidoOnline.Add(new ConfiguracaoPedidoOnline { EmpresaId = 2, Ativo = true, AceitaEntrega = true });
        var comandaDeFora = new Comanda { EmpresaId = 2, Numero = 1, Origem = OrigemComanda.Site, Modo = ModoPedido.Entrega, CodigoPublico = PedidoOnlinePublicoController.NovoCodigo() };
        db.Comandas.Add(comandaDeFora);
        await db.SaveChangesAsync();
        Assert.Contains("não está mais cadastrado", Mensagem(await Loja(db, "de-fora").MudarEtapa(2, comandaDeFora.Id, new(EtapaPedido.Pronto, null, id))));
        _ = lanche;
    }

    [Fact]
    public async Task Saiu_com_entregador_cadastrado_devolve_o_whatsapp_dele_so_para_a_loja()
    {
        var (db, lanche) = await Lanchonete();
        var id = Json(await Loja(db).CriarEntregador(1, new("Mariana", "16993090151"))).GetProperty("Id").GetInt32();
        var (codigoCliente, comandaId) = await PedirEntrega(db, lanche);

        var r = Json(await Loja(db).MudarEtapa(1, comandaId, new(EtapaPedido.Pronto, null, id)));
        Assert.Equal("Mariana", r.GetProperty("Entregador").GetString());
        Assert.Equal("5516993090151", r.GetProperty("telefoneEntregador").GetString());
        var codigo = r.GetProperty("CodigoEntregador").GetString()!;

        var lista = Json(await new ComandasController(db) { ControllerContext = Contexto("dona") }.Listar(1));
        Assert.Equal("5516993090151", lista.EnumerateArray().Single().GetProperty("TelefoneEntregador").GetString());
        var painel = Json(await Loja(db).Painel(1));
        Assert.Equal("5516993090151", painel.GetProperty("aCaminho").EnumerateArray().Single().GetProperty("TelefoneEntregador").GetString());
        Assert.Equal("Mariana", painel.GetProperty("entregadores").EnumerateArray().Single().GetProperty("Nome").GetString());

        // O telefone do motoboy não vai para o cliente nem para a página do motoboy.
        Assert.DoesNotContain("993090151", Json(await Publico(db).Acompanhar(codigoCliente)).GetRawText());
        Assert.DoesNotContain("993090151", Json(await Motoboy(db).Ver(codigo)).GetRawText());
    }

    [Fact]
    public async Task Remover_entregador_tira_da_lista_mas_o_pedido_antigo_continua_com_o_nome()
    {
        var (db, lanche) = await Lanchonete();
        var id = Json(await Loja(db).CriarEntregador(1, new("Mariana", "16993090151"))).GetProperty("Id").GetInt32();
        var (_, comandaId) = await PedirEntrega(db, lanche);
        Json(await Loja(db).MudarEtapa(1, comandaId, new(EtapaPedido.Pronto, null, id)));

        Assert.IsType<OkObjectResult>(await Loja(db).RemoverEntregador(1, id));
        Assert.Empty(Json(await Loja(db).ListarEntregadores(1)).EnumerateArray());
        Assert.Equal("Mariana", (await db.Comandas.IgnoreQueryFilters().SingleAsync(c => c.Id == comandaId)).Entregador);
        Assert.Contains("não está mais cadastrado", Mensagem(await Loja(db).MudarEtapa(1, comandaId, new(EtapaPedido.Pronto, null, id))));

        var editado = Json(await Loja(db).CriarEntregador(1, new("Pedro", "16988887777")));
        var outro = Json(await Loja(db).EditarEntregador(1, editado.GetProperty("Id").GetInt32(), new("Pedro Silva", "16977776666")));
        Assert.Equal("5516977776666", outro.GetProperty("Telefone").GetString());
    }

    [Fact]
    public async Task Loja_ve_o_motoboy_no_mapa_so_enquanto_o_pedido_esta_a_caminho()
    {
        var (db, lanche) = await Lanchonete();
        var (_, id) = await PedirEntrega(db, lanche);
        var codigoMotoboy = Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "João"))).GetProperty("CodigoEntregador").GetString()!;

        Assert.IsType<BadRequestObjectResult>(await Motoboy(db).MandarLocal(codigoMotoboy, new(200, 10)));
        Json(await Motoboy(db).MandarLocal(codigoMotoboy, new(-21.17781234, -47.81031234)));

        var caminho = Json(await Loja(db).Painel(1)).GetProperty("aCaminho")[0].GetProperty("motoboyAgora");
        Assert.Equal(-21.17781, caminho.GetProperty("latitude").GetDouble(), 5);
        Assert.True(Json(await Motoboy(db).Ver(codigoMotoboy)).GetProperty("mostrandoLocal").GetBoolean());

        // Entregou: o ponto é apagado e o link não aceita mais.
        Json(await Motoboy(db).Entreguei(codigoMotoboy));
        var c = await db.Comandas.IgnoreQueryFilters().SingleAsync(x => x.Id == id);
        Assert.Null(c.LatitudeMotoboy);
        Assert.Null(c.LocalizacaoEm);
        Assert.IsType<NotFoundObjectResult>(await Motoboy(db).MandarLocal(codigoMotoboy, new(-21.1, -47.8)));
    }

    [Fact]
    public async Task Parar_de_mostrar_e_pedido_voltar_apagam_o_ponto()
    {
        var (db, lanche) = await Lanchonete();
        var (_, id) = await PedirEntrega(db, lanche);
        var codigoMotoboy = Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.Pronto, "João"))).GetProperty("CodigoEntregador").GetString()!;
        Json(await Motoboy(db).MandarLocal(codigoMotoboy, new(-21.1, -47.8)));
        Json(await Motoboy(db).PararLocal(codigoMotoboy));
        Assert.Null((await db.Comandas.IgnoreQueryFilters().SingleAsync(x => x.Id == id)).LatitudeMotoboy);

        Json(await Motoboy(db).MandarLocal(codigoMotoboy, new(-21.1, -47.8)));
        Json(await Loja(db).MudarEtapa(1, id, new(EtapaPedido.AguardandoMotoboy)));
        Assert.Null((await db.Comandas.IgnoreQueryFilters().SingleAsync(x => x.Id == id)).LatitudeMotoboy);
    }

    [Fact]
    public async Task Relatorio_conta_entregas_e_tempo_de_cada_motoboy()
    {
        var (db, lanche) = await Lanchonete();
        var agora = DateTime.UtcNow;
        foreach (var (motoboy, minutos) in new[] { ("João", 10), ("João", 30), ("Pedro", 20) })
        {
            var (_, id) = await PedirEntrega(db, lanche);
            var c = await db.Comandas.IgnoreQueryFilters().SingleAsync(x => x.Id == id);
            c.Etapa = EtapaPedido.Entregue;
            c.Entregador = motoboy;
            c.DataAbertura = agora.AddMinutes(-minutos - 15);
            c.SaiuEm = agora.AddMinutes(-minutos);
            c.EntregueEm = agora;
            await db.SaveChangesAsync();
        }
        var hoje = DateOnly.FromDateTime(agora.AddHours(-3)).ToString("yyyy-MM-dd");
        var r = Json(await Loja(db).Relatorio(1, hoje, hoje));
        Assert.Equal(3, r.GetProperty("resumo").GetProperty("Entregas").GetInt32());
        Assert.Equal(20, r.GetProperty("resumo").GetProperty("MediaNaRua").GetInt32());
        var joao = r.GetProperty("porMotoboy")[0];
        Assert.Equal("João", joao.GetProperty("motoboy").GetString());
        Assert.Equal(2, joao.GetProperty("resumo").GetProperty("Entregas").GetInt32());
        Assert.Equal(30, joao.GetProperty("resumo").GetProperty("MaisDemorada").GetProperty("MinutosNaRua").GetInt32());

        Assert.IsType<ForbidResult>(await Loja(db, "de-fora").Relatorio(1, hoje, hoje));
    }

    // ---------- regras da entrega: horário, taxa por bairro, pedido mínimo e 18 anos ----------

    private static PedidoOnlineRequest PedidoComBairro(int lanche, int quantidade, string? bairro, bool idade = false) =>
        new("Maria Souza", "(16) 99123-4567", ModoPedido.Entrega, null, "Rua das Flores, 10", null, false,
            new List<ItemPedidoOnline> { new(lanche, quantidade) }, Bairro: bairro, ConfirmouIdade: idade);

    [Fact]
    public void Horario_que_passa_da_meia_noite_vale_ate_a_madrugada()
    {
        var horarios = new List<HorarioDoDia> { new(5, "18:00", "02:00") }; // sexta 18h às 2h de sábado
        DateTime Brasilia(int dia, int hora, int min = 0) => new DateTime(2027, 1, dia, hora, min, 0, DateTimeKind.Utc).AddHours(3);
        // 1º de janeiro de 2027 é sexta.
        Assert.False(RegrasDaEntrega.EstaAberta(horarios, Brasilia(1, 17, 59)));
        Assert.True(RegrasDaEntrega.EstaAberta(horarios, Brasilia(1, 18)));
        Assert.True(RegrasDaEntrega.EstaAberta(horarios, Brasilia(2, 1, 30))); // sábado de madrugada
        Assert.False(RegrasDaEntrega.EstaAberta(horarios, Brasilia(2, 2)));
        Assert.Equal("Abre hoje às 18:00.", RegrasDaEntrega.QuandoAbre(horarios, Brasilia(1, 10)));
        Assert.Equal("Abre sexta às 18:00.", RegrasDaEntrega.QuandoAbre(horarios, Brasilia(2, 10)));
        Assert.True(RegrasDaEntrega.EstaAberta(null, Brasilia(2, 10))); // sem horário: sempre aberta
        Assert.NotNull(RegrasDaEntrega.Validar(new List<HorarioDoDia> { new(1, "25:00", "02:00") }, out _));
    }

    [Fact]
    public async Task Taxa_do_bairro_entra_no_pedido_e_no_total()
    {
        var (db, lanche) = await Lanchonete();
        var config = await db.ConfiguracoesPedidoOnline.SingleAsync();
        config.TaxasPorBairroJson = RegrasDaEntrega.EscreverBairros(new() { new("Centro", 5), new("Jardim Paulista", 8.5m) });
        config.PedidoMinimo = 30;
        await db.SaveChangesAsync();

        Assert.Equal("Escolha o seu bairro.", Mensagem(await Publico(db).Pedir(1, PedidoComBairro(lanche, 2, null))));
        Assert.Contains("não entrega nesse bairro", Mensagem(await Publico(db).Pedir(1, PedidoComBairro(lanche, 2, "Vila Nova"))));
        Assert.Contains("mínimo para entrega é R$ 30,00. Falta R$ 10,00", Mensagem(await Publico(db).Pedir(1, PedidoComBairro(lanche, 1, "centro"))));

        var ok = Json(await Publico(db).Pedir(1, PedidoComBairro(lanche, 2, "jardim paulista")));
        Assert.Equal(48.5m, ok.GetProperty("total").GetDecimal());
        var comanda = await db.Comandas.IgnoreQueryFilters().SingleAsync();
        Assert.Equal("Jardim Paulista", comanda.Bairro);
        Assert.Equal(8.5m, comanda.TaxaEntrega);
        Assert.Equal(48.5m, Json(await Publico(db).Acompanhar(comanda.CodigoPublico!)).GetProperty("total").GetDecimal());

        // A venda ao fechar soma a taxa (o fechar usa SQL do Postgres; fica para o teste de ponta a ponta).
    }

    [Fact]
    public async Task Outros_bairros_com_taxa_e_loja_fechada_e_idade()
    {
        var (db, lanche) = await Lanchonete();
        var config = await db.ConfiguracoesPedidoOnline.SingleAsync();
        config.TaxasPorBairroJson = RegrasDaEntrega.EscreverBairros(new() { new("Centro", 5) });
        config.TaxaOutrosBairros = 12;
        config.ConfirmarIdade = true;
        await db.SaveChangesAsync();

        Assert.Contains("18 anos", Mensagem(await Publico(db).Pedir(1, PedidoComBairro(lanche, 1, "Vila Nova"))));
        Assert.Equal(32m, Json(await Publico(db).Pedir(1, PedidoComBairro(lanche, 1, "Vila Nova", idade: true))).GetProperty("total").GetDecimal());

        // Fechada o dia todo (só abre num dia que não é hoje): não recebe pedido novo.
        var hoje = (int)(DateTime.UtcNow + RegrasDaEntrega.Brasilia).DayOfWeek;
        config.HorariosJson = RegrasDaEntrega.EscreverHorarios(new() { new((hoje + 3) % 7, "18:00", "23:00") });
        await db.SaveChangesAsync();
        var cardapio = Json(await Publico(db).Cardapio(1));
        Assert.False(cardapio.GetProperty("aberta").GetBoolean());
        Assert.Contains("A loja está fechada agora", Mensagem(await Publico(db).Pedir(1, PedidoComBairro(lanche, 2, "Centro", idade: true))));
    }

    [Fact]
    public async Task Dona_salva_bairros_horario_e_minimo()
    {
        var (db, _) = await Lanchonete();
        var loja = new PedidoOnlineController(db) { ControllerContext = Contexto("dona") };
        var regras = new RegrasEntregaRequest(25, new() { new(" Centro ", 5), new("Vila Nova", 7) }, null,
            new() { new(5, "18:00", "02:00"), new(6, "18:00", "02:00") }, true);
        Json(await loja.Salvar(1, new ConfigPedidoOnlineRequest(true, true, true, true, null, Entrega: regras)));
        var c = await db.ConfiguracoesPedidoOnline.SingleAsync();
        Assert.Equal(25m, c.PedidoMinimo);
        Assert.True(c.ConfirmarIdade);
        Assert.Equal("Centro", RegrasDaEntrega.LerBairros(c.TaxasPorBairroJson)[0].Bairro);
        Assert.Equal(2, RegrasDaEntrega.LerHorarios(c.HorariosJson)!.Count);

        var repetido = new RegrasEntregaRequest(null, new() { new("Centro", 5), new("centro", 6) }, null, null, false);
        Assert.IsType<BadRequestObjectResult>(await loja.Salvar(1, new ConfigPedidoOnlineRequest(true, true, true, true, null, Entrega: repetido)));
    }
}
