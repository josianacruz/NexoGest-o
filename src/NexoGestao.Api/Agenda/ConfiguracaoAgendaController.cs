using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Agenda;

public record ConfiguracaoAgendaRequest(
    int HorasAntesLembrete,
    int HorasMinimasCancelamento,
    bool CobrarCancelamentoForaPrazo,
    string? HoraInicioAtendimento = null,
    string? HoraFimAtendimento = null);

[ApiController]
[Route("api/empresas/{empresaId:int}/agenda/configuracao")]
[Authorize]
public class ConfiguracaoAgendaController : TenantControllerBase
{
    public ConfiguracaoAgendaController(AppDbContext context) : base(context) { }

    [HttpGet]
    public async Task<IActionResult> Obter(int empresaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresaAutorizada is null)
            return Forbid();

        var config = await Context.ConfiguracoesAgenda.FirstOrDefaultAsync(c => c.EmpresaId == empresaId);

        // Sem configuração salva ainda: devolve os padrões (nada de cobrança
        // automática até a empresa decidir habilitar).
        return Ok(new
        {
            horasAntesLembrete = config?.HorasAntesLembrete ?? 24,
            horasMinimasCancelamento = config?.HorasMinimasCancelamento ?? 24,
            cobrarCancelamentoForaPrazo = config?.CobrarCancelamentoForaPrazo ?? false,
            horaInicioAtendimento = string.IsNullOrWhiteSpace(config?.HoraInicioAtendimento) ? "08:00" : config.HoraInicioAtendimento,
            horaFimAtendimento = string.IsNullOrWhiteSpace(config?.HoraFimAtendimento) ? "18:00" : config.HoraFimAtendimento,
        });
    }

    [HttpPut]
    public async Task<IActionResult> Salvar(int empresaId, ConfiguracaoAgendaRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Agenda);
        if (empresaAutorizada is null)
            return Forbid();

        if (request.HorasAntesLembrete < 0 || request.HorasMinimasCancelamento < 0)
            return BadRequest(new { mensagem = "As horas informadas não podem ser negativas." });
        // Horário com defeito ("25:00", "ab:cd") derrubava a página de horários da cliente.
        if ((!string.IsNullOrWhiteSpace(request.HoraInicioAtendimento) && !HorarioTrabalho.HoraValida(request.HoraInicioAtendimento)) ||
            (!string.IsNullOrWhiteSpace(request.HoraFimAtendimento) && !HorarioTrabalho.HoraValida(request.HoraFimAtendimento)))
            return BadRequest(new { mensagem = "Horário de atendimento inválido. Use o formato 09:00." });

        var config = await Context.ConfiguracoesAgenda.FirstOrDefaultAsync(c => c.EmpresaId == empresaId);
        if (config is null)
        {
            config = new ConfiguracaoAgenda { EmpresaId = empresaAutorizada.Value };
            Context.ConfiguracoesAgenda.Add(config);
        }

        config.HorasAntesLembrete = request.HorasAntesLembrete;
        config.HorasMinimasCancelamento = request.HorasMinimasCancelamento;
        config.CobrarCancelamentoForaPrazo = request.CobrarCancelamentoForaPrazo;
        if (!string.IsNullOrWhiteSpace(request.HoraInicioAtendimento))
            config.HoraInicioAtendimento = request.HoraInicioAtendimento;
        if (!string.IsNullOrWhiteSpace(request.HoraFimAtendimento))
            config.HoraFimAtendimento = request.HoraFimAtendimento;
        var inicioFinal = string.IsNullOrWhiteSpace(config.HoraInicioAtendimento) ? "08:00" : config.HoraInicioAtendimento;
        var fimFinal = string.IsNullOrWhiteSpace(config.HoraFimAtendimento) ? "18:00" : config.HoraFimAtendimento;
        if (string.CompareOrdinal(inicioFinal, fimFinal) >= 0)
            return BadRequest(new { mensagem = "O horário de fechar precisa ser depois do de abrir." });

        await Context.SaveChangesAsync();

        return Ok(new
        {
            config.HorasAntesLembrete,
            config.HorasMinimasCancelamento,
            config.CobrarCancelamentoForaPrazo,
            config.HoraInicioAtendimento,
            config.HoraFimAtendimento,
        });
    }
}
