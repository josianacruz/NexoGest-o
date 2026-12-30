using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Agenda;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;
using Xunit;

namespace NexoGestao.Tests;

// Lista de espera do salão: quando uma cliente cancela, a vaga vai para a primeira da lista que cabe no horário,
// uma pessoa por vez. Ela aceita ou recusa pelo link; se não responde no prazo, a vaga passa para a próxima.
public class ListaDeEsperaTests
{
    private static AppDbContext Banco() => new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static readonly DateTime Amanha = ContasDoSalao.AgoraBrasilia().Date.AddDays(1);
    private static DateTime Em(DateTime dia, int hora, int minuto = 0) => DateTime.SpecifyKind(dia.Date.AddHours(hora).AddMinutes(minuto), DateTimeKind.Utc);
    // Relógio fixo dos testes: véspera às 18:00.
    private static DateTime Vespera18h => Em(Amanha.AddDays(-1), 18);

    private record Cena(AppDbContext Db, int AgAna, int Ana, int Carla, int Bia, int Julia, int Duda, int Escova, int Progressiva);

    private static async Task<Cena> Montar()
    {
        var db = Banco();
        db.Empresas.Add(new Empresa { Id = 1, Nome = "Studio Bela", WhatsApp = "5516999990000" });
        db.Empresas.Add(new Empresa { Id = 2, Nome = "Outro salão" });
        db.Empresas.Add(new Empresa { Id = 3, Nome = "Lojinha da Jô" });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona2", EmpresaId = 2, Papel = PapelUsuario.Dono });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona3", EmpresaId = 3, Papel = PapelUsuario.Dono });
        foreach (var m in PerfisDeAcesso.Modulos["Salao"])
        {
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = 1, Modulo = m, Habilitado = true });
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = 2, Modulo = m, Habilitado = true });
        }
        foreach (var m in PerfisDeAcesso.Modulos["Loja"])
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = 3, Modulo = m, Habilitado = true });
        for (var d = 0; d < 7; d++)
            db.ConfiguracoesDiaSemana.Add(new ConfiguracaoDiaSemana { EmpresaId = 1, DiaSemana = d, Ativo = true, HoraInicio = "08:00", HoraFim = "18:00" });

        var escova = new Servico { EmpresaId = 1, Nome = "Escova", DuracaoMinutos = 60, Preco = 50, Ativo = true };
        var progressiva = new Servico { EmpresaId = 1, Nome = "Progressiva", DuracaoMinutos = 180, Preco = 300, Ativo = true };
        db.Servicos.AddRange(escova, progressiva);
        var ana = new Cliente { EmpresaId = 1, Nome = "Ana Lima", Telefone = "16991112222" };
        var carla = new Cliente { EmpresaId = 1, Nome = "Carla Souza", Telefone = "16997771111" };
        var bia = new Cliente { EmpresaId = 1, Nome = "Bia Reis", Telefone = "16993334444" };
        var julia = new Cliente { EmpresaId = 1, Nome = "Júlia", Telefone = "16995556666" };
        var duda = new Cliente { EmpresaId = 2, Nome = "Duda", Telefone = "16990000000" };
        db.Clientes.AddRange(ana, carla, bia, julia, duda);
        await db.SaveChangesAsync();

        // Amanhã: Ana às 14:00 (1 hora) e Júlia às 15:00. Se Ana cancela, sobra 1 hora livre.
        var agAna = new Agendamento { EmpresaId = 1, ClienteId = ana.Id, ServicoId = escova.Id, ServicoNome = "Escova", DataHora = Em(Amanha, 14), DuracaoMinutos = 60, Valor = 50 };
        db.Agendamentos.AddRange(agAna,
            new Agendamento { EmpresaId = 1, ClienteId = julia.Id, ServicoNome = "Corte", DataHora = Em(Amanha, 15), DuracaoMinutos = 60, Valor = 80 });
        await db.SaveChangesAsync();
        return new Cena(db, agAna.Id, ana.Id, carla.Id, bia.Id, julia.Id, duda.Id, escova.Id, progressiva.Id);
    }

    private static ControllerContext Logada(string usuario) => new()
    {
        HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, usuario) }, "teste")) },
    };

    private static EsperaController Dona(AppDbContext db, string usuario = "dona", DateTime? agora = null)
    {
        var fixo = agora ?? Vespera18h;
        return new EsperaController(db) { ControllerContext = Logada(usuario), Agora = () => fixo };
    }

    private static OfertaPublicaController Link(AppDbContext db, DateTime? agora = null)
    {
        var fixo = agora ?? Vespera18h;
        return new OfertaPublicaController(db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }, Agora = () => fixo };
    }

    private static LembretePublicoController Lembrete(AppDbContext db)
    {
        var fixo = Vespera18h;
        return new LembretePublicoController(db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }, Agora = () => fixo };
    }

    private static JsonElement Json(IActionResult r) => JsonDocument.Parse(JsonSerializer.Serialize(Assert.IsType<OkObjectResult>(r).Value)).RootElement;

    private static Task<IActionResult> Entrar(AppDbContext db, int clienteId, int servicoId, DateTime? dia = null, string? de = null, string? ate = null) =>
        Dona(db).Entrar(1, new EntrarNaEsperaRequest(clienteId, servicoId, null, null, dia, de, ate));

    // A cliente cancela pelo link do lembrete (o caminho mais comum).
    private static async Task AnaCancelaPeloLembrete(Cena c)
    {
        var a = await c.Db.Agendamentos.IgnoreQueryFilters().SingleAsync(x => x.Id == c.AgAna);
        a.TokenLembrete = LembretesController.GerarToken();
        await c.Db.SaveChangesAsync();
        Assert.IsType<OkObjectResult>(await Lembrete(c.Db).Cancelar(a.TokenLembrete));
    }

    private static Task<List<OfertaDeVaga>> Ofertas(AppDbContext db) => db.OfertasDeVaga.IgnoreQueryFilters().Include(o => o.Espera).OrderBy(o => o.Id).ToListAsync();

    [Fact]
    public async Task Cancelou_pelo_lembrete_a_vaga_vai_para_a_primeira_da_lista_e_so_para_ela()
    {
        var c = await Montar();
        Assert.IsType<OkObjectResult>(await Entrar(c.Db, c.Carla, c.Escova, Amanha));
        Assert.IsType<OkObjectResult>(await Entrar(c.Db, c.Bia, c.Escova));

        await AnaCancelaPeloLembrete(c);

        var ofertas = await Ofertas(c.Db);
        var oferta = Assert.Single(ofertas); // uma pessoa por vez
        Assert.Equal(c.Carla, oferta.Espera.ClienteId);
        Assert.Equal(Em(Amanha, 14), oferta.DataHora);
        Assert.Equal(StatusOferta.Aguardando, oferta.Status);
        Assert.Equal(c.AgAna, oferta.AgendamentoCanceladoId);
        Assert.Equal(48, oferta.Token.Length);
        Assert.Null(oferta.ExpiraEm); // o prazo só começa quando a dona envia
        Assert.True(await c.Db.Notificacoes.IgnoreQueryFilters().AnyAsync(n => n.EmpresaId == 1 && n.Titulo == ListaDeEspera.TituloOferecer && n.ClienteNome == "Carla Souza"));
    }

    [Fact]
    public async Task Aceitou_entra_na_agenda_confirmada_no_lugar_de_quem_cancelou()
    {
        var c = await Montar();
        await Entrar(c.Db, c.Carla, c.Escova);
        await AnaCancelaPeloLembrete(c);
        var oferta = (await Ofertas(c.Db)).Single();

        var pagina = Json(await Link(c.Db).Obter(oferta.Token));
        Assert.Equal("Carla", pagina.GetProperty("primeiroNome").GetString());
        Assert.Equal("Escova", pagina.GetProperty("servicoNome").GetString());
        Assert.Equal("Aguardando", pagina.GetProperty("status").GetString());
        var texto = pagina.ToString();
        Assert.DoesNotContain("97771111", texto);
        Assert.DoesNotContain("Souza", texto);
        Assert.DoesNotContain("Ana", texto);

        Assert.IsType<OkObjectResult>(await Link(c.Db).Aceitar(oferta.Token));
        // Tocou duas vezes: não marca de novo.
        Assert.IsType<OkObjectResult>(await Link(c.Db).Aceitar(oferta.Token));

        var novos = await c.Db.Agendamentos.IgnoreQueryFilters().Where(a => a.Origem == OrigemAgendamento.ListaDeEspera).ToListAsync();
        var novo = Assert.Single(novos);
        Assert.Equal(c.Carla, novo.ClienteId);
        Assert.Equal(Em(Amanha, 14), novo.DataHora);
        Assert.Equal(StatusAgendamento.Confirmado, novo.Status);
        Assert.Equal(c.AgAna, novo.EntrouNoLugarDeId);
        Assert.Equal(50, novo.Valor);

        var depois = (await Ofertas(c.Db)).Single();
        Assert.Equal(StatusOferta.Aceita, depois.Status);
        Assert.Equal(novo.Id, depois.AgendamentoNovoId);
        Assert.Equal(StatusEspera.EntrouNoLugar, depois.Espera.Status);
        Assert.True(await c.Db.Notificacoes.IgnoreQueryFilters().AnyAsync(n => n.Titulo == ListaDeEspera.TituloEntrou && n.AgendamentoId == novo.Id));

        // A agenda da dona mostra quem entrou no lugar.
        var agenda = new AgendamentosController(c.Db) { ControllerContext = Logada("dona") };
        var lista = Json(await agenda.Listar(1, Amanha, Amanha));
        var item = lista.EnumerateArray().Single(x => x.GetProperty("Id").GetInt32() == novo.Id);
        Assert.Equal("ListaDeEspera", item.GetProperty("Origem").GetString());
        Assert.Equal(c.AgAna, item.GetProperty("EntrouNoLugarDeId").GetInt32());
    }

    [Fact]
    public async Task Nao_pode_a_vaga_passa_para_a_proxima_da_lista()
    {
        var c = await Montar();
        await Entrar(c.Db, c.Carla, c.Escova);
        await Entrar(c.Db, c.Bia, c.Escova);
        await AnaCancelaPeloLembrete(c);
        var primeira = (await Ofertas(c.Db)).Single();

        Assert.IsType<OkObjectResult>(await Link(c.Db).Recusar(primeira.Token));

        var ofertas = await Ofertas(c.Db);
        Assert.Equal(2, ofertas.Count);
        Assert.Equal(StatusOferta.Recusada, ofertas[0].Status);
        Assert.Equal(StatusEspera.Esperando, ofertas[0].Espera.Status); // Carla continua na lista para outro horário
        Assert.Equal(c.Bia, ofertas[1].Espera.ClienteId);
        Assert.Equal(StatusOferta.Aguardando, ofertas[1].Status);

        // O link antigo da Carla não aceita mais.
        Assert.IsType<ConflictObjectResult>(await Link(c.Db).Aceitar(primeira.Token));
        // Bia recusa também: ninguém mais pode, a dona é avisada e a Carla não recebe de novo o mesmo horário.
        Assert.IsType<OkObjectResult>(await Link(c.Db).Recusar(ofertas[1].Token));
        Assert.Equal(2, (await Ofertas(c.Db)).Count);
        Assert.True(await c.Db.Notificacoes.IgnoreQueryFilters().AnyAsync(n => n.Titulo == ListaDeEspera.TituloNinguem));
    }

    [Fact]
    public async Task Sem_resposta_no_prazo_a_vaga_passa_para_a_proxima()
    {
        var c = await Montar();
        await Entrar(c.Db, c.Carla, c.Escova);
        await Entrar(c.Db, c.Bia, c.Escova);
        await AnaCancelaPeloLembrete(c);
        var primeira = (await Ofertas(c.Db)).Single();

        var enviada = Json(await Dona(c.Db).MarcarEnviada(1, primeira.Id));
        Assert.Equal(Vespera18h.AddMinutes(ListaDeEspera.MinutosParaResponder), enviada.GetProperty("ExpiraEm").GetDateTime());

        // Ainda no prazo: nada muda.
        await Dona(c.Db, agora: Vespera18h.AddMinutes(30)).Listar(1);
        Assert.Single(await Ofertas(c.Db));

        // Passou o prazo: quando a dona abre a agenda, a vaga vai para a Bia.
        var lista = Json(await Dona(c.Db, agora: Vespera18h.AddMinutes(61)).Listar(1));
        var ofertas = await Ofertas(c.Db);
        Assert.Equal(StatusOferta.SemResposta, ofertas[0].Status);
        Assert.Equal(c.Bia, ofertas[1].Espera.ClienteId);
        Assert.Equal(StatusOferta.Aguardando, ofertas[1].Status);
        Assert.Contains(lista.GetProperty("ofertas").EnumerateArray(), o => o.GetProperty("Status").GetString() == "Aguardando" && o.GetProperty("ClienteNome").GetString() == "Bia Reis");

        // E o link da Carla avisa que o prazo acabou.
        var pagina = Json(await Link(c.Db, Vespera18h.AddMinutes(62)).Obter(primeira.Token));
        Assert.Equal("SemResposta", pagina.GetProperty("status").GetString());
    }

    [Fact]
    public async Task Dona_pode_passar_para_a_proxima_sem_esperar_o_prazo()
    {
        var c = await Montar();
        await Entrar(c.Db, c.Carla, c.Escova);
        await Entrar(c.Db, c.Bia, c.Escova);
        await AnaCancelaPeloLembrete(c);
        var primeira = (await Ofertas(c.Db)).Single();

        Assert.IsType<OkObjectResult>(await Dona(c.Db).Pular(1, primeira.Id));
        var ofertas = await Ofertas(c.Db);
        Assert.Equal(StatusOferta.SemResposta, ofertas[0].Status);
        Assert.Equal(c.Bia, ofertas[1].Espera.ClienteId);
    }

    [Fact]
    public async Task So_oferece_para_quem_aceita_o_dia_o_horario_e_cabe_no_tempo_livre()
    {
        var c = await Montar();
        await Entrar(c.Db, c.Carla, c.Progressiva);                 // 3 horas: não cabe na 1 hora livre
        await Entrar(c.Db, c.Bia, c.Escova, Amanha.AddDays(1));     // outro dia
        var julia = await Entrar(c.Db, c.Julia, c.Escova, null, "08:00", "12:00"); // só de manhã
        Assert.IsType<OkObjectResult>(julia);

        await AnaCancelaPeloLembrete(c);
        Assert.Empty(await Ofertas(c.Db));
    }

    [Fact]
    public async Task Quem_cancelou_nao_recebe_a_propria_vaga_e_quem_tem_horario_que_bate_tambem_nao()
    {
        var c = await Montar();
        await Entrar(c.Db, c.Ana, c.Escova);   // a própria Ana também está na lista
        await Entrar(c.Db, c.Julia, c.Escova); // Júlia já tem horário às 15:00 (não bate com 14:00, então recebe)
        await AnaCancelaPeloLembrete(c);
        var oferta = (await Ofertas(c.Db)).Single();
        Assert.Equal(c.Julia, oferta.Espera.ClienteId);
    }

    [Fact]
    public async Task Horario_que_alguem_ocupou_antes_de_ela_aceitar_nao_marca_duas_pessoas()
    {
        var c = await Montar();
        await Entrar(c.Db, c.Carla, c.Escova);
        await AnaCancelaPeloLembrete(c);
        var oferta = (await Ofertas(c.Db)).Single();

        // A dona marcou outra pessoa por fora no mesmo horário.
        c.Db.Agendamentos.Add(new Agendamento { EmpresaId = 1, ClienteId = c.Bia, ServicoNome = "Corte", DataHora = Em(Amanha, 14), DuracaoMinutos = 60, Valor = 80 });
        await c.Db.SaveChangesAsync();

        Assert.IsType<ConflictObjectResult>(await Link(c.Db).Aceitar(oferta.Token));
        Assert.False(await c.Db.Agendamentos.IgnoreQueryFilters().AnyAsync(a => a.Origem == OrigemAgendamento.ListaDeEspera));
        Assert.Equal(StatusOferta.Cancelada, (await Ofertas(c.Db)).Single().Status);
    }

    [Fact]
    public async Task Dona_cancelando_pela_agenda_tambem_chama_a_lista()
    {
        var c = await Montar();
        await Entrar(c.Db, c.Carla, c.Escova);
        var agenda = new AgendamentosController(c.Db) { ControllerContext = Logada("dona") };
        Assert.IsType<OkObjectResult>(await agenda.AtualizarStatus(1, c.AgAna, new AtualizarStatusRequest("Cancelado")));
        Assert.Equal(c.Carla, (await Ofertas(c.Db)).Single().Espera.ClienteId);
    }

    [Fact]
    public async Task Entrou_na_lista_depois_do_cancelamento_recebe_a_vaga_que_ja_estava_aberta()
    {
        var c = await Montar();
        await AnaCancelaPeloLembrete(c);
        Assert.Empty(await Ofertas(c.Db));

        var r = Json(await Entrar(c.Db, c.Carla, c.Escova));
        var oferta = (await Ofertas(c.Db)).Single();
        Assert.Equal(oferta.Id, r.GetProperty("ofertaId").GetInt32());
        Assert.Equal(Em(Amanha, 14), oferta.DataHora);
    }

    [Fact]
    public async Task Botao_oferecer_na_agenda_e_sair_da_lista()
    {
        var c = await Montar();
        await AnaCancelaPeloLembrete(c);
        Assert.IsType<ConflictObjectResult>(await Dona(c.Db).Oferecer(1, new OferecerVagaRequest(c.AgAna))); // lista vazia

        var carla = Json(await Entrar(c.Db, c.Carla, c.Escova)).GetProperty("Id").GetInt32();
        await Entrar(c.Db, c.Bia, c.Escova);
        // Já está oferecida para a Carla: não oferece duas vezes.
        Assert.IsType<ConflictObjectResult>(await Dona(c.Db).Oferecer(1, new OferecerVagaRequest(c.AgAna)));

        // Carla sai da lista: a vaga dela vai para a Bia.
        Assert.IsType<OkObjectResult>(await Dona(c.Db).Sair(1, carla));
        var ofertas = await Ofertas(c.Db);
        Assert.Equal(StatusOferta.Cancelada, ofertas[0].Status);
        Assert.Equal(c.Bia, ofertas[1].Espera.ClienteId);

        // Horário que não está vago não é oferecido.
        Assert.IsType<ConflictObjectResult>(await Dona(c.Db).Oferecer(1, new OferecerVagaRequest(ofertas[1].AgendamentoCanceladoId!.Value + 1)));
    }

    [Fact]
    public async Task Cada_loja_so_ve_a_sua_lista_e_loja_sem_agenda_nao_usa()
    {
        var c = await Montar();
        await Entrar(c.Db, c.Carla, c.Escova);

        Assert.IsType<ForbidResult>(await Dona(c.Db, "dona3").Listar(3));
        Assert.IsType<ForbidResult>(await Dona(c.Db, "dona2").Listar(1));
        // Cliente de outro salão não entra na lista deste.
        Assert.IsType<BadRequestObjectResult>(await Dona(c.Db).Entrar(1, new EntrarNaEsperaRequest(c.Duda, c.Escova, null, null, null, null, null)));

        var outra = Json(await Dona(c.Db, "dona2").Listar(2));
        Assert.Equal(0, outra.GetProperty("esperando").GetArrayLength());
        Assert.IsType<NotFoundObjectResult>(await Dona(c.Db, "dona2").Sair(2, (await c.Db.EsperasAgenda.IgnoreQueryFilters().FirstAsync()).Id));

        Assert.IsType<NotFoundObjectResult>(await Link(c.Db).Obter(new string('0', 48)));
    }

    [Fact]
    public async Task Mesma_cliente_nao_entra_duas_vezes_para_o_mesmo_dia_e_validacoes()
    {
        var c = await Montar();
        Assert.IsType<OkObjectResult>(await Entrar(c.Db, c.Carla, c.Escova));
        Assert.IsType<ConflictObjectResult>(await Entrar(c.Db, c.Carla, c.Escova));
        Assert.IsType<OkObjectResult>(await Entrar(c.Db, c.Carla, c.Escova, Amanha));
        Assert.IsType<BadRequestObjectResult>(await Entrar(c.Db, c.Bia, c.Escova, Amanha.AddDays(-3)));
        Assert.IsType<BadRequestObjectResult>(await Entrar(c.Db, c.Bia, c.Escova, null, "12:00", "09:00"));
        Assert.IsType<BadRequestObjectResult>(await Entrar(c.Db, c.Bia, c.Escova, null, "9h", null));
    }
    private static AgendamentoPublicoController Agendar(AppDbContext db) =>
        new(db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }, AgoraBrasilia = () => Vespera18h };

    [Fact]
    public async Task Cliente_entra_sozinha_na_lista_pelo_link_de_agendar()
    {
        var c = await Montar();
        var escova = await c.Db.Servicos.IgnoreQueryFilters().SingleAsync(s => s.Id == c.Escova);
        escova.PermiteAutoagendamento = true;
        await c.Db.SaveChangesAsync();

        var r = await Agendar(c.Db).EntrarNaEspera(1, new EntrarNaEsperaPublicaRequest(c.Escova, Amanha, "tarde", "Fernanda Dias", "(16) 98888-1234"));
        Assert.False(Json(r).GetProperty("jaEstava").GetBoolean());
        var espera = await c.Db.EsperasAgenda.IgnoreQueryFilters().Include(e => e.Cliente).SingleAsync();
        Assert.Equal("Fernanda Dias", espera.Cliente.Nome);
        Assert.Equal(1, espera.EmpresaId);
        Assert.Equal(DateTime.SpecifyKind(Amanha.Date, DateTimeKind.Utc), espera.Dia);
        Assert.Equal("12:00", espera.HoraDe);
        Assert.Equal("18:00", espera.HoraAte);
        Assert.Equal(60, espera.DuracaoMinutos);
        Assert.True(await c.Db.Notificacoes.IgnoreQueryFilters().AnyAsync(n => n.Titulo == ListaDeEspera.TituloEntrouNaLista && n.ClienteNome == "Fernanda Dias"));

        // Tocou de novo: não duplica, nem a cliente nem o lugar na lista.
        var deNovo = await Agendar(c.Db).EntrarNaEspera(1, new EntrarNaEsperaPublicaRequest(c.Escova, Amanha, "tarde", "Fernanda Dias", "16988881234"));
        Assert.True(Json(deNovo).GetProperty("jaEstava").GetBoolean());
        Assert.Equal(1, await c.Db.EsperasAgenda.IgnoreQueryFilters().CountAsync());
        Assert.Equal(1, await c.Db.Clientes.IgnoreQueryFilters().CountAsync(x => x.Nome == "Fernanda Dias"));

        // Ana cancela às 14:00 (tarde): a vaga vai para a Fernanda.
        await AnaCancelaPeloLembrete(c);
        Assert.Equal(espera.Id, (await Ofertas(c.Db)).Single().EsperaId);
    }

    [Fact]
    public async Task Lista_pelo_link_recusa_o_que_nao_pode()
    {
        var c = await Montar();
        var escova = await c.Db.Servicos.IgnoreQueryFilters().SingleAsync(s => s.Id == c.Escova);
        // Serviço que não aparece no link não entra na lista pelo link.
        Assert.IsType<NotFoundObjectResult>(await Agendar(c.Db).EntrarNaEspera(1, new EntrarNaEsperaPublicaRequest(c.Escova, Amanha, null, "Fernanda", "16988881234")));
        escova.PermiteAutoagendamento = true;
        await c.Db.SaveChangesAsync();

        Assert.IsType<BadRequestObjectResult>(await Agendar(c.Db).EntrarNaEspera(1, new EntrarNaEsperaPublicaRequest(c.Escova, Amanha, null, "Fernanda", "123")));
        Assert.IsType<BadRequestObjectResult>(await Agendar(c.Db).EntrarNaEspera(1, new EntrarNaEsperaPublicaRequest(c.Escova, Amanha, "madrugada", "Fernanda", "16988881234")));
        Assert.IsType<BadRequestObjectResult>(await Agendar(c.Db).EntrarNaEspera(1, new EntrarNaEsperaPublicaRequest(c.Escova, Amanha.AddDays(-3), null, "Fernanda", "16988881234")));
        Assert.IsType<BadRequestObjectResult>(await Agendar(c.Db).EntrarNaEspera(1, new EntrarNaEsperaPublicaRequest(c.Escova, Amanha.AddDays(90), null, "Fernanda", "16988881234")));
        // Loja sem agenda e serviço de outra loja.
        Assert.IsType<NotFoundObjectResult>(await Agendar(c.Db).EntrarNaEspera(3, new EntrarNaEsperaPublicaRequest(c.Escova, Amanha, null, "Fernanda", "16988881234")));
        Assert.IsType<NotFoundObjectResult>(await Agendar(c.Db).EntrarNaEspera(2, new EntrarNaEsperaPublicaRequest(c.Escova, Amanha, null, "Fernanda", "16988881234")));
        Assert.Empty(await c.Db.EsperasAgenda.IgnoreQueryFilters().ToListAsync());
    }
}
