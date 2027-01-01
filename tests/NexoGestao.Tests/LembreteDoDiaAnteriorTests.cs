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

// Lembrete do dia anterior: a dona manda pelo WhatsApp (um toque) um link secreto, e a cliente confirma, remarca ou
// cancela o próprio horário sem login. Valem as regras da loja e cada loja só vê o que é dela.
public class LembreteDoDiaAnteriorTests
{
    private static AppDbContext Banco() => new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static readonly DateTime Amanha = ContasDoSalao.AgoraBrasilia().Date.AddDays(1);
    private static DateTime Em(DateTime dia, int hora) => DateTime.SpecifyKind(dia.Date.AddHours(hora), DateTimeKind.Utc);
    // Relógio dos testes do link: véspera, 18:00 (16 horas antes do horário das 10:00).
    private static DateTime Vespera18h => Em(Amanha.AddDays(-1), 18);

    private record Cena(AppDbContext Db, int Corte, int OutroDia, int Hoje, int DeOutraLoja, int DaLoja);

    private static async Task<Cena> Montar(bool cobraCancelamento = false)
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
        if (cobraCancelamento)
            db.ConfiguracoesAgenda.Add(new ConfiguracaoAgenda { EmpresaId = 1, HorasMinimasCancelamento = 24, CobrarCancelamentoForaPrazo = true });

        var maria = new Cliente { EmpresaId = 1, Nome = "Maria Souza", Telefone = "(16) 99123-4567" };
        var ana = new Cliente { EmpresaId = 1, Nome = "Ana Lima", Telefone = "16991112222" };
        var outra = new Cliente { EmpresaId = 2, Nome = "Joana", Telefone = "16990000000" };
        var daLoja = new Cliente { EmpresaId = 3, Nome = "Bia", Telefone = "16993334444" };
        db.Clientes.AddRange(maria, ana, outra, daLoja);
        await db.SaveChangesAsync();

        Agendamento Novo(int empresa, Cliente c, DateTime quando, StatusAgendamento s = StatusAgendamento.Agendado) =>
            new() { EmpresaId = empresa, ClienteId = c.Id, ServicoNome = "Corte", DataHora = quando, DuracaoMinutos = 60, Valor = 80, Status = s };

        var corte = Novo(1, maria, Em(Amanha, 10));
        var outroDia = Novo(1, ana, Em(Amanha.AddDays(1), 15));
        var hoje = Novo(1, ana, Em(Amanha.AddDays(-1), 23));
        var deOutraLoja = Novo(2, outra, Em(Amanha, 10));
        var daLojaAg = Novo(3, daLoja, Em(Amanha, 11));
        db.Agendamentos.AddRange(corte, outroDia, hoje, deOutraLoja, daLojaAg,
            Novo(1, ana, Em(Amanha, 14), StatusAgendamento.Cancelado)); // cancelado pela dona: não entra
        await db.SaveChangesAsync();
        return new Cena(db, corte.Id, outroDia.Id, hoje.Id, deOutraLoja.Id, daLojaAg.Id);
    }

    private static ControllerContext Logada(string usuario) => new()
    {
        HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, usuario) }, "teste")) },
    };

    private static LembretesController Dona(AppDbContext db, string usuario = "dona") => new(db) { ControllerContext = Logada(usuario) };

    private static LembretePublicoController Link(AppDbContext db, DateTime? agora = null)
    {
        var c = new LembretePublicoController(db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };
        var fixo = agora ?? Vespera18h;
        c.Agora = () => fixo;
        return c;
    }

    private static JsonElement Json(IActionResult r) => JsonDocument.Parse(JsonSerializer.Serialize(Assert.IsType<OkObjectResult>(r).Value)).RootElement;

    private static async Task<string> TokenDe(AppDbContext db, int agendamentoId)
    {
        await Dona(db).Amanha(1);
        return (await db.Agendamentos.IgnoreQueryFilters().SingleAsync(a => a.Id == agendamentoId)).TokenLembrete!;
    }

    [Fact]
    public async Task Lista_de_amanha_traz_so_os_horarios_de_amanha_da_propria_loja_com_link()
    {
        var c = await Montar();
        var lista = Json(await Dona(c.Db).Amanha(1));

        Assert.Equal(1, lista.GetArrayLength());
        var item = lista[0];
        Assert.Equal(c.Corte, item.GetProperty("Id").GetInt32());
        Assert.Equal("Maria Souza", item.GetProperty("ClienteNome").GetString());
        var token = item.GetProperty("Token").GetString()!;
        Assert.Equal(48, token.Length);

        // Abrir de novo não troca o link que já foi para a cliente.
        var deNovo = Json(await Dona(c.Db).Amanha(1));
        Assert.Equal(token, deNovo[0].GetProperty("Token").GetString());
        // Nenhum outro horário ganhou link.
        Assert.Equal(1, await c.Db.Agendamentos.IgnoreQueryFilters().CountAsync(a => a.TokenLembrete != null));
    }

    [Fact]
    public async Task Loja_sem_agenda_nao_usa_lembretes()
    {
        var c = await Montar();
        Assert.IsType<ForbidResult>(await Dona(c.Db, "dona3").Amanha(3));
        Assert.IsType<ForbidResult>(await Dona(c.Db, "dona3").MarcarEnviado(3, c.DaLoja));
        // E a dona de um salão não entra na lista de outro.
        Assert.IsType<ForbidResult>(await Dona(c.Db, "dona2").Amanha(1));
    }

    [Fact]
    public async Task Marcar_lembrete_enviado_fica_guardado_e_nao_vale_para_horario_de_outra_loja()
    {
        var c = await Montar();
        Assert.IsType<OkObjectResult>(await Dona(c.Db).MarcarEnviado(1, c.Corte));
        Assert.NotNull((await c.Db.Agendamentos.IgnoreQueryFilters().SingleAsync(a => a.Id == c.Corte)).LembreteEnviadoEm);
        Assert.Equal(JsonValueKind.String, Json(await Dona(c.Db).Amanha(1))[0].GetProperty("LembreteEnviadoEm").ValueKind);

        Assert.IsType<NotFoundObjectResult>(await Dona(c.Db).MarcarEnviado(1, c.DeOutraLoja));
        Assert.Null((await c.Db.Agendamentos.IgnoreQueryFilters().SingleAsync(a => a.Id == c.DeOutraLoja)).LembreteEnviadoEm);
    }

    [Fact]
    public async Task Dona_remarca_para_outro_dia_e_o_lembrete_volta_a_ficar_para_avisar()
    {
        var c = await Montar();
        await Dona(c.Db).MarcarEnviado(1, c.Corte);
        var agenda = new AgendamentosController(c.Db) { ControllerContext = Logada("dona") };
        Assert.IsType<OkObjectResult>(await agenda.Reagendar(1, c.Corte, new ReagendarRequest(Amanha.AddDays(3), "09:00")));
        Assert.Null((await c.Db.Agendamentos.IgnoreQueryFilters().SingleAsync(a => a.Id == c.Corte)).LembreteEnviadoEm);
    }

    [Fact]
    public async Task Link_mostra_so_o_primeiro_nome_e_o_horario_sem_celular()
    {
        var c = await Montar();
        var token = await TokenDe(c.Db, c.Corte);
        var r = Json(await Link(c.Db).Obter(token));

        Assert.Equal("Maria", r.GetProperty("primeiroNome").GetString());
        Assert.Equal("Studio Bela", r.GetProperty("empresaNome").GetString());
        Assert.Equal("Corte", r.GetProperty("servicoNome").GetString());
        Assert.True(r.GetProperty("podeConfirmar").GetBoolean());
        Assert.True(r.GetProperty("podeMudar").GetBoolean());
        Assert.False(r.GetProperty("falarComALoja").GetBoolean());
        var texto = r.GetRawText();
        Assert.DoesNotContain("99123", texto);
        Assert.DoesNotContain("Souza", texto);
    }

    [Fact]
    public async Task Link_invalido_ou_de_loja_sem_agenda_nao_abre()
    {
        var c = await Montar();
        Assert.IsType<NotFoundObjectResult>(await Link(c.Db).Obter("nao-existe"));
        Assert.IsType<NotFoundObjectResult>(await Link(c.Db).Obter(new string('a', 200)));

        var token = await TokenDe(c.Db, c.Corte);
        foreach (var m in await c.Db.ModulosEmpresa.Where(m => m.EmpresaId == 1 && m.Modulo == Modulo.Agenda).ToListAsync())
            m.Habilitado = false;
        await c.Db.SaveChangesAsync();
        Assert.IsType<NotFoundObjectResult>(await Link(c.Db).Obter(token));
        Assert.IsType<NotFoundObjectResult>(await Link(c.Db).Confirmar(token));
    }

    [Fact]
    public async Task Cliente_confirma_e_a_dona_ganha_aviso_uma_vez_so()
    {
        var c = await Montar();
        var token = await TokenDe(c.Db, c.Corte);

        Assert.IsType<OkObjectResult>(await Link(c.Db).Confirmar(token));
        Assert.IsType<OkObjectResult>(await Link(c.Db).Confirmar(token)); // toque repetido

        var a = await c.Db.Agendamentos.IgnoreQueryFilters().SingleAsync(x => x.Id == c.Corte);
        Assert.Equal(StatusAgendamento.Confirmado, a.Status);
        Assert.Equal(RespostaLembrete.Confirmou, a.RespostaCliente);
        var aviso = await c.Db.Notificacoes.IgnoreQueryFilters().SingleAsync();
        Assert.Equal(LembretePublicoController.TituloConfirmou, aviso.Titulo);
        Assert.Equal(1, aviso.EmpresaId);
        Assert.Equal("Maria Souza", aviso.ClienteNome);
        Assert.Equal(c.Corte, aviso.AgendamentoId);
    }

    [Fact]
    public async Task Cliente_cancela_e_aparece_para_a_dona_como_cancelou()
    {
        var c = await Montar();
        var token = await TokenDe(c.Db, c.Corte);

        Assert.IsType<OkObjectResult>(await Link(c.Db).Cancelar(token));
        var a = await c.Db.Agendamentos.IgnoreQueryFilters().SingleAsync(x => x.Id == c.Corte);
        Assert.Equal(StatusAgendamento.Cancelado, a.Status);
        Assert.Equal(LembretePublicoController.TituloCancelou, (await c.Db.Notificacoes.IgnoreQueryFilters().SingleAsync()).Titulo);

        var lista = Json(await Dona(c.Db).Amanha(1));
        Assert.Equal("Cancelou", lista[0].GetProperty("RespostaCliente").GetString());
        Assert.Equal(JsonValueKind.Null, lista[0].GetProperty("Token").ValueKind);

        // Depois de cancelado não confirma nem remarca mais.
        Assert.IsType<ConflictObjectResult>(await Link(c.Db).Confirmar(token));
        Assert.IsType<ConflictObjectResult>(await Link(c.Db).Remarcar(token, new RemarcarPeloLembreteRequest(Amanha.AddDays(1), "09:00")));
        Assert.False(Json(await Link(c.Db).Obter(token)).GetProperty("podeMudar").GetBoolean());
    }

    [Fact]
    public async Task Loja_que_cobra_cancelamento_em_cima_da_hora_pede_para_falar_com_ela()
    {
        var c = await Montar(cobraCancelamento: true);
        var token = await TokenDe(c.Db, c.Corte);

        var r = Json(await Link(c.Db).Obter(token)); // 16 horas antes, a loja exige 24
        Assert.True(r.GetProperty("falarComALoja").GetBoolean());
        Assert.False(r.GetProperty("podeMudar").GetBoolean());
        Assert.True(r.GetProperty("podeConfirmar").GetBoolean()); // confirmar sempre pode

        Assert.IsType<ConflictObjectResult>(await Link(c.Db).Cancelar(token));
        Assert.IsType<ConflictObjectResult>(await Link(c.Db).Remarcar(token, new RemarcarPeloLembreteRequest(Amanha.AddDays(1), "09:00")));
        Assert.Empty((IEnumerable<string>)Assert.IsType<OkObjectResult>(await Link(c.Db).Horarios(token, Amanha.AddDays(1))).Value!);
        Assert.Equal(StatusAgendamento.Agendado, (await c.Db.Agendamentos.IgnoreQueryFilters().SingleAsync(x => x.Id == c.Corte)).Status);
        Assert.Empty(await c.Db.Vendas.IgnoreQueryFilters().ToListAsync()); // e nenhuma cobrança nasce pelo link

        // Com 2 dias de antecedência a cliente cancela sozinha.
        Assert.IsType<OkObjectResult>(await Link(c.Db, Em(Amanha.AddDays(-2), 9)).Cancelar(token));
    }

    [Fact]
    public async Task Horario_que_ja_passou_nao_muda_mais()
    {
        var c = await Montar();
        var token = await TokenDe(c.Db, c.Corte);
        var depois = Em(Amanha, 11);

        var r = Json(await Link(c.Db, depois).Obter(token));
        Assert.True(r.GetProperty("passou").GetBoolean());
        Assert.False(r.GetProperty("podeConfirmar").GetBoolean());
        Assert.False(r.GetProperty("podeMudar").GetBoolean());
        Assert.IsType<ConflictObjectResult>(await Link(c.Db, depois).Confirmar(token));
        Assert.IsType<ConflictObjectResult>(await Link(c.Db, depois).Cancelar(token));
    }

    [Fact]
    public async Task Remarcar_oferece_so_horarios_livres_do_expediente_e_avisa_a_dona()
    {
        var c = await Montar();
        var token = await TokenDe(c.Db, c.Corte);
        var depoisDeAmanha = Amanha.AddDays(1);

        var livres = Assert.IsType<List<string>>(Assert.IsType<OkObjectResult>(await Link(c.Db).Horarios(token, depoisDeAmanha)).Value);
        Assert.Equal("08:00", livres.First());
        Assert.Equal("17:00", livres.Last());
        Assert.DoesNotContain("15:00", livres); // ocupado pela Ana
        // No próprio dia, o horário dela não conta como ocupado.
        var deAmanha = Assert.IsType<List<string>>(Assert.IsType<OkObjectResult>(await Link(c.Db).Horarios(token, Amanha)).Value);
        Assert.Contains("10:00", deAmanha);

        Assert.IsType<ConflictObjectResult>(await Link(c.Db).Remarcar(token, new RemarcarPeloLembreteRequest(depoisDeAmanha, "15:00")));
        Assert.IsType<BadRequestObjectResult>(await Link(c.Db).Remarcar(token, new RemarcarPeloLembreteRequest(depoisDeAmanha, "19:00")));
        Assert.IsType<BadRequestObjectResult>(await Link(c.Db).Remarcar(token, new RemarcarPeloLembreteRequest(depoisDeAmanha, "14:30")));
        Assert.IsType<BadRequestObjectResult>(await Link(c.Db).Remarcar(token, new RemarcarPeloLembreteRequest(Amanha.AddDays(-3), "10:00")));
        Assert.IsType<BadRequestObjectResult>(await Link(c.Db).Remarcar(token, new RemarcarPeloLembreteRequest(depoisDeAmanha, "nove")));
        Assert.Empty(await c.Db.Notificacoes.IgnoreQueryFilters().ToListAsync());

        Assert.IsType<OkObjectResult>(await Link(c.Db).Remarcar(token, new RemarcarPeloLembreteRequest(depoisDeAmanha, "14:00")));
        var a = await c.Db.Agendamentos.IgnoreQueryFilters().SingleAsync(x => x.Id == c.Corte);
        Assert.Equal(Em(depoisDeAmanha, 14), a.DataHora);
        Assert.Equal(StatusAgendamento.Confirmado, a.Status);
        Assert.Equal(RespostaLembrete.Remarcou, a.RespostaCliente);
        var aviso = await c.Db.Notificacoes.IgnoreQueryFilters().SingleAsync();
        Assert.Equal(LembretePublicoController.TituloRemarcou, aviso.Titulo);
        Assert.Equal(Em(depoisDeAmanha, 14), aviso.DataHoraAgendamento);
        // O horário da outra loja no mesmo dia continua onde estava.
        Assert.Equal(Em(Amanha, 10), (await c.Db.Agendamentos.IgnoreQueryFilters().SingleAsync(x => x.Id == c.DeOutraLoja)).DataHora);
    }
    [Fact]
    public async Task Duvida_pelo_link_vai_para_o_sininho_da_loja_com_o_celular_da_cliente()
    {
        var c = await Montar();
        var token = await TokenDe(c.Db, c.Corte);

        Assert.IsType<BadRequestObjectResult>(await Link(c.Db).Duvida(token, new DuvidaPeloLembreteRequest("  ")));
        Assert.IsType<BadRequestObjectResult>(await Link(c.Db).Duvida(token, new DuvidaPeloLembreteRequest(new string('a', Notificacao.MaxTexto + 1))));
        Assert.IsType<OkObjectResult>(await Link(c.Db).Duvida(token, new DuvidaPeloLembreteRequest("Posso levar minha filha junto?")));

        var aviso = await c.Db.Notificacoes.IgnoreQueryFilters().SingleAsync(n => n.Titulo == LembretePublicoController.TituloDuvida);
        Assert.Equal(1, aviso.EmpresaId);
        Assert.Equal(c.Corte, aviso.AgendamentoId);
        Assert.Equal("Maria Souza", aviso.ClienteNome);
        Assert.Equal("Posso levar minha filha junto?", aviso.Texto);

        // O sininho da dona traz o celular da cliente para responder no WhatsApp; outra loja não vê.
        var sininho = new NotificacoesController(c.Db) { ControllerContext = Logada("dona") };
        var lista = Json(await sininho.Listar(1));
        var item = lista.EnumerateArray().Single(x => x.GetProperty("Titulo").GetString() == LembretePublicoController.TituloDuvida);
        Assert.Equal("(16) 99123-4567", item.GetProperty("ClienteTelefone").GetString());
        var outra = new NotificacoesController(c.Db) { ControllerContext = Logada("dona2") };
        Assert.DoesNotContain(Json(await outra.Listar(2)).EnumerateArray(), x => x.GetProperty("Titulo").GetString() == LembretePublicoController.TituloDuvida);

        // Limite por dia, para o sininho não virar spam.
        for (var i = 1; i < LembretePublicoController.MaxDuvidasPorDia; i++)
            Assert.IsType<OkObjectResult>(await Link(c.Db).Duvida(token, new DuvidaPeloLembreteRequest($"Dúvida {i}")));
        Assert.IsType<ConflictObjectResult>(await Link(c.Db).Duvida(token, new DuvidaPeloLembreteRequest("Mais uma")));
        Assert.IsType<NotFoundObjectResult>(await Link(c.Db).Duvida(new string('0', 48), new DuvidaPeloLembreteRequest("Oi")));
    }
    [Fact]
    public async Task Confirmar_pela_agenda_leva_o_link_de_qualquer_dia_nao_so_o_de_amanha()
    {
        var c = await Montar();
        var agenda = new AgendamentosController(c.Db) { ControllerContext = Logada("dona") };

        // Horário de depois de amanhã ainda não tinha link: a agenda já entrega um, e ele abre o link da cliente.
        var lista = Json(await agenda.Listar(1, Amanha.AddDays(1), Amanha.AddDays(1)));
        var item = lista.EnumerateArray().Single(x => x.GetProperty("Id").GetInt32() == c.OutroDia);
        var token = item.GetProperty("TokenLembrete").GetString();
        Assert.Equal(48, token!.Length);
        Assert.IsType<OkObjectResult>(await Link(c.Db).Obter(token));

        // Abrir de novo mantém o mesmo link; cancelado não ganha link.
        var denovo = Json(await agenda.Listar(1, Amanha.AddDays(1), Amanha.AddDays(1)));
        Assert.Equal(token, denovo.EnumerateArray().Single(x => x.GetProperty("Id").GetInt32() == c.OutroDia).GetProperty("TokenLembrete").GetString());
        var deAmanha = Json(await agenda.Listar(1, Amanha, Amanha));
        Assert.All(deAmanha.EnumerateArray().Where(x => x.GetProperty("Status").GetString() == "Cancelado"),
            x => Assert.Equal(JsonValueKind.Null, x.GetProperty("TokenLembrete").ValueKind));

        // Horário novo já nasce com o link.
        var criado = Json(await agenda.Criar(1, new CriarAgendamentoRequest(c.Db.Clientes.First(x => x.EmpresaId == 1).Id, null, "Escova", Amanha.AddDays(2), "09:00", 30, 40m)));
        Assert.Equal(48, criado.GetProperty("TokenLembrete").GetString()!.Length);
    }
}
