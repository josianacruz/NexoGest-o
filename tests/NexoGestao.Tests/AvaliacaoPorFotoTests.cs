using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Agenda;
using NexoGestao.Api.Avaliacoes;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using Xunit;

namespace NexoGestao.Tests;

// Avaliação do cabelo por foto: a cliente manda fotos, a dona responde o valor e só então a cliente marca o horário.
public class AvaliacaoPorFotoTests
{
    // Menores "fotos" válidas: só os primeiros bytes de cada formato (é por eles que o servidor reconhece o tipo).
    private static readonly string Jpeg = Convert.ToBase64String(new byte[] { 0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3, 4 });
    private static readonly string Png = Convert.ToBase64String(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 9 });
    private static readonly string Texto = Convert.ToBase64String("isso não é foto"u8.ToArray());

    private static AppDbContext Banco() => new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static DateTime ProximaSegunda()
    {
        var d = DateTime.UtcNow.Date.AddDays(3);
        while (d.DayOfWeek != DayOfWeek.Monday) d = d.AddDays(1);
        return d;
    }

    private static async Task<(AppDbContext db, int quimica, int corte)> Cenario(bool comAgenda = true)
    {
        var db = Banco();
        db.Empresas.Add(new Empresa { Id = 1, Nome = "Studio Bela", WhatsApp = "5511999990000" });
        db.Empresas.Add(new Empresa { Id = 2, Nome = "Outro salão" });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona", EmpresaId = 1, Papel = PapelUsuario.Dono });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dona2", EmpresaId = 2, Papel = PapelUsuario.Dono });
        foreach (var m in PerfisDeAcessoDoSalao(comAgenda))
            db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = 1, Modulo = m, Habilitado = true });
        db.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = 2, Modulo = Modulo.Agenda, Habilitado = true });
        var quimica = new Servico { EmpresaId = 1, Nome = "Mechas", DuracaoMinutos = 60, Preco = 200, Ativo = true, PermiteAutoagendamento = true, ExigeAvaliacao = true };
        var corte = new Servico { EmpresaId = 1, Nome = "Corte", DuracaoMinutos = 60, Preco = 80, Ativo = true, PermiteAutoagendamento = true };
        db.Servicos.AddRange(quimica, corte);
        db.ConfiguracoesDiaSemana.Add(new ConfiguracaoDiaSemana { EmpresaId = 1, DiaSemana = (int)DayOfWeek.Monday, Ativo = true, HoraInicio = "09:00", HoraFim = "18:00" });
        await db.SaveChangesAsync();
        return (db, quimica.Id, corte.Id);
    }

    private static IEnumerable<Modulo> PerfisDeAcessoDoSalao(bool comAgenda) =>
        NexoGestao.Api.Shared.PerfisDeAcesso.Modulos["Salao"].Where(m => comAgenda || m != Modulo.Agenda);

    private static AvaliacaoPublicoController Publico(AppDbContext db) => new(db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };

    private static AvaliacoesController Dona(AppDbContext db, string usuario = "dona") => new(db)
    {
        ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, usuario) }, "teste")) },
        },
    };

    private static string Json(object? o) => JsonSerializer.Serialize(o);

    private static async Task<string> Enviar(AppDbContext db, int servicoId, params string[] fotos)
    {
        var r = Assert.IsType<OkObjectResult>(await Publico(db).Enviar(1, new EnviarAvaliacaoRequest(servicoId, "Maria Souza", "(11) 91234-5678", "fiz progressiva", fotos.ToList())));
        return JsonDocument.Parse(Json(r.Value)).RootElement.GetProperty("Token").GetString()!;
    }

    [Fact]
    public async Task Cliente_manda_fotos_recebe_link_e_a_dona_ganha_aviso()
    {
        var (db, quimica, _) = await Cenario();
        var token = await Enviar(db, quimica, Jpeg, Png);

        Assert.Equal(48, token.Length);
        var a = await db.AvaliacoesServico.IgnoreQueryFilters().Include(x => x.Fotos).SingleAsync();
        Assert.Equal(StatusAvaliacao.AguardandoAvaliacao, a.Status);
        Assert.Equal(2, a.Fotos.Count);
        Assert.All(a.Fotos, f => Assert.Equal(1, f.EmpresaId));
        Assert.Contains(a.Fotos, f => f.ContentType == "image/png");
        Assert.Equal("Mechas", a.ServicoNome);
        var aviso = await db.Notificacoes.IgnoreQueryFilters().SingleAsync();
        Assert.Equal(AvaliacaoPublicoController.TituloNotificacaoNova, aviso.Titulo);
        Assert.Equal("Maria Souza", aviso.ClienteNome);
    }

    [Fact]
    public async Task Fotos_invalidas_sao_recusadas()
    {
        var (db, quimica, corte) = await Cenario();
        var p = Publico(db);
        Task<IActionResult> Pedir(int servico, params string[] fotos) => p.Enviar(1, new EnviarAvaliacaoRequest(servico, "Maria", "11912345678", null, fotos.ToList()));

        Assert.IsType<BadRequestObjectResult>(await Pedir(quimica));                           // nenhuma foto
        Assert.IsType<BadRequestObjectResult>(await Pedir(quimica, Jpeg, Jpeg, Jpeg, Jpeg));   // mais de 3
        Assert.IsType<BadRequestObjectResult>(await Pedir(quimica, Texto));                    // não é imagem
        Assert.IsType<BadRequestObjectResult>(await Pedir(quimica, "@@@"));                    // base64 quebrado
        var grande = new byte[FotoAvaliacao.MaxBytes + 1]; grande[0] = 0xFF; grande[1] = 0xD8; grande[2] = 0xFF;
        Assert.IsType<BadRequestObjectResult>(await Pedir(quimica, Convert.ToBase64String(grande))); // acima de 400 KB
        Assert.IsType<NotFoundObjectResult>(await Pedir(corte, Jpeg));                         // serviço sem avaliação
        Assert.Empty(await db.AvaliacoesServico.IgnoreQueryFilters().ToListAsync());
    }

    [Fact]
    public async Task Salao_com_agenda_desligada_nao_recebe_pedidos()
    {
        var (db, quimica, _) = await Cenario(comAgenda: false);
        Assert.IsType<NotFoundObjectResult>(await Publico(db).Enviar(1, new EnviarAvaliacaoRequest(quimica, "Maria", "11912345678", null, new() { Jpeg })));
    }

    [Fact]
    public async Task Servico_com_avaliacao_nao_pode_ser_marcado_direto_pela_pagina_de_agendar()
    {
        var (db, quimica, corte) = await Cenario();
        var agenda = new AgendamentoPublicoController(db);
        var segunda = ProximaSegunda();

        Assert.IsType<BadRequestObjectResult>(await agenda.Criar(1, new CriarAgendamentoPublicoRequest(quimica, segunda, "10:00", "Maria", "11912345678")));
        Assert.IsType<NotFoundObjectResult>(await agenda.ListarHorarios(1, quimica, segunda));
        Assert.IsType<OkObjectResult>(await agenda.ListarHorarios(1, corte, segunda)); // o serviço comum continua igual
        Assert.Empty(await db.Agendamentos.IgnoreQueryFilters().ToListAsync());
    }

    [Fact]
    public async Task Link_da_cliente_nunca_devolve_as_fotos_nem_o_valor_antes_da_resposta()
    {
        var (db, quimica, _) = await Cenario();
        var token = await Enviar(db, quimica, Jpeg);

        var json = Json(Assert.IsType<OkObjectResult>(await Publico(db).Obter(token)).Value);
        Assert.Contains("\"status\":0", json); // AguardandoAvaliacao
        Assert.Contains("\"valor\":null", json);
        Assert.DoesNotContain("Dados", json);
        Assert.DoesNotContain("Foto", json);
        Assert.DoesNotContain("12345678", json); // nem o celular da cliente
        Assert.IsType<NotFoundObjectResult>(await Publico(db).Obter("token-que-nao-existe"));
    }

    [Fact]
    public async Task Antes_do_valor_nao_da_para_agendar()
    {
        var (db, quimica, _) = await Cenario();
        var token = await Enviar(db, quimica, Jpeg);
        Assert.IsType<ConflictObjectResult>(await Publico(db).Agendar(token, new AgendarAvaliacaoRequest(ProximaSegunda(), "10:00")));
        Assert.Equal("[]", Json(Assert.IsType<OkObjectResult>(await Publico(db).Horarios(token, ProximaSegunda())).Value));
    }

    [Fact]
    public async Task Dona_responde_e_a_cliente_marca_com_o_valor_e_a_duracao_que_a_dona_deu()
    {
        var (db, quimica, _) = await Cenario();
        var token = await Enviar(db, quimica, Jpeg);
        var id = (await db.AvaliacoesServico.IgnoreQueryFilters().SingleAsync()).Id;

        Assert.IsType<OkObjectResult>(await Dona(db).Responder(1, id, new ResponderAvaliacaoRequest(280, 180, "Dá pra fazer sem descolorir", 7)));
        var pagina = Json(Assert.IsType<OkObjectResult>(await Publico(db).Obter(token)).Value);
        Assert.Contains("\"valor\":280", pagina);
        Assert.Contains("\"duracaoMinutos\":180", pagina);

        // 3 h de serviço numa janela 09–18: 09, 12, 15
        var segunda = ProximaSegunda();
        Assert.Equal("[\"09:00\",\"12:00\",\"15:00\"]", Json(Assert.IsType<OkObjectResult>(await Publico(db).Horarios(token, segunda)).Value));

        Assert.IsType<BadRequestObjectResult>(await Publico(db).Agendar(token, new AgendarAvaliacaoRequest(segunda, "10:00"))); // fora da grade de 3 h
        Assert.IsType<OkObjectResult>(await Publico(db).Agendar(token, new AgendarAvaliacaoRequest(segunda, "12:00")));

        var ag = await db.Agendamentos.IgnoreQueryFilters().SingleAsync();
        Assert.Equal(280m, ag.Valor);           // valor da dona, não o preço do cadastro (200)
        Assert.Equal(180, ag.DuracaoMinutos);
        Assert.Equal(OrigemAgendamento.Avaliacao, ag.Origem);
        Assert.Equal(segunda.AddHours(12), ag.DataHora);
        var a = await db.AvaliacoesServico.IgnoreQueryFilters().SingleAsync();
        Assert.Equal(StatusAvaliacao.Agendada, a.Status);
        Assert.Equal(ag.Id, a.AgendamentoId);

        // clique repetido: não cria outro agendamento
        Assert.IsType<OkObjectResult>(await Publico(db).Agendar(token, new AgendarAvaliacaoRequest(segunda, "15:00")));
        Assert.Single(await db.Agendamentos.IgnoreQueryFilters().ToListAsync());
        // depois de agendada, a dona não muda o valor por aqui
        Assert.IsType<ConflictObjectResult>(await Dona(db).Responder(1, id, new ResponderAvaliacaoRequest(100, 60, null, 7)));
    }

    [Fact]
    public async Task Horario_ocupado_nao_pode_ser_marcado_pela_avaliacao()
    {
        var (db, quimica, _) = await Cenario();
        var token = await Enviar(db, quimica, Jpeg);
        var segunda = ProximaSegunda();
        var cliente = await db.Clientes.IgnoreQueryFilters().FirstAsync();
        db.Agendamentos.Add(new Agendamento { EmpresaId = 1, ClienteId = cliente.Id, ServicoNome = "Corte", DataHora = segunda.AddHours(13), DuracaoMinutos = 60, Status = StatusAgendamento.Agendado });
        await db.SaveChangesAsync();
        var id = (await db.AvaliacoesServico.IgnoreQueryFilters().SingleAsync()).Id;
        await Dona(db).Responder(1, id, new ResponderAvaliacaoRequest(280, 180, null, 7));

        Assert.Equal("[\"09:00\",\"15:00\"]", Json(Assert.IsType<OkObjectResult>(await Publico(db).Horarios(token, segunda)).Value)); // 12–15 bate no das 13
        Assert.IsType<ConflictObjectResult>(await Publico(db).Agendar(token, new AgendarAvaliacaoRequest(segunda, "12:00")));
    }

    [Fact]
    public async Task Dona_pode_recusar_e_a_cliente_ve_a_mensagem()
    {
        var (db, quimica, _) = await Cenario();
        var token = await Enviar(db, quimica, Jpeg);
        var id = (await db.AvaliacoesServico.IgnoreQueryFilters().SingleAsync()).Id;

        Assert.IsType<OkObjectResult>(await Dona(db).Recusar(1, id, new RecusarAvaliacaoRequest("")));
        var pagina = Json(Assert.IsType<OkObjectResult>(await Publico(db).Obter(token)).Value);
        Assert.Contains("pessoalmente", pagina);
    }

    [Fact]
    public async Task Ver_pessoalmente_a_cliente_marca_sozinha_uma_visita_curta_e_sem_valor()
    {
        var (db, quimica, _) = await Cenario();
        var token = await Enviar(db, quimica, Jpeg);
        var id = (await db.AvaliacoesServico.IgnoreQueryFilters().SingleAsync()).Id;
        var segunda = ProximaSegunda();

        // Antes da resposta da dona não marca nada.
        Assert.IsType<ConflictObjectResult>(await Publico(db).Agendar(token, new AgendarAvaliacaoRequest(segunda, "09:00")));

        await Dona(db).Recusar(1, id, new RecusarAvaliacaoRequest(""));
        var horarios = Json(Assert.IsType<OkObjectResult>(await Publico(db).Horarios(token, segunda)).Value);
        Assert.Contains("09:30", horarios); // grade de 30 minutos

        Assert.IsType<OkObjectResult>(await Publico(db).Agendar(token, new AgendarAvaliacaoRequest(segunda, "09:30")));
        var ag = await db.Agendamentos.IgnoreQueryFilters().SingleAsync();
        Assert.Equal(AvaliacaoServico.MinutosVisitaPresencial, ag.DuracaoMinutos);
        Assert.Equal(0m, ag.Valor);
        Assert.StartsWith("Avaliação presencial", ag.ServicoNome);
        Assert.Equal(OrigemAgendamento.Avaliacao, ag.Origem);
        Assert.Equal(StatusAvaliacao.Agendada, (await db.AvaliacoesServico.IgnoreQueryFilters().SingleAsync()).Status);
        Assert.True(await db.Notificacoes.IgnoreQueryFilters().AnyAsync(n => n.Titulo == "Visita de avaliação marcada"));

        var pagina = Json(Assert.IsType<OkObjectResult>(await Publico(db).Obter(token)).Value);
        Assert.Contains("\"valor\":null", pagina); // visita não mostra preço
    }

    [Fact]
    public async Task So_a_dona_daquele_salao_ve_os_pedidos_e_as_fotos()
    {
        var (db, quimica, _) = await Cenario();
        await Enviar(db, quimica, Jpeg);
        var a = await db.AvaliacoesServico.IgnoreQueryFilters().Include(x => x.Fotos).SingleAsync();
        var fotoId = a.Fotos.Single().Id;

        Assert.IsType<FileContentResult>(await Dona(db).Foto(1, a.Id, fotoId));
        // dona de outro salão: pela empresa dela não acha, e pela empresa alheia é barrada
        db.ChangeTracker.Clear();
        Assert.IsType<NotFoundResult>(await Dona(db, "dona2").Foto(2, a.Id, fotoId));
        Assert.IsType<ForbidResult>(await Dona(db, "dona2").Foto(1, a.Id, fotoId));
        Assert.IsType<ForbidResult>(await Dona(db, "dona2").Listar(1));
        var listaDaOutra = Json(Assert.IsType<OkObjectResult>(await Dona(db, "dona2").Listar(2)).Value);
        Assert.Equal("[]", listaDaOutra);
        // quem não tem a Agenda ligada não abre a tela
        Assert.IsType<ForbidResult>(await Dona(db, "ninguem").Listar(1));
    }

    [Fact]
    public async Task Limpeza_apaga_fotos_velhas_e_vence_orcamentos()
    {
        var (db, quimica, _) = await Cenario();
        await Enviar(db, quimica, Jpeg, Png);
        var a = await db.AvaliacoesServico.IgnoreQueryFilters().SingleAsync();
        a.Status = StatusAvaliacao.Orcada;
        a.ValorProposto = 200;
        a.DuracaoMinutos = 120;
        a.DataResposta = DateTime.UtcNow.AddDays(-31);
        a.ValidaAte = DateTime.UtcNow.AddDays(-24);
        await db.SaveChangesAsync();

        // 20 dias depois da resposta: o orçamento já venceu, mas as fotos ainda ficam
        var (expiradas, apagadas) = await LimpezaDeAvaliacoes.ExecutarAsync(db, DateTime.UtcNow.AddDays(-11));
        Assert.Equal(1, expiradas);
        Assert.Equal(0, apagadas);
        // hoje (31 dias depois da resposta): as 2 fotos somem, o pedido fica no histórico
        (_, apagadas) = await LimpezaDeAvaliacoes.ExecutarAsync(db, DateTime.UtcNow);
        Assert.Equal(2, apagadas);
        Assert.Empty(await db.FotosAvaliacao.IgnoreQueryFilters().ToListAsync());
        Assert.Equal(StatusAvaliacao.Expirada, (await db.AvaliacoesServico.IgnoreQueryFilters().SingleAsync()).Status);
    }

    [Fact]
    public async Task Pagina_de_agendar_marca_o_servico_que_exige_foto()
    {
        var (db, _, _) = await Cenario();
        var agenda = new AgendamentoPublicoController(db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };
        var json = Json(Assert.IsType<OkObjectResult>(await agenda.Pagina(1)).Value);
        Assert.Contains("\"Nome\":\"Mechas\"", json);
        Assert.Contains("\"ExigeAvaliacao\":true", json);
    }
}
