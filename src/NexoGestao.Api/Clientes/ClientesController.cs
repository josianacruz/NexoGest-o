using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Clientes;

public record CriarClienteRequest(string Nome, string? Telefone, string? Email, string? Aniversario = null, string? Documento = null);
// Documento null = formulário antigo, que não manda o campo: o CPF guardado fica como está. "" apaga.
public record AtualizarClienteRequest(string Nome, string? Telefone, string? Email, string? Aniversario = null, string? Documento = null);
public record TelefoneDoClienteRequest(string? Telefone);
// Limite de fiado: null ou 0 tira o limite.
public record LimiteFiadoRequest(decimal? Limite);

// Aniversário digitado como "dd/mm" (ou vazio). Aceita 29/02.
public static class Aniversario
{
    public static bool TentarLer(string? texto, out int? dia, out int? mes)
    {
        dia = null;
        mes = null;
        if (string.IsNullOrWhiteSpace(texto)) return true;
        var partes = texto.Trim().Split('/', '-', '.');
        if (partes.Length < 2 || !int.TryParse(partes[0], out var d) || !int.TryParse(partes[1], out var m)) return false;
        if (m < 1 || m > 12 || d < 1 || d > DateTime.DaysInMonth(2024, m)) return false;
        dia = d;
        mes = m;
        return true;
    }

    public static string? Formatar(int? dia, int? mes) => dia is null || mes is null ? null : $"{dia:00}/{mes:00}";
}

[ApiController]
[Route("api/empresas/{empresaId:int}/clientes")]
[Authorize]
public class ClientesController : TenantControllerBase
{
    public ClientesController(AppDbContext context) : base(context) { }

    [HttpPost]
    public async Task<IActionResult> Criar(int empresaId, CriarClienteRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Clientes);
        if (empresaAutorizada is null)
            return Forbid();

        if (string.IsNullOrWhiteSpace(request.Nome))
            return BadRequest(new { mensagem = "O nome do cliente é obrigatório." });
        if (Campos.NomeDePessoa(request.Nome, "o nome do cliente") is { } erroNome)
            return BadRequest(new { mensagem = erroNome, campo = "nome" });
        if (Campos.TelefoneOpcional(request.Telefone) is { } erroTelefone)
            return BadRequest(new { mensagem = erroTelefone, campo = "telefone" });
        if (Campos.EmailOpcional(request.Email) is { } erroEmail)
            return BadRequest(new { mensagem = erroEmail, campo = "email" });
        if (!Aniversario.TentarLer(request.Aniversario, out var dia, out var mes))
            return BadRequest(new { mensagem = "Escreva o aniversário como dia/mês, por exemplo 25/03." });
        if (Campos.DocumentoOpcional(request.Documento) is { } erroDocumento)
            return BadRequest(new { mensagem = erroDocumento, campo = "documento" });
        var documento = Campos.SoDigitos(request.Documento);
        if (await DonoDoDocumentoAsync(documento, null) is { } dono)
            return Conflict(new { mensagem = MensagemDocumentoRepetido(documento, dono), campo = "documento" });

        var cliente = new Cliente
        {
            EmpresaId = empresaAutorizada.Value,
            Nome = Campos.Limpar(request.Nome),
            Telefone = string.IsNullOrWhiteSpace(request.Telefone) ? null : request.Telefone.Trim(),
            Email = string.IsNullOrWhiteSpace(request.Email) ? null : request.Email.Trim(),
            Documento = documento.Length == 0 ? null : documento,
            AniversarioDia = dia,
            AniversarioMes = mes,
        };
        Context.Clientes.Add(cliente);
        await Context.SaveChangesAsync();

        return Ok(new { cliente.Id, cliente.Nome });
    }

    [HttpGet]
    public async Task<IActionResult> Listar(int empresaId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Clientes);
        if (empresaAutorizada is null)
            return Forbid();

        var hoje = DateTime.UtcNow.Date;

        var clientes = await Context.Clientes
            .Where(c => c.Ativo)
            .OrderBy(c => c.Nome)
            .Select(c => new
            {
                c.Id,
                c.Nome,
                c.Telefone,
                c.Email,
                c.Documento,
                c.AniversarioDia,
                c.AniversarioMes,
                c.LimiteFiado,
                SaldoDevedor = Context.Vendas
                    .Where(v => v.ClienteId == c.Id && v.SaldoDevedor != null)
                    .Sum(v => v.SaldoDevedor),
                TotalPendente = Context.ContasReceber
                    .Where(cr => cr.ClienteId == c.Id && cr.Status == StatusContaReceber.Pendente)
                    .Sum(cr => (decimal?)cr.ValorPendente) ?? 0,
                TotalVencido = Context.ContasReceber
                    .Where(cr => cr.ClienteId == c.Id && cr.Status == StatusContaReceber.Pendente && cr.DataVencimento < hoje)
                    .Sum(cr => (decimal?)cr.ValorPendente) ?? 0,
                ProximoVencimento = Context.ContasReceber
                    .Where(cr => cr.ClienteId == c.Id && cr.Status == StatusContaReceber.Pendente)
                    .OrderBy(cr => cr.DataVencimento)
                    .Select(cr => (DateTime?)cr.DataVencimento)
                    .FirstOrDefault(),
            })
            .ToListAsync();

        return Ok(clientes);
    }

    // Clientes que sumiram: já vieram (agendamento que valeu ou compra) e não voltam há mais de N dias, sem horário marcado
    // pela frente. Só entram quem tem telefone, porque a ideia é chamar pelo WhatsApp.
    [HttpGet("sumidos")]
    public async Task<IActionResult> Sumidos(int empresaId, [FromQuery] int dias = 45)
    {
        // Módulo próprio, ligado por empresa: salão com agenda cheia não precisa dessa lista.
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.ChamarDeVolta);
        if (empresaAutorizada is null)
            return Forbid();

        dias = Math.Clamp(dias, 15, 365);
        var agora = DateTime.UtcNow;
        var corte = agora.AddDays(-dias);

        var linhas = await Context.Clientes
            .Where(c => c.Ativo && c.Telefone != null && c.Telefone != "")
            .Select(c => new
            {
                c.Id,
                c.Nome,
                c.Telefone,
                UltimaAgenda = Context.Agendamentos
                    .Where(a => a.ClienteId == c.Id && a.DataHora <= agora && a.Status != StatusAgendamento.Cancelado && a.Status != StatusAgendamento.Faltou)
                    .Max(a => (DateTime?)a.DataHora),
                ProximaAgenda = Context.Agendamentos
                    .Where(a => a.ClienteId == c.Id && a.DataHora > agora && (a.Status == StatusAgendamento.Agendado || a.Status == StatusAgendamento.Confirmado))
                    .Min(a => (DateTime?)a.DataHora),
                UltimaVenda = Context.Vendas.Where(v => v.ClienteId == c.Id && !v.Cancelada).Max(v => (DateTime?)v.Data),
            })
            .ToListAsync();

        var sumidos = linhas
            .Select(c => new { c.Id, c.Nome, c.Telefone, Ultima = new[] { c.UltimaAgenda, c.UltimaVenda }.Max(), c.ProximaAgenda })
            .Where(c => c.Ultima != null && c.Ultima < corte && c.ProximaAgenda == null)
            .OrderByDescending(c => c.Ultima)
            .Take(100)
            .Select(c => new { c.Id, c.Nome, c.Telefone, UltimaVisita = c.Ultima, DiasSemVir = (int)(agora - c.Ultima!.Value).TotalDays })
            .ToList();

        return Ok(sumidos);
    }

    [HttpGet("{clienteId:int}/contas-receber")]
    public async Task<IActionResult> ContasReceberDoCliente(int empresaId, int clienteId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Clientes);
        if (empresaAutorizada is null)
            return Forbid();

        var hoje = DateTime.UtcNow.Date;

        var contas = await Context.ContasReceber
            .Where(c => c.ClienteId == clienteId)
            .OrderBy(c => c.DataVencimento)
            .Select(c => new
            {
                c.Id,
                c.VendaId,
                c.ValorOriginal,
                c.ValorPendente,
                c.DataVencimento,
                c.DataPagamento,
                c.Status,
            })
            .ToListAsync();

        var comStatus = contas.Select(c => new
        {
            c.Id,
            c.VendaId,
            c.ValorOriginal,
            c.ValorPendente,
            c.DataVencimento,
            c.DataPagamento,
            Status = c.Status == StatusContaReceber.Pago
                ? "PAGO"
                : c.DataVencimento.Date < hoje ? "VENCIDO" : "PENDENTE",
        });

        return Ok(comStatus);
    }

    // Aniversariantes do mês (padrão: o mês de agora no horário de Brasília), em ordem de dia.
    [HttpGet("aniversariantes")]
    public async Task<IActionResult> Aniversariantes(int empresaId, [FromQuery] int? mes = null)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Clientes);
        if (empresaAutorizada is null)
            return Forbid();

        var m = mes ?? DateTime.UtcNow.AddHours(-3).Month;
        if (m < 1 || m > 12)
            return BadRequest(new { mensagem = "Mês inválido." });

        var lista = await Context.Clientes
            .Where(c => c.Ativo && c.AniversarioMes == m && c.AniversarioDia != null)
            .OrderBy(c => c.AniversarioDia).ThenBy(c => c.Nome)
            .Select(c => new { c.Id, c.Nome, c.Telefone, Dia = c.AniversarioDia!.Value, Mes = m })
            .ToListAsync();

        return Ok(lista);
    }

    [HttpPut("{clienteId:int}")]
    public async Task<IActionResult> Atualizar(int empresaId, int clienteId, AtualizarClienteRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Clientes);
        if (empresaAutorizada is null)
            return Forbid();

        if (string.IsNullOrWhiteSpace(request.Nome))
            return BadRequest(new { mensagem = "O nome do cliente é obrigatório." });

        if (!Aniversario.TentarLer(request.Aniversario, out var dia, out var mes))
            return BadRequest(new { mensagem = "Escreva o aniversário como dia/mês, por exemplo 25/03." });

        var cliente = await Context.Clientes.FirstOrDefaultAsync(c => c.Id == clienteId);
        if (cliente is null)
            return NotFound(new { mensagem = "Cliente não encontrado." });

        // Só confere o que mudou: cadastro antigo (ex.: telefone sem DDD) continua editável no resto.
        if (Campos.Limpar(request.Nome) != Campos.Limpar(cliente.Nome) && Campos.NomeDePessoa(request.Nome, "o nome do cliente") is { } erroNome)
            return BadRequest(new { mensagem = erroNome, campo = "nome" });
        if ((request.Telefone ?? "").Trim() != (cliente.Telefone ?? "").Trim() && Campos.TelefoneOpcional(request.Telefone) is { } erroTelefone)
            return BadRequest(new { mensagem = erroTelefone, campo = "telefone" });
        if ((request.Email ?? "").Trim() != (cliente.Email ?? "").Trim() && Campos.EmailOpcional(request.Email) is { } erroEmail)
            return BadRequest(new { mensagem = erroEmail, campo = "email" });
        var documento = request.Documento is null ? cliente.Documento ?? "" : Campos.SoDigitos(request.Documento);
        if (documento != (cliente.Documento ?? ""))
        {
            if (Campos.DocumentoOpcional(request.Documento) is { } erroDocumento)
                return BadRequest(new { mensagem = erroDocumento, campo = "documento" });
            if (await DonoDoDocumentoAsync(documento, cliente.Id) is { } dono)
                return Conflict(new { mensagem = MensagemDocumentoRepetido(documento, dono), campo = "documento" });
        }

        cliente.Nome = Campos.Limpar(request.Nome);
        cliente.Telefone = string.IsNullOrWhiteSpace(request.Telefone) ? null : request.Telefone.Trim();
        cliente.Email = string.IsNullOrWhiteSpace(request.Email) ? null : request.Email.Trim();
        cliente.Documento = documento.Length == 0 ? null : documento;
        // Formulários antigos não mandam o campo: só mexe no aniversário quando ele vem.
        if (request.Aniversario is not null)
        {
            cliente.AniversarioDia = dia;
            cliente.AniversarioMes = mes;
        }

        await Context.SaveChangesAsync();

        return Ok(new { cliente.Id, cliente.Nome });
    }

    // Limite de fiado do cliente: só a dona e a gerente mudam. Na venda fiado, passar do limite pede o ok delas.
    [HttpPut("{clienteId:int}/limite-fiado")]
    public async Task<IActionResult> LimiteFiado(int empresaId, int clienteId, LimiteFiadoRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Clientes);
        if (empresaAutorizada is null || !NexoGestao.Api.Deposito.DepositoController.PodeAutorizar(PapelAtual))
            return Forbid();
        if (request.Limite is < 0 || request.Limite > Campos.ValorMaximo)
            return BadRequest(new { mensagem = "Confira o valor do limite." });
        var cliente = await Context.Clientes.FirstOrDefaultAsync(c => c.Id == clienteId);
        if (cliente is null)
            return NotFound(new { mensagem = "Cliente não encontrado." });
        cliente.LimiteFiado = request.Limite is > 0 ? decimal.Round(request.Limite.Value, 2) : null;
        await Context.SaveChangesAsync();
        return Ok(new { cliente.Id, cliente.LimiteFiado });
    }

    // Só o WhatsApp do cliente, direto da tela de pagamento (venda, comanda, conta, agenda): quando falta o número para
    // mandar o link do Pix, a dona digita ali e já fica no cadastro, sem abrir a tela de Clientes nem mexer no resto.
    // Qualquer pessoa da loja pode (quem atende no caixa é quem manda o Pix). O filtro da empresa limita à loja atual.
    [HttpPut("{clienteId:int}/telefone")]
    public async Task<IActionResult> AtualizarTelefone(int empresaId, int clienteId, TelefoneDoClienteRequest request)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId);
        if (empresaAutorizada is null)
            return Forbid();
        if (string.IsNullOrWhiteSpace(request.Telefone))
            return BadRequest(new { mensagem = "Digite o WhatsApp com DDD.", campo = "telefone" });
        if (Campos.TelefoneOpcional(request.Telefone) is { } erroTelefone)
            return BadRequest(new { mensagem = erroTelefone, campo = "telefone" });

        var cliente = await Context.Clientes.FirstOrDefaultAsync(c => c.Id == clienteId && c.EmpresaId == empresaAutorizada.Value && c.Ativo);
        if (cliente is null)
            return NotFound(new { mensagem = "Cliente não encontrado." });

        cliente.Telefone = request.Telefone.Trim();
        await Context.SaveChangesAsync();
        return Ok(new { cliente.Id, cliente.Nome, cliente.Telefone });
    }

    // Outro cliente ativo da mesma loja com o mesmo CPF/CNPJ (o filtro da empresa já limita à loja atual).
    private async Task<string?> DonoDoDocumentoAsync(string documento, int? tirandoId)
    {
        if (documento.Length == 0)
            return null;
        return await Context.Clientes
            .Where(c => c.Ativo && c.Documento == documento && c.Id != (tirandoId ?? 0))
            .Select(c => c.Nome)
            .FirstOrDefaultAsync();
    }

    private static string MensagemDocumentoRepetido(string documento, string dono) =>
        $"Esse {(documento.Length == 14 ? "CNPJ" : "CPF")} já está no cadastro de {dono}.";

    // Excluir cliente: some das listas, mas as vendas, horários e contas dela continuam no histórico
    // (apagar de verdade quebraria relatórios e cobranças antigas). Se ela voltar pelo link com o mesmo celular, reaparece.
    [HttpDelete("{clienteId:int}")]
    public async Task<IActionResult> Excluir(int empresaId, int clienteId)
    {
        var empresaAutorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Clientes);
        if (empresaAutorizada is null)
            return Forbid();

        var cliente = await Context.Clientes.FirstOrDefaultAsync(c => c.Id == clienteId && c.Ativo);
        if (cliente is null)
            return NotFound(new { mensagem = "Cliente não encontrado." });

        cliente.Ativo = false;
        await Context.SaveChangesAsync();

        return Ok(new { excluido = true });
    }
}
