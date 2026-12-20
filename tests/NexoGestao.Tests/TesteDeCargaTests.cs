using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Agenda;
using NexoGestao.Api.Avaliacoes;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Servicos;
using Xunit;

namespace NexoGestao.Tests;

// Problemas achados no teste de carga (tools/carga): dado errado da dona derrubava telas com erro 500,
// dados absurdos eram aceitos e um horário salvo com defeito quebrava a página de horários da cliente.
// As partes que dependem de várias pessoas ao mesmo tempo (travas do Postgres) são conferidas pelo script de carga.
public class TesteDeCargaTests
{
    private static AppDbContext Banco() =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static ControllerContext Dono() => new()
    {
        HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, "dono") }, "teste")) },
    };

    private static readonly DateTime Segunda = ProximaSegunda();
    private static DateTime ProximaSegunda()
    {
        var d = DateTime.UtcNow.Date.AddDays(7);
        while (d.DayOfWeek != DayOfWeek.Monday) d = d.AddDays(1);
        return DateTime.SpecifyKind(d, DateTimeKind.Utc);
    }

    private static async Task<(AppDbContext Db, int Corte, int Escova, int ClienteId)> Cenario()
    {
        var db = Banco();
        db.Empresas.Add(new Empresa { Id = 1, Nome = "Salão" });
        db.MembrosEmpresa.Add(new MembroEmpresa { UsuarioId = "dono", EmpresaId = 1, Papel = PapelUsuario.Dono });
        var corte = new Servico { EmpresaId = 1, Nome = "Corte", DuracaoMinutos = 30, Preco = 50, Ativo = true, PermiteAutoagendamento = true };
        var escova = new Servico { EmpresaId = 1, Nome = "Escova", DuracaoMinutos = 60, Preco = 120, Ativo = true, PermiteAutoagendamento = true, ExigeAvaliacao = true };
        var cliente = new Cliente { EmpresaId = 1, Nome = "Ana", Telefone = "11912345678" };
        db.Servicos.AddRange(corte, escova);
        db.Clientes.Add(cliente);
        await db.SaveChangesAsync();
        return (db, corte.Id, escova.Id, cliente.Id);
    }

    [Theory]
    [InlineData("abc")]
    [InlineData("9")]
    [InlineData("25:00")]
    public async Task Dona_marcando_com_hora_errada_recebe_aviso_e_nao_erro_500(string hora)
    {
        var (db, corte, _, cliente) = await Cenario();
        var c = new AgendamentosController(db) { ControllerContext = Dono() };

        var r = await c.Criar(1, new CriarAgendamentoRequest(cliente, corte, "Corte", Segunda, hora, 30, 50));

        Assert.IsType<BadRequestObjectResult>(r);
        Assert.Empty(db.Agendamentos.IgnoreQueryFilters());
    }

    [Fact]
    public async Task Horario_divulgado_com_hora_errada_recebe_aviso()
    {
        var (db, _, _, _) = await Cenario();
        var r = await new VagasController(db) { ControllerContext = Dono() }.Criar(1, new CriarVagaRequest(Segunda, "xx"));
        Assert.IsType<BadRequestObjectResult>(r);
    }

    [Theory]
    [InlineData("25:00", "18:00")]
    [InlineData("ab:cd", "18:00")]
    [InlineData("08:00", "99")]
    [InlineData("18:00", "08:00")] // fecha antes de abrir
    [InlineData("09:00", "09:00")]
    public async Task Horario_de_atendimento_com_defeito_nao_e_salvo(string inicio, string fim)
    {
        var (db, _, _, _) = await Cenario();
        var r = await new ConfiguracaoAgendaController(db) { ControllerContext = Dono() }
            .Salvar(1, new ConfiguracaoAgendaRequest(24, 2, false, inicio, fim));
        Assert.IsType<BadRequestObjectResult>(r);
        Assert.Empty(db.ConfiguracoesAgenda.IgnoreQueryFilters());
    }

    [Fact]
    public async Task Horario_de_atendimento_certo_continua_salvando()
    {
        var (db, _, _, _) = await Cenario();
        var r = await new ConfiguracaoAgendaController(db) { ControllerContext = Dono() }
            .Salvar(1, new ConfiguracaoAgendaRequest(24, 2, false, "09:00", "19:00"));
        Assert.IsType<OkObjectResult>(r);
    }

    [Fact]
    public async Task Horario_salvo_com_defeito_antes_da_correcao_nao_derruba_a_pagina_da_cliente()
    {
        var (db, corte, _, _) = await Cenario();
        db.ConfiguracoesAgenda.Add(new ConfiguracaoAgenda { EmpresaId = 1, HoraInicioAtendimento = "ab:cd", HoraFimAtendimento = "99" });
        await db.SaveChangesAsync();

        var r = Assert.IsType<OkObjectResult>(await new AgendamentoPublicoController(db).ListarHorarios(1, corte, Segunda));
        var horarios = Assert.IsAssignableFrom<System.Collections.IEnumerable>(r.Value).Cast<object>().Select(h => h.ToString()).ToList();
        Assert.NotEmpty(horarios); // caiu no padrão 08:00–18:00
    }

    [Fact]
    public async Task Servico_com_preco_negativo_ou_nome_enorme_nao_e_salvo()
    {
        var (db, _, _, _) = await Cenario();
        var c = new ServicosController(db) { ControllerContext = Dono() };
        Assert.IsType<BadRequestObjectResult>(await c.Criar(1, new CriarServicoRequest("Corte", 30, -10)));
        Assert.IsType<BadRequestObjectResult>(await c.Criar(1, new CriarServicoRequest(new string('x', 101), 30, 10)));
        Assert.IsType<OkObjectResult>(await c.Criar(1, new CriarServicoRequest("Corte grátis", 30, 0)));
    }

    [Fact]
    public async Task Cliente_com_nome_de_5000_letras_recebe_aviso_no_link_de_agendar_e_na_foto()
    {
        var (db, corte, escova, _) = await Cenario();
        var nome = new string('x', 5000);

        var agendar = await new AgendamentoPublicoController(db).Criar(1, new CriarAgendamentoPublicoRequest(corte, Segunda, "09:00", nome, "11988887777"));
        var foto = await new AvaliacaoPublicoController(db).Enviar(1, new EnviarAvaliacaoRequest(escova, nome, "11988887777", null, new List<string>()));

        Assert.IsType<BadRequestObjectResult>(agendar);
        Assert.IsType<BadRequestObjectResult>(foto);
        Assert.Single(db.Clientes.IgnoreQueryFilters()); // ninguém novo cadastrado
    }

    // A trava e a transação do agendamento só rodam no Postgres de verdade; aqui confere a busca da cliente.
    [Fact]
    public async Task Cliente_ja_cadastrada_com_outra_formatacao_e_reconhecida_pelo_celular()
    {
        var (db, _, _, _) = await Cenario();
        var bia = new Cliente { EmpresaId = 1, Nome = "Bia", Telefone = "(16) 99123-4567" };
        db.Clientes.AddRange(bia, new Cliente { EmpresaId = 1, Nome = "Outra com o mesmo final", Telefone = "(16) 98888-4567" });
        db.Clientes.Add(new Cliente { EmpresaId = 2, Nome = "Bia de outro salão", Telefone = "16991234567" });
        await db.SaveChangesAsync();
        db.EmpresaAtualId = 1;

        Assert.Equal(bia.Id, await NexoGestao.Api.Shared.BuscaCliente.IdPorCelularAsync(db, "5516991234567"));
    }

    [Fact]
    public async Task Celular_novo_com_o_mesmo_final_de_outra_cliente_nao_e_confundido()
    {
        var (db, _, _, _) = await Cenario(); // Ana: 11912345678
        db.EmpresaAtualId = 1;
        Assert.Null(await NexoGestao.Api.Shared.BuscaCliente.IdPorCelularAsync(db, "5511900005678"));
        Assert.NotNull(await NexoGestao.Api.Shared.BuscaCliente.IdPorCelularAsync(db, "5511912345678"));
    }
}
