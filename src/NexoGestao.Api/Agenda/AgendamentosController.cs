using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Caixas;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Agenda;

public record CriarAgendamentoRequest(
    int ClienteId,
    int? ServicoId,
    string ServicoNome,
    DateTime Data,
    string Hora,
    int DuracaoMinutos,
    decimal Valor,
    string? Observacao = null,
    bool ForcarComConflito = false);

public record AtualizarStatusRequest(
    string Status,
    decimal? ValorRecebido = null,
    string? FormaPagamento = null);

public record ReagendarRequest(DateTime Data, string Hora, bool ForcarComConflito = false);

[ApiController]
[Route("api/empresas/{empresaId:int}/agendamentos")]
[Authorize]
public class AgendamentosController : TenantControllerBase
{
    public AgendamentosController(AppDbContext context) : base(context) { }

    private static DateTime CombinarDataHora(DateTime data, string hora)
    {
        var partes = hora.Split(':');
        var horas = int.Parse(partes[0]);
        var minutos = int.Parse(partes[1]);
        return DateTime.SpecifyKind(data.Date.AddHours(horas).AddMinutes(minutos), DateTimeKind.Utc);
    }

    // Não bloqueia horário ocupado — só avisa. Compara só dentro do mesmo dia
    // (consulta segura pro EF traduzir) e calcula a sobreposição em memória.
    // `ignorarAgendamentoId` serve pro reagendamento não se contar como conflito consigo mesmo.
    private async Task<List<object>> BuscarConflitosAsync(DateTime inicio, int duracaoMinutos, int? ignorarAgendamentoId = null)
    {
        var fim = inicio.AddMinutes(duracaoMinutos);

        var doDia = await Context.Agendamentos
            .Where(a => a.Status != StatusAgendamento.Cancelado && a.DataHora.Date == inicio.Date)
            .Where(a => ignorarAgendamentoId == null || a.Id != ignorarAgendamentoId)
            .Select(a => new
            {
                a.Id,
                a.DataHora,
                a.DuracaoMinutos,
                a.ServicoNome,
                ClienteNome = a.Cliente.Nome,
            })
            .ToListAsync();

        return doDia
            .Where(a => a.DataHora < fim && inicio < a.DataHora.AddMinutes(a.DuracaoMinutos))
            .Select(a => (object)new { a.Id, a.DataHora, a.DuracaoMinutos, a.ServicoNome, a.ClienteNome })
            .ToList();
    }

    [HttpPost]
    public async Task<IActionResult> Criar(int empresaId, CriarAgendamentoRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresaAutorizada is null)
            return Forbid();

        if (string.IsNullOrWhiteSpace(request.ServicoNome))
            return BadRequest(new { mensagem = "Informe o serviço." });

        if (request.DuracaoMinutos <= 0)
            return BadRequest(new { mensagem = "A duração deve ser maior que zero." });

        if (request.DuracaoMinutos > NexoGestao.Api.Servicos.ServicosController.DuracaoMaximaMinutos)
            return BadRequest(new { mensagem = "A duração pode ser de até 12 horas (720 minutos)." });

        if (request.Valor < 0)
            return BadRequest(new { mensagem = "O valor não pode ser negativo." });
        if (Campos.Valor(request.Valor, "o valor") is { } erroValor)
            return BadRequest(new { mensagem = erroValor });

        if (!HorarioTrabalho.HoraValida(request.Hora))
            return BadRequest(new { mensagem = "Horário inválido. Use o formato 09:00." });

        var cliente = await Context.Clientes.FirstOrDefaultAsync(c => c.Id == request.ClienteId);
        if (cliente is null)
            return NotFound(new { mensagem = "Cliente não encontrado." });

        var inicio = CombinarDataHora(request.Data, request.Hora);

        // Mesma trava da página de agendar: a dona marcando no painel e uma cliente pelo link no mesmo dia entram uma
        // de cada vez, então a conferência de "horário ocupado" sempre enxerga a outra.
        await using var transacao = Context.Database.IsRelational() ? await Context.Database.BeginTransactionAsync() : null;
        if (transacao is not null)
            await ConcorrenciaUtil.TravarChaveAsync(Context, ConcorrenciaUtil.ChaveAgenda(empresaAutorizada.Value, inicio));

        var conflitos = await BuscarConflitosAsync(inicio, request.DuracaoMinutos);

        if (conflitos.Count > 0 && !request.ForcarComConflito)
        {
            return Conflict(new
            {
                mensagem = "Já existe(m) agendamento(s) nesse horário.",
                conflitos,
            });
        }

        var agendamento = new Agendamento
        {
            EmpresaId = empresaAutorizada.Value,
            ClienteId = request.ClienteId,
            ServicoId = request.ServicoId,
            ServicoNome = request.ServicoNome,
            DataHora = inicio,
            DuracaoMinutos = request.DuracaoMinutos,
            Valor = request.Valor,
            Observacao = string.IsNullOrWhiteSpace(request.Observacao) ? null : request.Observacao.Trim(),
            // Já nasce com o link da cliente (confirmar, remarcar, cancelar), para a mensagem de "marcado" levar o link.
            TokenLembrete = LembretesController.GerarToken(),
        };
        Context.Agendamentos.Add(agendamento);
        await Context.SaveChangesAsync();
        if (transacao is not null) await transacao.CommitAsync();

        return Ok(new
        {
            agendamento.Id,
            agendamento.DataHora,
            agendamento.DuracaoMinutos,
            agendamento.ServicoNome,
            agendamento.Valor,
            Status = agendamento.Status.ToString(),
            agendamento.TokenLembrete,
            conflitosIgnorados = conflitos.Count,
        });
    }

    [HttpGet]
    public async Task<IActionResult> Listar(int empresaId, [FromQuery] DateTime? inicio, [FromQuery] DateTime? fim)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresaAutorizada is null)
            return Forbid();

        var de = DateTime.SpecifyKind((inicio ?? DateTime.UtcNow.Date).Date, DateTimeKind.Utc);
        var ate = DateTime.SpecifyKind((fim ?? de).Date.AddDays(1), DateTimeKind.Utc);
        await LembretesController.GarantirLinksAsync(Context, de, ate);

        var agendamentos = await Context.Agendamentos
            .Where(a => a.DataHora >= de && a.DataHora < ate)
            .OrderBy(a => a.DataHora)
            .Select(a => new
            {
                a.Id,
                a.ClienteId,
                ClienteNome = a.Cliente.Nome,
                ClienteTelefone = a.Cliente.Telefone,
                a.ServicoId,
                a.ServicoNome,
                a.DataHora,
                a.DuracaoMinutos,
                a.Valor,
                a.Observacao,
                Status = a.Status.ToString(),
                Origem = a.Origem.ToString(),
                a.EntrouNoLugarDeId,
                RespostaCliente = a.RespostaCliente == null ? null : a.RespostaCliente.ToString(),
                // Link da cliente para o botão Confirmar (só de quem ainda vem).
                TokenLembrete = a.Status == StatusAgendamento.Agendado || a.Status == StatusAgendamento.Confirmado ? a.TokenLembrete : null,
            })
            .ToListAsync();

        return Ok(agendamentos);
    }

    [HttpGet("resumo")]
    public async Task<IActionResult> Resumo(int empresaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresaAutorizada is null)
            return Forbid();

        var agora = DateTime.UtcNow;
        var hoje = agora.Date;
        var amanha = hoje.AddDays(1);
        await LembretesController.GarantirLinksAsync(Context, hoje, amanha);

        var deHoje = await Context.Agendamentos
            .Where(a => a.DataHora >= hoje && a.DataHora < amanha && a.Status != StatusAgendamento.Cancelado)
            .OrderBy(a => a.DataHora)
            .Select(a => new
            {
                a.Id,
                a.ClienteId,
                ClienteNome = a.Cliente.Nome,
                ClienteTelefone = a.Cliente.Telefone,
                a.ServicoNome,
                a.DataHora,
                a.DuracaoMinutos,
                a.Valor,
                Status = a.Status.ToString(),
                Chegou = a.HoraChegada != null,
                TokenLembrete = a.Status == StatusAgendamento.Agendado || a.Status == StatusAgendamento.Confirmado ? a.TokenLembrete : null,
            })
            .ToListAsync();

        var proximoAtendimento = deHoje.FirstOrDefault(a => a.DataHora >= agora);
        var naoConfirmados = deHoje.Count(a => a.Status == StatusAgendamento.Agendado.ToString());

        // Cobranças em aberto (de cancelamento fora do prazo ou saldo de
        // atendimento) só dos clientes que têm agendamento hoje.
        var clienteIdsHoje = await Context.Agendamentos
            .Where(a => a.DataHora >= hoje && a.DataHora < amanha)
            .Select(a => a.ClienteId)
            .Distinct()
            .ToListAsync();

        var cobrancasPendentes = await Context.CobrancasAgendamento
            .Where(c => c.Status == StatusCobrancaAgendamento.Pendente && clienteIdsHoje.Contains(c.ClienteId))
            .Select(c => new { c.Id, c.ClienteId, ClienteNome = c.Cliente.Nome, c.Valor, c.Motivo })
            .ToListAsync();

        return Ok(new
        {
            totalHoje = deHoje.Count,
            naoConfirmados,
            proximoAtendimento,
            cobrancasPendentes,
            agendamentosHoje = deHoje,
        });
    }

    [HttpPut("{agendamentoId:int}/chegou")]
    public async Task<IActionResult> MarcarChegada(int empresaId, int agendamentoId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresaAutorizada is null)
            return Forbid();

        var agendamento = await Context.Agendamentos.FirstOrDefaultAsync(a => a.Id == agendamentoId);
        if (agendamento is null)
            return NotFound(new { mensagem = "Agendamento não encontrado." });

        agendamento.HoraChegada = DateTime.UtcNow;
        await Context.SaveChangesAsync();

        return Ok(new { agendamento.Id, agendamento.HoraChegada });
    }

    [HttpPut("{agendamentoId:int}/reagendar")]
    public async Task<IActionResult> Reagendar(int empresaId, int agendamentoId, ReagendarRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresaAutorizada is null)
            return Forbid();

        var agendamento = await Context.Agendamentos.FirstOrDefaultAsync(a => a.Id == agendamentoId);
        if (agendamento is null)
            return NotFound(new { mensagem = "Agendamento não encontrado." });

        if (agendamento.Status is StatusAgendamento.Concluido or StatusAgendamento.Cancelado or StatusAgendamento.Faltou)
            return BadRequest(new { mensagem = "Esse agendamento não pode mais ser reagendado." });

        if (!HorarioTrabalho.HoraValida(request.Hora))
            return BadRequest(new { mensagem = "Horário inválido. Use o formato 09:00." });

        var novoInicio = CombinarDataHora(request.Data, request.Hora);
        var dataAntiga = agendamento.DataHora;
        await using var transacao = Context.Database.IsRelational() ? await Context.Database.BeginTransactionAsync() : null;
        if (transacao is not null)
            await ConcorrenciaUtil.TravarChaveAsync(Context, ConcorrenciaUtil.ChaveAgenda(empresaAutorizada.Value, novoInicio));
        var conflitos = await BuscarConflitosAsync(novoInicio, agendamento.DuracaoMinutos, agendamentoId);

        if (conflitos.Count > 0 && !request.ForcarComConflito)
        {
            return Conflict(new { mensagem = "Já existe(m) agendamento(s) nesse horário.", conflitos });
        }

        agendamento.DataHora = novoInicio;
        agendamento.HoraChegada = null;
        // Mudou de dia: o lembrete do dia anterior precisa sair de novo (o link continua o mesmo).
        if (novoInicio.Date != dataAntiga.Date)
            agendamento.LembreteEnviadoEm = null;
        await Context.SaveChangesAsync();
        if (transacao is not null) await transacao.CommitAsync();
        // O horário antigo ficou livre: oferece para a próxima da lista de espera.
        if (novoInicio != dataAntiga)
            await ListaDeEspera.AoVagarAsync(Context, agendamento, dataAntiga, ContasDoSalao.AgoraBrasilia());

        return Ok(new { agendamento.Id, agendamento.DataHora, conflitosIgnorados = conflitos.Count });
    }

    [HttpPut("{agendamentoId:int}/status")]
    public async Task<IActionResult> AtualizarStatus(int empresaId, int agendamentoId, AtualizarStatusRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresaAutorizada is null)
            return Forbid();

        if (!Enum.TryParse<StatusAgendamento>(request.Status, ignoreCase: true, out var status))
            return BadRequest(new { mensagem = "Status inválido." });

        var agendamento = await Context.Agendamentos.FirstOrDefaultAsync(a => a.Id == agendamentoId);
        if (agendamento is null)
            return NotFound(new { mensagem = "Agendamento não encontrado." });

        // Concluído, cancelado ou falta já encerrou (e já foi para o caixa): um segundo clique não lança de novo.
        if (agendamento.Status is StatusAgendamento.Concluido or StatusAgendamento.Cancelado or StatusAgendamento.Faltou)
            return Conflict(new { mensagem = "Esse atendimento já foi encerrado." });

        object? avisoCobranca = null;

        if (status == StatusAgendamento.Cancelado)
        {
            var config = await Context.ConfiguracoesAgenda.FirstOrDefaultAsync(c => c.EmpresaId == empresaId);
            var horasMinimas = config?.HorasMinimasCancelamento ?? 24;
            var cobraForaDoPrazo = config?.CobrarCancelamentoForaPrazo ?? false;

            var horasAteAgendamento = (agendamento.DataHora - DateTime.UtcNow).TotalHours;
            var foraDoPrazo = horasAteAgendamento < horasMinimas;

            if (foraDoPrazo && cobraForaDoPrazo && agendamento.Valor > 0)
            {
                // Vai para Cobranças (conta a receber), onde a dona vê e dá baixa quando a cliente pagar.
                CaixaDoAtendimento.Registrar(Context, empresaId, agendamento, valorRecebido: 0, formaPagamento: null,
                    valorCobrado: agendamento.Valor, observacao: $"Cancelamento fora do prazo: {agendamento.ServicoNome}");
                avisoCobranca = new
                {
                    mensagem = $"Cancelamento fora do prazo ({horasMinimas}h de antecedência exigidas) — cobrança de R$ {Campos.Reais(agendamento.Valor)} gerada.",
                    valor = agendamento.Valor,
                };
            }
        }
        else if (status == StatusAgendamento.Concluido)
        {
            var valorRecebido = request.ValorRecebido ?? agendamento.Valor;
            if (valorRecebido < 0 || valorRecebido > agendamento.Valor)
                return BadRequest(new { mensagem = "Valor recebido inválido." });
            // Recebeu dinheiro no atendimento: é uma venda, então precisa do caixa aberto (igual ao Fechar conta).
            if (valorRecebido > 0 && await CaixaUtil.BloqueiaVendaAsync(Context, empresaAutorizada.Value))
                return CaixaUtil.RespostaCaixaFechado();

            agendamento.ValorRecebido = valorRecebido;
            agendamento.FormaPagamento = string.IsNullOrWhiteSpace(request.FormaPagamento) ? null : request.FormaPagamento;

            // O que entrou vai para Relatórios; o que faltou vai para Cobranças.
            CaixaDoAtendimento.Registrar(Context, empresaId, agendamento, valorRecebido, request.FormaPagamento,
                valorCobrado: agendamento.Valor, observacao: $"Restante do atendimento: {agendamento.ServicoNome}");

            var saldo = agendamento.Valor - valorRecebido;
            if (saldo > 0)
            {
                avisoCobranca = new
                {
                    mensagem = $"Ficou faltando R$ {Campos.Reais(saldo)} — cobrança gerada.",
                    valor = saldo,
                };
            }
        }

        agendamento.Status = status;
        await Context.SaveChangesAsync();
        // Cancelou: o horário ficou livre, oferece para a próxima da lista de espera.
        if (status == StatusAgendamento.Cancelado)
            await ListaDeEspera.AoVagarAsync(Context, agendamento, agendamento.DataHora, ContasDoSalao.AgoraBrasilia());

        return Ok(new { agendamento.Id, Status = agendamento.Status.ToString(), avisoCobranca });
    }

    [HttpGet("cobrancas")]
    public async Task<IActionResult> ListarCobrancas(int empresaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresaAutorizada is null)
            return Forbid();

        var cobrancas = await Context.CobrancasAgendamento
            .OrderByDescending(c => c.DataCriacao)
            .Select(c => new
            {
                c.Id,
                c.AgendamentoId,
                ClienteNome = c.Cliente.Nome,
                c.Valor,
                c.Motivo,
                Status = c.Status.ToString(),
                c.DataCriacao,
                c.DataPagamento,
            })
            .ToListAsync();

        return Ok(cobrancas);
    }

    [HttpPut("cobrancas/{cobrancaId:int}/pagar")]
    public async Task<IActionResult> PagarCobranca(int empresaId, int cobrancaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresaAutorizada is null)
            return Forbid();

        var cobranca = await Context.CobrancasAgendamento.FirstOrDefaultAsync(c => c.Id == cobrancaId);
        if (cobranca is null)
            return NotFound(new { mensagem = "Cobrança não encontrada." });
        // Segundo toque em "Pago" não troca a data do primeiro pagamento.
        if (cobranca.Status == StatusCobrancaAgendamento.Paga)
            return Ok(new { cobranca.Id, Status = cobranca.Status.ToString() });

        cobranca.Status = StatusCobrancaAgendamento.Paga;
        cobranca.DataPagamento = DateTime.UtcNow;
        await Context.SaveChangesAsync();

        return Ok(new { cobranca.Id, Status = cobranca.Status.ToString() });
    }
}


// Atendimento concluído (ou taxa de cancelamento) entra no caixa do mesmo jeito que uma venda:
// Venda + Pagamento alimentam Relatórios; o saldo vira conta a receber, que aparece em Cobranças.
public static class CaixaDoAtendimento
{
    public static void Registrar(AppDbContext context, int empresaId, Agendamento agendamento, decimal valorRecebido,
        string? formaPagamento, decimal valorCobrado, string observacao)
    {
        if (valorCobrado <= 0)
            return;
        var forma = ContasDoSalao.Forma(formaPagamento);
        var saldo = valorCobrado - valorRecebido;
        var venda = new Venda
        {
            EmpresaId = empresaId,
            ClienteId = agendamento.ClienteId,
            Total = valorCobrado,
            FormaPagamento = valorRecebido > 0 ? forma?.Rotulo ?? "Outros" : "Fiado",
            ValorRecebido = valorRecebido,
            SaldoDevedor = saldo > 0 ? saldo : null,
            ServicoNome = agendamento.ServicoNome,
            ValorServico = valorCobrado,
        };
        context.Vendas.Add(venda);

        if (valorRecebido > 0)
            context.Pagamentos.Add(new Pagamento
            {
                EmpresaId = empresaId,
                ClienteId = agendamento.ClienteId,
                Venda = venda,
                Valor = valorRecebido,
                FormaPagamento = forma?.Recebida ?? FormaPagamentoRecebido.Outros,
            });

        if (saldo > 0)
            context.ContasReceber.Add(new ContaReceber
            {
                EmpresaId = empresaId,
                ClienteId = agendamento.ClienteId,
                Venda = venda,
                ValorOriginal = valorCobrado,
                ValorPendente = saldo,
                DataVencimento = DateTime.SpecifyKind(ContasDoSalao.AgoraBrasilia().Date.AddDays(7), DateTimeKind.Utc),
                Observacao = observacao,
            });
    }
}
