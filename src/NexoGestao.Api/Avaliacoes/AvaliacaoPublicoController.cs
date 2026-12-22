using System.Security.Cryptography;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Agenda;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Midias;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Avaliacoes;

public record EnviarAvaliacaoRequest(int ServicoId, string NomeCliente, string Celular, string? Comentario, List<string>? Fotos);
public record AgendarAvaliacaoRequest(DateTime Data, string Hora);

// Lado da CLIENTE (sem login) da avaliação por foto:
//  1. manda de 1 a 3 fotos e recebe um link com token;
//  2. pelo link acompanha a resposta (a página NUNCA devolve as fotos);
//  3. quando a dona deu o valor (Orcada), escolhe um horário livre e confirma.
[ApiController]
[Route("api/publico/avaliacoes")]
[EnableRateLimiting("publico")]
// Página pública (sem login), de propósito: o login obrigatório por padrão não vale aqui.
[Microsoft.AspNetCore.Authorization.AllowAnonymous]
public class AvaliacaoPublicoController : ControllerBase
{
    private readonly AppDbContext Context;

    public AvaliacaoPublicoController(AppDbContext context)
    {
        Context = context;
    }

    public static string GerarToken() => Convert.ToHexString(RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();

    // Mesma regra da página de agendar: empresa sem configuração de módulos (antiga) tem a agenda liberada; com
    // configuração, a Agenda precisa estar ligada. Um salão que desligou a Agenda não recebe pedidos.
    private async Task<bool> AgendaLigadaAsync(int empresaId)
    {
        if (!await Context.Empresas.AnyAsync(e => e.Id == empresaId))
            return false;
        var temConfiguracao = await Context.ModulosEmpresa.AnyAsync(m => m.EmpresaId == empresaId);
        return !temConfiguracao || await Context.ModulosEmpresa.AnyAsync(m => m.EmpresaId == empresaId && m.Modulo == Modulo.Agenda && m.Habilitado);
    }

    // Confere cada foto: base64 válido, até 400 KB, e tipo pelos primeiros bytes (JPG, PNG ou WebP). Devolve o erro em texto.
    public static (List<(byte[] Dados, string Tipo)> Fotos, string? Erro) ValidarFotos(IReadOnlyList<string>? brutas)
    {
        var fotos = new List<(byte[], string)>();
        if (brutas is null || brutas.Count == 0)
            return (fotos, "Envie pelo menos 1 foto.");
        if (brutas.Count > AvaliacaoServico.MaxFotos)
            return (fotos, $"Envie no máximo {AvaliacaoServico.MaxFotos} fotos.");

        foreach (var bruta in brutas)
        {
            byte[] dados;
            try { dados = Convert.FromBase64String(bruta ?? ""); }
            catch (FormatException) { return (fotos, "Uma das fotos veio com defeito. Tente de novo."); }

            if (dados.Length == 0)
                return (fotos, "Uma das fotos veio vazia. Tente de novo.");
            if (dados.Length > FotoAvaliacao.MaxBytes)
                return (fotos, "Uma das fotos ficou grande demais. Escolha outra.");
            var tipo = MidiasController.TipoPelosBytes(dados);
            if (tipo is null)
                return (fotos, "Use fotos JPG, PNG ou WebP.");
            fotos.Add((dados, tipo));
        }
        return (fotos, null);
    }

    [HttpPost("/api/publico/empresas/{empresaId:int}/avaliacoes")]
    [RequestSizeLimit(2_000_000)]
    public async Task<IActionResult> Enviar(int empresaId, EnviarAvaliacaoRequest request)
    {
        if (!await AgendaLigadaAsync(empresaId))
            return NotFound(new { mensagem = "Empresa não encontrada ou agendamento indisponível." });
        if (await TesteGratis.EmpresaParadaAsync(Context, empresaId))
            return Conflict(new { mensagem = TesteGratis.MensagemLinkParado });
        Context.EmpresaAtualId = empresaId; // daqui pra baixo, só os dados desta empresa

        if (string.IsNullOrWhiteSpace(request.NomeCliente))
            return BadRequest(new { mensagem = "Informe seu nome." });
        if (request.NomeCliente.Trim().Length > ConcorrenciaUtil.MaxNomeCliente)
            return BadRequest(new { mensagem = $"O nome pode ter até {ConcorrenciaUtil.MaxNomeCliente} letras." });
        if (Campos.NomeDePessoa(request.NomeCliente, "o seu nome") is { } erroNome)
            return BadRequest(new { mensagem = erroNome });
        var telefone = TelefoneUtil.Normalizar(request.Celular);
        if (telefone is null)
            return BadRequest(new { mensagem = "Informe um celular válido." });

        var servico = await Context.Servicos.FirstOrDefaultAsync(s => s.Id == request.ServicoId && s.Ativo && s.ExigeAvaliacao);
        if (servico is null)
            return NotFound(new { mensagem = "Serviço não encontrado." });

        var comentario = (request.Comentario ?? "").Trim();
        if (comentario.Length > AvaliacaoServico.MaxComentario)
            return BadRequest(new { mensagem = $"O comentário pode ter até {AvaliacaoServico.MaxComentario} letras." });

        var (fotos, erro) = ValidarFotos(request.Fotos);
        if (erro is not null)
            return BadRequest(new { mensagem = erro });

        // Internet que reenviou as fotos (ou a cliente agendando por outro link ao mesmo tempo): uma de cada vez por
        // celular, senão as duas passavam juntas pela conferência de "repetido" e viravam pedidos e cadastros dobrados.
        await using var transacao = Context.Database.IsRelational() ? await Context.Database.BeginTransactionAsync() : null;
        if (transacao is not null)
            await ConcorrenciaUtil.TravarChaveAsync(Context, ConcorrenciaUtil.ChaveCliente(empresaId, telefone));

        // Acha a cliente pelo celular (mesmos dígitos) para não duplicar o cadastro.
        var cliente = await BuscaCliente.PorCelularAsync(Context, telefone);
        if (cliente is null)
        {
            cliente = new Cliente { EmpresaId = empresaId, Nome = request.NomeCliente.Trim(), Telefone = request.Celular.Trim() };
            Context.Clientes.Add(cliente);
            await Context.SaveChangesAsync();
        }

        // Clique duplicado / internet que reenviou: devolve o pedido que acabou de ser criado em vez de outro igual.
        var agora = DateTime.UtcNow;
        var repetido = await Context.AvaliacoesServico.FirstOrDefaultAsync(a =>
            a.ClienteId == cliente.Id && a.ServicoId == servico.Id && a.Status == StatusAvaliacao.AguardandoAvaliacao && a.DataCriacao > agora.AddMinutes(-2));
        if (repetido is not null)
        {
            if (transacao is not null) await transacao.CommitAsync();
            return Ok(new { repetido.Token });
        }

        var avaliacao = new AvaliacaoServico
        {
            EmpresaId = empresaId,
            Token = GerarToken(),
            ClienteId = cliente.Id,
            ServicoId = servico.Id,
            ServicoNome = servico.Nome,
            Comentario = comentario.Length == 0 ? null : comentario,
            Status = StatusAvaliacao.AguardandoAvaliacao,
            DataCriacao = agora,
        };
        foreach (var (dados, tipo) in fotos)
            avaliacao.Fotos.Add(new FotoAvaliacao { EmpresaId = empresaId, ContentType = tipo, Dados = dados, DataCriacao = agora });
        Context.AvaliacoesServico.Add(avaliacao);

        // O sininho da dona.
        Context.Notificacoes.Add(new Notificacao
        {
            EmpresaId = empresaId,
            Titulo = TituloNotificacaoNova,
            ClienteNome = cliente.Nome,
            ServicoNome = servico.Nome,
            DataHoraAgendamento = agora,
        });
        await Context.SaveChangesAsync();
        if (transacao is not null) await transacao.CommitAsync();

        return Ok(new { avaliacao.Token });
    }

    public const string TituloNotificacaoNova = "Nova avaliação por foto";

    private async Task<AvaliacaoServico?> BuscarAsync(string token)
    {
        if (string.IsNullOrWhiteSpace(token) || token.Length > 64)
            return null;
        var a = await Context.AvaliacoesServico.IgnoreQueryFilters().FirstOrDefaultAsync(x => x.Token == token);
        if (a is null)
            return null;
        Context.EmpresaAtualId = a.EmpresaId;
        return a;
    }

    // Orçamento que passou da validade vira Expirada na hora em que alguém olha (a limpeza diária também faz isso).
    private async Task ExpirarSePassouAsync(AvaliacaoServico a)
    {
        if (a.Status == StatusAvaliacao.Orcada && a.ValidaAte is { } ate && ate < DateTime.UtcNow)
        {
            a.Status = StatusAvaliacao.Expirada;
            await Context.SaveChangesAsync();
        }
    }

    // O que dá para marcar pelo link: o serviço com o valor da dona (Orcada) ou a visita de avaliação (Recusada =
    // "Preciso ver pessoalmente"), curta e sem valor. Qualquer outra etiqueta não marca nada.
    private static (int Duracao, decimal Valor, string Nome, bool Visita)? OQueMarcar(AvaliacaoServico a) => a.Status switch
    {
        StatusAvaliacao.Orcada when a.ValorProposto is { } v && a.DuracaoMinutos is > 0 => (a.DuracaoMinutos.Value, v, a.ServicoNome, false),
        StatusAvaliacao.Recusada => (AvaliacaoServico.MinutosVisitaPresencial, 0m, $"Avaliação presencial: {a.ServicoNome}", true),
        _ => null,
    };

    // O que a página do link mostra. Sem fotos, sem celular e sem nada da dona além do nome da loja e do WhatsApp.
    [EnableRateLimiting("publico-leitura")]
    [HttpGet("{token}")]
    public async Task<IActionResult> Obter(string token)
    {
        var a = await BuscarAsync(token);
        if (a is null)
            return NotFound(new { mensagem = "Link inválido." });
        await ExpirarSePassouAsync(a);

        var empresa = await Context.Empresas.AsNoTracking().Where(e => e.Id == a.EmpresaId).Select(e => new { e.Nome, e.WhatsApp }).FirstAsync();
        var mostraValor = a.Status is StatusAvaliacao.Orcada or StatusAvaliacao.Agendada;
        DateTime? dataHora = a.AgendamentoId is null ? null
            : await Context.Agendamentos.Where(x => x.Id == a.AgendamentoId).Select(x => (DateTime?)x.DataHora).FirstOrDefaultAsync();

        return Ok(new
        {
            status = a.Status,
            empresaNome = empresa.Nome,
            empresaWhatsApp = empresa.WhatsApp,
            servicoNome = a.ServicoNome,
            valor = mostraValor ? a.ValorProposto : null,
            duracaoMinutos = mostraValor ? a.DuracaoMinutos : null,
            resposta = a.Status == StatusAvaliacao.AguardandoAvaliacao ? null : a.RespostaDona,
            validaAte = a.Status == StatusAvaliacao.Orcada ? a.ValidaAte : null,
            agendadoPara = dataHora,
        });
    }

    [EnableRateLimiting("publico-leitura")]
    [HttpGet("{token}/horarios")]
    public async Task<IActionResult> Horarios(string token, [FromQuery] DateTime data)
    {
        var a = await BuscarAsync(token);
        if (a is null)
            return NotFound(new { mensagem = "Link inválido." });
        await ExpirarSePassouAsync(a);
        if (OQueMarcar(a) is not { } marcar)
            return Ok(Array.Empty<string>());
        if (!await AgendaLigadaAsync(a.EmpresaId))
            return Ok(Array.Empty<string>());

        var dia = DateTime.SpecifyKind(data.Date, DateTimeKind.Utc);
        var janela = await AgendamentoPublicoController.JanelaDoDiaAsync(Context, dia);
        if (janela is null)
            return Ok(Array.Empty<string>());

        var proximo = dia.AddDays(1);
        var ocupados = await Context.Agendamentos
            .Where(x => x.Status != StatusAgendamento.Cancelado && x.DataHora >= dia && x.DataHora < proximo)
            .Select(x => new { x.DataHora, x.DuracaoMinutos })
            .ToListAsync();

        return Ok(AgendamentoPublicoController.HorariosLivres(
            AgendamentoPublicoController.CombinarDataHora(dia, janela.Value.Inicio),
            AgendamentoPublicoController.CombinarDataHora(dia, janela.Value.Fim),
            marcar.Duracao, DateTime.UtcNow, ocupados.Select(o => (o.DataHora, o.DuracaoMinutos))));
    }

    [HttpPost("{token}/agendar")]
    public async Task<IActionResult> Agendar(string token, AgendarAvaliacaoRequest request)
    {
        var a = await BuscarAsync(token);
        if (a is null)
            return NotFound(new { mensagem = "Link inválido." });

        // Clique repetido depois de já ter marcado: devolve o que já existe.
        if (a.Status == StatusAvaliacao.Agendada && a.AgendamentoId is { } jaMarcado)
        {
            var existente = await Context.Agendamentos.Where(x => x.Id == jaMarcado).Select(x => new { x.Id, x.DataHora, x.ServicoNome, x.Valor }).FirstOrDefaultAsync();
            if (existente is not null)
                return Ok(existente);
        }

        await ExpirarSePassouAsync(a);
        // Regra de ouro: só se marca com o valor que a dona deu (e ainda vale) ou a visita de avaliação que ela pediu.
        if (OQueMarcar(a) is not { } marcar)
            return Conflict(new { mensagem = a.Status == StatusAvaliacao.Expirada ? "Esse orçamento venceu. Peça uma nova avaliação." : "Esse pedido ainda não pode ser agendado." });
        if (!await AgendaLigadaAsync(a.EmpresaId))
            return NotFound(new { mensagem = "Agendamento indisponível." });

        if (!HorarioTrabalho.HoraValida(request.Hora))
            return BadRequest(new { mensagem = "Horário inválido." });
        var inicio = AgendamentoPublicoController.CombinarDataHora(request.Data, request.Hora);
        if (inicio < DateTime.UtcNow)
            return BadRequest(new { mensagem = "Esse horário já passou." });

        var duracao = marcar.Duracao;
        var janela = await AgendamentoPublicoController.JanelaDoDiaAsync(Context, inicio.Date);
        if (janela is null)
            return BadRequest(new { mensagem = "Não atendemos nesse dia. Escolha outro dia." });
        var grade = AgendamentoPublicoController.GradeDoDia(
            AgendamentoPublicoController.CombinarDataHora(inicio.Date, janela.Value.Inicio),
            AgendamentoPublicoController.CombinarDataHora(inicio.Date, janela.Value.Fim), duracao);
        if (!grade.Contains(inicio))
            return BadRequest(new { mensagem = "Esse horário está fora do nosso horário de atendimento. Escolha outro." });

        // Mesma trava da página de agendar: duas pessoas no mesmo dia da mesma loja entram uma de cada vez.
        // (O banco de teste em memória não tem transação nem trava; lá o passo é pulado.)
        await using var transacao = Context.Database.IsRelational() ? await Context.Database.BeginTransactionAsync() : null;
        if (transacao is not null)
            await ConcorrenciaUtil.TravarChaveAsync(Context, ConcorrenciaUtil.ChaveAgenda(a.EmpresaId, inicio));

        var fim = inicio.AddMinutes(duracao);
        var doDia = await Context.Agendamentos
            .Where(x => x.Status != StatusAgendamento.Cancelado && x.DataHora >= inicio.Date && x.DataHora < inicio.Date.AddDays(1))
            .Select(x => new { x.DataHora, x.DuracaoMinutos })
            .ToListAsync();
        if (doDia.Any(x => x.DataHora < fim && inicio < x.DataHora.AddMinutes(x.DuracaoMinutos)))
            return Conflict(new { mensagem = "Esse horário acabou de ficar indisponível. Escolha outro horário." });

        var nomeCliente = await Context.Clientes.Where(c => c.Id == a.ClienteId).Select(c => c.Nome).FirstOrDefaultAsync() ?? "";
        var agendamento = new Agendamento
        {
            EmpresaId = a.EmpresaId,
            ClienteId = a.ClienteId,
            ServicoId = a.ServicoId,
            ServicoNome = marcar.Nome,
            DataHora = inicio,
            DuracaoMinutos = duracao,
            Valor = marcar.Valor, // vem da resposta da dona (ou 0 na visita), nunca da página
            Status = StatusAgendamento.Agendado,
            Origem = OrigemAgendamento.Avaliacao,
            Observacao = marcar.Visita ? "Visita para avaliar o cabelo, marcada pela cliente" : "Marcado pela avaliação por foto",
        };
        Context.Agendamentos.Add(agendamento);
        await Context.SaveChangesAsync();

        a.Status = StatusAvaliacao.Agendada;
        a.AgendamentoId = agendamento.Id;
        Context.Notificacoes.Add(new Notificacao
        {
            EmpresaId = a.EmpresaId,
            Titulo = marcar.Visita ? "Visita de avaliação marcada" : "Avaliação virou agendamento",
            ClienteNome = nomeCliente,
            ServicoNome = marcar.Nome,
            DataHoraAgendamento = inicio,
            AgendamentoId = agendamento.Id,
        });
        await Context.SaveChangesAsync();
        if (transacao is not null)
            await transacao.CommitAsync();

        return Ok(new { agendamento.Id, agendamento.DataHora, agendamento.ServicoNome, agendamento.Valor });
    }
}
