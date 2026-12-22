using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Servicos;

public record CriarServicoRequest(string Nome, int DuracaoMinutos, decimal Preco, bool PermiteAutoagendamento = false, bool ExigeAvaliacao = false);
public record AtualizarServicoRequest(string Nome, int DuracaoMinutos, decimal Preco, bool PermiteAutoagendamento = false, bool ExigeAvaliacao = false);

[ApiController]
[Route("api/empresas/{empresaId:int}/servicos")]
[Authorize]
public class ServicosController : TenantControllerBase
{
    // Um atendimento não passa de 12 h. Sem limite, um número digitado errado (ex.: 6000) travava a agenda do dia todo.
    public const int DuracaoMaximaMinutos = 720;

    public ServicosController(AppDbContext context) : base(context) { }

    [HttpPost]
    public async Task<IActionResult> Criar(int empresaId, CriarServicoRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Servicos);
        if (empresaAutorizada is null)
            return Forbid();

        if (string.IsNullOrWhiteSpace(request.Nome))
            return BadRequest(new { mensagem = "O nome do serviço é obrigatório." });

        if (request.DuracaoMinutos <= 0)
            return BadRequest(new { mensagem = "A duração deve ser maior que zero." });

        if (request.DuracaoMinutos > DuracaoMaximaMinutos)
            return BadRequest(new { mensagem = "A duração pode ser de até 12 horas (720 minutos)." });
        if (request.Preco < 0)
            return BadRequest(new { mensagem = "O preço não pode ser negativo." });
        if (request.Nome.Trim().Length > 100)
            return BadRequest(new { mensagem = "O nome do serviço pode ter até 100 letras." });
        if (Campos.NomeDeItem(request.Nome, "o nome do serviço", 100) is { } erroNome)
            return BadRequest(new { mensagem = erroNome, campo = "nome" });
        if (Campos.Valor(request.Preco, "o preço") is { } erroPreco)
            return BadRequest(new { mensagem = erroPreco });

        var servico = new Servico
        {
            EmpresaId = empresaAutorizada.Value,
            Nome = Campos.Limpar(request.Nome),
            DuracaoMinutos = request.DuracaoMinutos,
            Preco = request.Preco,
            PermiteAutoagendamento = request.PermiteAutoagendamento,
            ExigeAvaliacao = request.ExigeAvaliacao,
        };
        Context.Servicos.Add(servico);
        await Context.SaveChangesAsync();

        return Ok(new { servico.Id, servico.Nome, servico.DuracaoMinutos, servico.Preco, servico.PermiteAutoagendamento, servico.ExigeAvaliacao });
    }

    [HttpGet]
    public async Task<IActionResult> Listar(int empresaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Servicos);
        if (empresaAutorizada is null)
            return Forbid();

        var servicos = await Context.Servicos
            .Where(s => s.Ativo)
            .OrderBy(s => s.Nome)
            .Select(s => new { s.Id, s.Nome, s.DuracaoMinutos, s.Preco, s.PermiteAutoagendamento, s.ExigeAvaliacao })
            .ToListAsync();

        return Ok(servicos);
    }

    [HttpPut("{servicoId:int}")]
    public async Task<IActionResult> Atualizar(int empresaId, int servicoId, AtualizarServicoRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Servicos);
        if (empresaAutorizada is null)
            return Forbid();

        if (string.IsNullOrWhiteSpace(request.Nome))
            return BadRequest(new { mensagem = "O nome do serviço é obrigatório." });

        if (request.DuracaoMinutos <= 0)
            return BadRequest(new { mensagem = "A duração deve ser maior que zero." });

        if (request.DuracaoMinutos > DuracaoMaximaMinutos)
            return BadRequest(new { mensagem = "A duração pode ser de até 12 horas (720 minutos)." });
        if (request.Preco < 0)
            return BadRequest(new { mensagem = "O preço não pode ser negativo." });
        if (request.Nome.Trim().Length > 100)
            return BadRequest(new { mensagem = "O nome do serviço pode ter até 100 letras." });

        var servico = await Context.Servicos.FirstOrDefaultAsync(s => s.Id == servicoId);
        if (servico is null)
            return NotFound(new { mensagem = "Serviço não encontrado." });

        if (Campos.Limpar(request.Nome) != Campos.Limpar(servico.Nome) && Campos.NomeDeItem(request.Nome, "o nome do serviço", 100) is { } erroNome)
            return BadRequest(new { mensagem = erroNome, campo = "nome" });
        if (Campos.Valor(request.Preco, "o preço") is { } erroPreco)
            return BadRequest(new { mensagem = erroPreco });

        servico.Nome = Campos.Limpar(request.Nome);
        servico.DuracaoMinutos = request.DuracaoMinutos;
        servico.Preco = request.Preco;
        servico.PermiteAutoagendamento = request.PermiteAutoagendamento;
        servico.ExigeAvaliacao = request.ExigeAvaliacao;
        await Context.SaveChangesAsync();

        return Ok(new { servico.Id, servico.Nome, servico.DuracaoMinutos, servico.Preco, servico.PermiteAutoagendamento, servico.ExigeAvaliacao });
    }

    [HttpDelete("{servicoId:int}")]
    public async Task<IActionResult> Remover(int empresaId, int servicoId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Servicos);
        if (empresaAutorizada is null)
            return Forbid();

        var servico = await Context.Servicos.FirstOrDefaultAsync(s => s.Id == servicoId);
        if (servico is null)
            return NotFound(new { mensagem = "Serviço não encontrado." });

        // Soft delete — agendamentos antigos continuam com o nome/preço gravados,
        // então não precisa (nem deve) apagar o histórico.
        servico.Ativo = false;
        await Context.SaveChangesAsync();

        return Ok(new { removido = true });
    }
}
