using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Caixas;
using NexoGestao.Api.Data;
using NexoGestao.Api.Deposito;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Cascos;

public record TipoCascoRequest(string? Nome, decimal ValorGarantia, bool Ativo = true);
// Levou: cliente já cadastrado (ClienteId) ou cliente novo só com nome e telefone, para não travar o balcão.
public record LevouCascoRequest(int ClienteId, int TipoCascoId, int Quantidade, bool CobrouGarantia = false, string? FormaGarantia = null,
    int? PrazoDias = null, string? Observacao = null, string? Chave = null, string? NomeClienteNovo = null, string? TelefoneClienteNovo = null);
public record DevolveuCascoRequest(int ClienteId, int TipoCascoId, int Quantidade, bool DevolverGarantia = false, string? FormaGarantia = null,
    string? Observacao = null, string? Chave = null);

// Cascos e vasilhames (depósito de bebidas): quem levou casco, quantos, a garantia que deixou e o que falta devolver.
// Fica dentro do módulo Depósito (mesma trava: Dono, Gerente e Atendente; Caixa e Cozinha não).
// Tipos de casco: só a dona e a gerente cadastram ou mudam o valor da garantia.
[ApiController]
[Route("api/empresas/{empresaId:int}/deposito/cascos")]
[Authorize]
public class CascosController : TenantControllerBase
{
    public CascosController(AppDbContext context) : base(context) { }

    public const int QuantidadeMaxima = 10000;
    public const decimal GarantiaMaxima = 10000;
    public const int PrazoMaximoDias = 365;

    private string? QuemFez =>
        User.FindFirstValue(ClaimTypes.Email) ?? User.FindFirstValue(JwtRegisteredClaimNames.Email);

    private static string? Limpo(string? texto, int max) =>
        string.IsNullOrWhiteSpace(texto) ? null : Campos.Limpar(texto) is { Length: > 0 } t ? t[..Math.Min(t.Length, max)] : null;

    private static bool ChaveValida(string? chave) => chave is { Length: >= 8 and <= 64 } && chave.All(c => char.IsLetterOrDigit(c) || c == '-');

    private static string? Forma(string? forma) => forma?.Trim().ToLowerInvariant() switch
    {
        "dinheiro" => "dinheiro",
        "pix" => "pix",
        _ => null,
    };

    // ----- Tipos de casco -----

    [HttpGet("tipos")]
    public async Task<IActionResult> Tipos(int empresaId)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        if (empresa is null)
            return Forbid();
        var tipos = await Context.TiposCasco.AsNoTracking().OrderBy(t => t.Nome)
            .Select(t => new { t.Id, t.Nome, t.ValorGarantia, t.Ativo }).ToListAsync();
        return Ok(new { podeAdministrar = DepositoController.PodeAutorizar(PapelAtual), tipos });
    }

    private async Task<(string? erro, string nome)> ValidarTipoAsync(int empresaId, TipoCascoRequest request, int? idAtual)
    {
        var nome = Campos.Limpar(request.Nome);
        if (nome.Length < 2)
            return ("Escreva o nome do casco, por exemplo Casco 600 ml.", nome);
        if (nome.Length > TipoCasco.MaxNome)
            return ($"O nome pode ter até {TipoCasco.MaxNome} letras.", nome);
        if (request.ValorGarantia < 0 || request.ValorGarantia > GarantiaMaxima)
            return ("Confira o valor da garantia.", nome);
        var repetido = await Context.TiposCasco.AnyAsync(t => t.EmpresaId == empresaId && t.Id != idAtual && t.Nome.ToLower() == nome.ToLower());
        return repetido ? ("Já existe um casco com esse nome.", nome) : (null, nome);
    }

    [HttpPost("tipos")]
    public async Task<IActionResult> CriarTipo(int empresaId, TipoCascoRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        if (empresa is null || !DepositoController.PodeAutorizar(PapelAtual))
            return Forbid();
        var (erro, nome) = await ValidarTipoAsync(empresa.Value, request, null);
        if (erro is not null)
            return BadRequest(new { mensagem = erro });
        var tipo = new TipoCasco { EmpresaId = empresa.Value, Nome = nome, ValorGarantia = decimal.Round(request.ValorGarantia, 2), Ativo = true };
        Context.TiposCasco.Add(tipo);
        await Context.SaveChangesAsync();
        return Ok(new { tipo.Id, tipo.Nome, tipo.ValorGarantia, tipo.Ativo });
    }

    [HttpPut("tipos/{tipoId:int}")]
    public async Task<IActionResult> MudarTipo(int empresaId, int tipoId, TipoCascoRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        if (empresa is null || !DepositoController.PodeAutorizar(PapelAtual))
            return Forbid();
        var tipo = await Context.TiposCasco.FirstOrDefaultAsync(t => t.Id == tipoId && t.EmpresaId == empresa.Value);
        if (tipo is null)
            return NotFound(new { mensagem = "Casco não encontrado." });
        var (erro, nome) = await ValidarTipoAsync(empresa.Value, request, tipoId);
        if (erro is not null)
            return BadRequest(new { mensagem = erro });
        tipo.Nome = nome;
        tipo.ValorGarantia = decimal.Round(request.ValorGarantia, 2);
        tipo.Ativo = request.Ativo;
        await Context.SaveChangesAsync();
        return Ok(new { tipo.Id, tipo.Nome, tipo.ValorGarantia, tipo.Ativo });
    }

    // ----- Quem está com casco -----

    // Uma linha por cliente e tipo com casco ainda não devolvido: quantos, a garantia que ficou e o prazo combinado.
    [HttpGet]
    public async Task<IActionResult> Pendentes(int empresaId)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        if (empresa is null)
            return Forbid();
        var hoje = DateTime.UtcNow;
        var grupos = await Context.MovimentosCasco.AsNoTracking()
            .GroupBy(m => new { m.ClienteId, m.TipoCascoId })
            .Select(g => new
            {
                g.Key.ClienteId,
                g.Key.TipoCascoId,
                Quantidade = g.Sum(m => m.Quantidade),
                Garantia = g.Sum(m => m.Garantia),
                Prazo = g.Where(m => m.Tipo == TiposMovimentoCasco.Levou && m.PrazoDevolucao != null).Max(m => m.PrazoDevolucao),
                Ultimo = g.Max(m => m.Data),
            })
            .Where(g => g.Quantidade > 0)
            .ToListAsync();
        var idsClientes = grupos.Select(g => g.ClienteId).Distinct().ToList();
        var clientes = await Context.Clientes.AsNoTracking().Where(c => idsClientes.Contains(c.Id))
            .ToDictionaryAsync(c => c.Id, c => new { c.Nome, c.Telefone });
        var tipos = await Context.TiposCasco.AsNoTracking().ToDictionaryAsync(t => t.Id, t => t.Nome);

        var linhas = grupos
            .Where(g => clientes.ContainsKey(g.ClienteId) && tipos.ContainsKey(g.TipoCascoId))
            .Select(g => new
            {
                g.ClienteId,
                ClienteNome = clientes[g.ClienteId].Nome,
                Telefone = clientes[g.ClienteId].Telefone,
                g.TipoCascoId,
                TipoNome = tipos[g.TipoCascoId],
                g.Quantidade,
                Garantia = Math.Max(0, g.Garantia),
                g.Prazo,
                Atrasado = g.Prazo is { } p && p < hoje,
                g.Ultimo,
            })
            .OrderByDescending(l => l.Atrasado).ThenBy(l => l.Prazo ?? DateTime.MaxValue).ThenBy(l => l.ClienteNome)
            .ToList();
        var porTipo = linhas.GroupBy(l => l.TipoNome).Select(g => new { Tipo = g.Key, Quantidade = g.Sum(l => l.Quantidade) }).OrderBy(t => t.Tipo).ToList();
        return Ok(new
        {
            linhas,
            porTipo,
            totalCascos = linhas.Sum(l => l.Quantidade),
            totalGarantia = linhas.Sum(l => l.Garantia),
            atrasados = linhas.Count(l => l.Atrasado),
        });
    }

    // Últimos lançamentos (padrão: 60 dias), de um cliente ou de todos.
    [HttpGet("movimentos")]
    public async Task<IActionResult> Movimentos(int empresaId, [FromQuery] int? clienteId = null, [FromQuery] int dias = 60)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        if (empresa is null)
            return Forbid();
        var desde = DateTime.UtcNow.AddDays(-Math.Clamp(dias, 1, 366));
        var linhas = await Context.MovimentosCasco.AsNoTracking()
            .Where(m => m.Data >= desde && (clienteId == null || m.ClienteId == clienteId))
            .OrderByDescending(m => m.Data).ThenByDescending(m => m.Id)
            .Take(200)
            .Select(m => new { m.Id, m.Data, m.Tipo, m.Quantidade, m.Garantia, m.FormaGarantia, m.PrazoDevolucao, m.Observacao, m.ClienteId, ClienteNome = m.Cliente.Nome, TipoNome = m.TipoCasco.Nome })
            .ToListAsync();
        return Ok(linhas);
    }

    // Clientes para escolher no lançamento (nome e telefone), sem depender da tela de Clientes estar ligada.
    [HttpGet("clientes")]
    public async Task<IActionResult> Clientes(int empresaId)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        if (empresa is null)
            return Forbid();
        var lista = await Context.Clientes.AsNoTracking().Where(c => c.Ativo).OrderBy(c => c.Nome)
            .Select(c => new { c.Id, c.Nome, c.Telefone }).Take(2000).ToListAsync();
        return Ok(lista);
    }

    private async Task<IActionResult?> JaLancadoAsync(int empresaId, string? chave)
    {
        if (!ChaveValida(chave)) return null;
        var feito = await Context.MovimentosCasco.AsNoTracking()
            .Where(m => m.EmpresaId == empresaId && m.ChaveEnvio == chave)
            .Select(m => new { m.Id, m.Quantidade, m.Garantia })
            .FirstOrDefaultAsync();
        return feito is null ? null : Ok(new { feito.Id, feito.Quantidade, feito.Garantia, repetido = true });
    }

    private async Task<int> SaldoAsync(int clienteId, int tipoId) =>
        await Context.MovimentosCasco.Where(m => m.ClienteId == clienteId && m.TipoCascoId == tipoId).SumAsync(m => (int?)m.Quantidade) ?? 0;

    private async Task<decimal> GarantiaRetidaAsync(int clienteId, int tipoId) =>
        await Context.MovimentosCasco.Where(m => m.ClienteId == clienteId && m.TipoCascoId == tipoId).SumAsync(m => (decimal?)m.Garantia) ?? 0;

    // Cliente levou casco cheio sem deixar o vazio: entra no caderno. Com garantia em dinheiro e caixa aberto,
    // o dinheiro entra na gaveta do caixa, para o fechamento bater.
    [HttpPost("levou")]
    public async Task<IActionResult> Levou(int empresaId, LevouCascoRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        if (empresa is null)
            return Forbid();
        if (request.Quantidade < 1 || request.Quantidade > QuantidadeMaxima)
            return BadRequest(new { mensagem = "Informe quantos cascos o cliente levou." });
        if (request.PrazoDias is { } dias && (dias < 0 || dias > PrazoMaximoDias))
            return BadRequest(new { mensagem = $"O prazo pode ser de até {PrazoMaximoDias} dias." });
        var forma = Forma(request.FormaGarantia);
        if (request.CobrouGarantia && forma is null)
            return BadRequest(new { mensagem = "Diga se a garantia foi paga em dinheiro ou no Pix." });
        if (await JaLancadoAsync(empresa.Value, request.Chave) is { } repetido)
            return repetido;

        var tipo = await Context.TiposCasco.FirstOrDefaultAsync(t => t.Id == request.TipoCascoId && t.EmpresaId == empresa.Value && t.Ativo);
        if (tipo is null)
            return NotFound(new { mensagem = "Escolha o tipo de casco." });

        Cliente? cliente;
        if (request.ClienteId > 0)
        {
            cliente = await Context.Clientes.FirstOrDefaultAsync(c => c.Id == request.ClienteId && c.EmpresaId == empresa.Value && c.Ativo);
            if (cliente is null)
                return NotFound(new { mensagem = "Cliente não encontrado." });
        }
        else
        {
            if (Campos.NomeDePessoa(request.NomeClienteNovo, "o nome do cliente") is { } erroNome)
                return BadRequest(new { mensagem = erroNome });
            if (Campos.TelefoneOpcional(request.TelefoneClienteNovo) is { } erroTelefone)
                return BadRequest(new { mensagem = erroTelefone });
            cliente = new Cliente
            {
                EmpresaId = empresa.Value,
                Nome = Campos.Limpar(request.NomeClienteNovo),
                Telefone = string.IsNullOrWhiteSpace(request.TelefoneClienteNovo) ? null : request.TelefoneClienteNovo.Trim(),
            };
            Context.Clientes.Add(cliente);
        }

        var garantia = request.CobrouGarantia ? decimal.Round(tipo.ValorGarantia * request.Quantidade, 2) : 0;
        var caixa = garantia > 0 && forma == "dinheiro" ? await CaixaUtil.AbertoAsync(Context, empresa.Value) : null;
        var mov = new MovimentoCasco
        {
            EmpresaId = empresa.Value,
            TipoCascoId = tipo.Id,
            Cliente = cliente,
            Tipo = TiposMovimentoCasco.Levou,
            Quantidade = request.Quantidade,
            Garantia = garantia,
            FormaGarantia = garantia > 0 ? forma : null,
            PrazoDevolucao = request.PrazoDias is > 0 ? DateTime.UtcNow.Date.AddDays(request.PrazoDias.Value + 1).AddHours(2) : null,
            Observacao = Limpo(request.Observacao, MovimentoCasco.MaxObservacao),
            UsuarioId = UsuarioId,
            ChaveEnvio = ChaveValida(request.Chave) ? request.Chave : null,
        };
        Context.MovimentosCasco.Add(mov);
        if (caixa is not null)
            Context.MovimentosCaixa.Add(new MovimentoCaixa
            {
                EmpresaId = empresa.Value,
                CaixaId = caixa.Id,
                Tipo = TipoMovimentoCaixa.Suprimento,
                Valor = garantia,
                Descricao = Texto($"Garantia de {request.Quantidade} {tipo.Nome} - {cliente.Nome}"),
                Usuario = QuemFez,
            });
        try
        {
            await Context.SaveChangesAsync();
        }
        catch (DbUpdateException) when (mov.ChaveEnvio is not null)
        {
            Context.ChangeTracker.Clear();
            return await JaLancadoAsync(empresa.Value, request.Chave) ?? Conflict(new { mensagem = "Esse lançamento já foi feito." });
        }
        return Ok(new
        {
            mov.Id,
            mov.ClienteId,
            mov.Quantidade,
            mov.Garantia,
            Pendente = await SaldoAsync(mov.ClienteId, tipo.Id),
            EntrouNoCaixa = caixa is not null,
            CaixaFechado = garantia > 0 && forma == "dinheiro" && caixa is null,
        });
    }

    // Cliente devolveu casco vazio: baixa do caderno. Não deixa devolver mais do que ele levou.
    // Devolver a garantia em dinheiro tira da gaveta do caixa aberto (e precisa ter o dinheiro lá).
    [HttpPost("devolveu")]
    public async Task<IActionResult> Devolveu(int empresaId, DevolveuCascoRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Deposito);
        if (empresa is null)
            return Forbid();
        if (request.Quantidade < 1 || request.Quantidade > QuantidadeMaxima)
            return BadRequest(new { mensagem = "Informe quantos cascos o cliente devolveu." });
        if (await JaLancadoAsync(empresa.Value, request.Chave) is { } repetido)
            return repetido;
        var tipo = await Context.TiposCasco.FirstOrDefaultAsync(t => t.Id == request.TipoCascoId && t.EmpresaId == empresa.Value);
        if (tipo is null)
            return NotFound(new { mensagem = "Escolha o tipo de casco." });
        var cliente = await Context.Clientes.FirstOrDefaultAsync(c => c.Id == request.ClienteId && c.EmpresaId == empresa.Value);
        if (cliente is null)
            return NotFound(new { mensagem = "Cliente não encontrado." });

        var saldo = await SaldoAsync(cliente.Id, tipo.Id);
        if (request.Quantidade > saldo)
            return Conflict(new { mensagem = saldo == 0 ? $"{cliente.Nome} não está com nenhum {tipo.Nome}." : $"{cliente.Nome} está com só {saldo} {tipo.Nome}.", pendente = saldo });

        decimal devolver = 0;
        string? forma = null;
        if (request.DevolverGarantia)
        {
            forma = Forma(request.FormaGarantia);
            if (forma is null)
                return BadRequest(new { mensagem = "Diga se a garantia volta em dinheiro ou no Pix." });
            var retida = await GarantiaRetidaAsync(cliente.Id, tipo.Id);
            // Devolve a parte da garantia que corresponde aos cascos que voltaram (o que ficou retido, dividido pelos que faltavam).
            devolver = request.Quantidade == saldo ? retida : decimal.Round(retida / saldo * request.Quantidade, 2);
            devolver = Math.Max(0, devolver);
        }

        Caixa? caixa = null;
        if (devolver > 0 && forma == "dinheiro")
        {
            caixa = await CaixaUtil.AbertoAsync(Context, empresa.Value);
            if (caixa is null)
                return CaixaUtil.RespostaCaixaFechado();
            var resumo = await CaixaUtil.ResumoAsync(Context, caixa);
            if (devolver > resumo.DinheiroEsperado)
                return BadRequest(new { mensagem = $"Só tem R$ {Campos.Reais(resumo.DinheiroEsperado)} em dinheiro no caixa para devolver R$ {Campos.Reais(devolver)}." });
        }

        var mov = new MovimentoCasco
        {
            EmpresaId = empresa.Value,
            TipoCascoId = tipo.Id,
            ClienteId = cliente.Id,
            Tipo = TiposMovimentoCasco.Devolveu,
            Quantidade = -request.Quantidade,
            Garantia = -devolver,
            FormaGarantia = devolver > 0 ? forma : null,
            Observacao = Limpo(request.Observacao, MovimentoCasco.MaxObservacao),
            UsuarioId = UsuarioId,
            ChaveEnvio = ChaveValida(request.Chave) ? request.Chave : null,
        };
        Context.MovimentosCasco.Add(mov);
        if (caixa is not null)
            Context.MovimentosCaixa.Add(new MovimentoCaixa
            {
                EmpresaId = empresa.Value,
                CaixaId = caixa.Id,
                Tipo = TipoMovimentoCaixa.Sangria,
                Valor = devolver,
                Descricao = Texto($"Garantia devolvida: {request.Quantidade} {tipo.Nome} - {cliente.Nome}"),
                Usuario = QuemFez,
            });
        try
        {
            await Context.SaveChangesAsync();
        }
        catch (DbUpdateException) when (mov.ChaveEnvio is not null)
        {
            Context.ChangeTracker.Clear();
            return await JaLancadoAsync(empresa.Value, request.Chave) ?? Conflict(new { mensagem = "Esse lançamento já foi feito." });
        }
        return Ok(new { mov.Id, mov.ClienteId, Quantidade = request.Quantidade, GarantiaDevolvida = devolver, Pendente = saldo - request.Quantidade, SaiuDoCaixa = caixa is not null });
    }

    private static string Texto(string t) => t.Length <= MovimentoCaixa.MaxDescricao ? t : t[..MovimentoCaixa.MaxDescricao];
}
