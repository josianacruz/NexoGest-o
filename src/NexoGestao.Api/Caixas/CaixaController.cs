using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Caixas;

public record AbrirCaixaRequest(decimal ValorAbertura, string? Observacao = null);
public record MovimentoCaixaRequest(string Tipo, decimal Valor, string? Descricao);
public record FecharCaixaRequest(decimal ValorContado, string? Observacao = null);
public record ConfiguracaoCaixaRequest(bool ExigirCaixaAberto);

// Controle de caixa: abrir com o troco, sangria e suprimento, fechar com o dinheiro contado e ver o histórico.
// Vale para todo tipo de negócio que recebe no balcão (loja, lanchonete, bar, salão no "Fechar conta").
[ApiController]
[Route("api/empresas/{empresaId:int}/caixa")]
[Authorize]
public class CaixaController : TenantControllerBase
{
    private const decimal ValorMaximo = 1_000_000m;

    public CaixaController(AppDbContext context) : base(context) { }

    private string? QuemFez =>
        User.FindFirstValue(ClaimTypes.Email) ?? User.FindFirstValue(JwtRegisteredClaimNames.Email);

    private static string? Limpar(string? texto, int max)
    {
        if (string.IsNullOrWhiteSpace(texto))
            return null;
        var t = texto.Trim();
        return t.Length > max ? t[..max] : t;
    }

    private async Task<bool> PodeConfigurarAsync(int empresaId) =>
        EhAdminMaster || await Context.MembrosEmpresa.AnyAsync(m => m.EmpresaId == empresaId && m.UsuarioId == UsuarioId && m.Papel == PapelUsuario.Dono);

    private async Task<object> DetalheAsync(Caixa caixa, bool comVendas)
    {
        var resumo = await CaixaUtil.ResumoAsync(Context, caixa);
        var movimentos = await Context.MovimentosCaixa
            .Where(m => m.CaixaId == caixa.Id)
            .OrderByDescending(m => m.Data)
            .Select(m => new { m.Id, Tipo = m.Tipo.ToString(), m.Valor, m.Descricao, m.Usuario, m.Data })
            .ToListAsync();
        object? vendas = null;
        if (comVendas)
        {
            vendas = await Context.Vendas
                .Where(v => v.CaixaId == caixa.Id && !v.Cancelada)
                .OrderByDescending(v => v.Data)
                .Take(100)
                .Select(v => new { v.Id, v.Data, v.Total, v.FormaPagamento, ClienteNome = v.Cliente != null ? v.Cliente.Nome : null, v.ServicoNome })
                .ToListAsync();
        }
        var esperado = caixa.FechadoEm is null ? resumo.DinheiroEsperado : caixa.DinheiroEsperado ?? resumo.DinheiroEsperado;
        return new
        {
            caixa.Id,
            Aberto = caixa.FechadoEm is null,
            caixa.AbertoEm,
            caixa.AbertoPor,
            caixa.ValorAbertura,
            caixa.ObservacaoAbertura,
            caixa.FechadoEm,
            caixa.FechadoPor,
            caixa.ValorContado,
            DinheiroEsperado = esperado,
            Diferenca = caixa.ValorContado is null ? (decimal?)null : caixa.ValorContado.Value - esperado,
            caixa.ObservacaoFechamento,
            Resumo = resumo,
            Movimentos = movimentos,
            Vendas = vendas,
        };
    }

    [HttpGet]
    public async Task<IActionResult> Atual(int empresaId)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId);
        if (empresa is null)
            return Forbid();

        var exige = await Context.Empresas.Where(e => e.Id == empresa.Value).Select(e => e.ExigirCaixaAberto).FirstAsync();
        var aberto = await CaixaUtil.AbertoAsync(Context, empresa.Value);
        return Ok(new
        {
            ExigirCaixaAberto = exige,
            PodeConfigurar = await PodeConfigurarAsync(empresa.Value),
            Aberto = aberto is null ? null : await DetalheAsync(aberto, comVendas: true),
        });
    }

    [HttpPost("abrir")]
    public async Task<IActionResult> Abrir(int empresaId, AbrirCaixaRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId);
        if (empresa is null)
            return Forbid();
        if (request.ValorAbertura < 0 || request.ValorAbertura > ValorMaximo)
            return BadRequest(new { mensagem = "Informe um valor de abertura válido (pode ser zero)." });
        if (await CaixaUtil.AbertoAsync(Context, empresa.Value) is not null)
            return Conflict(new { mensagem = "O caixa já está aberto." });

        var caixa = new Caixa
        {
            EmpresaId = empresa.Value,
            ValorAbertura = decimal.Round(request.ValorAbertura, 2),
            ObservacaoAbertura = Limpar(request.Observacao, Caixa.MaxObservacao),
            AbertoPor = QuemFez,
        };
        Context.Caixas.Add(caixa);
        try
        {
            await Context.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            // Duas pessoas abrindo ao mesmo tempo: o índice único deixa só uma.
            return Conflict(new { mensagem = "O caixa já está aberto." });
        }
        return Ok(await DetalheAsync(caixa, comVendas: true));
    }

    [HttpPost("movimentos")]
    public async Task<IActionResult> Movimentar(int empresaId, MovimentoCaixaRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId);
        if (empresa is null)
            return Forbid();

        TipoMovimentoCaixa tipo;
        switch ((request.Tipo ?? "").Trim().ToLowerInvariant())
        {
            case "sangria": case "saida": tipo = TipoMovimentoCaixa.Sangria; break;
            case "suprimento": case "entrada": tipo = TipoMovimentoCaixa.Suprimento; break;
            default: return BadRequest(new { mensagem = "Escolha se é entrada ou saída de dinheiro." });
        }
        if (request.Valor <= 0 || request.Valor > ValorMaximo)
            return BadRequest(new { mensagem = "Informe um valor maior que zero." });
        var descricao = Limpar(request.Descricao, MovimentoCaixa.MaxDescricao);
        if (descricao is null)
            return BadRequest(new { mensagem = "Escreva o motivo (ex.: troco, pagamento do fornecedor)." });

        var caixa = await CaixaUtil.AbertoAsync(Context, empresa.Value);
        if (caixa is null)
            return CaixaUtil.RespostaCaixaFechado();

        var valor = decimal.Round(request.Valor, 2);
        if (tipo == TipoMovimentoCaixa.Sangria)
        {
            var resumo = await CaixaUtil.ResumoAsync(Context, caixa);
            if (valor > resumo.DinheiroEsperado)
                return BadRequest(new { mensagem = $"Só tem R$ {Campos.Reais(resumo.DinheiroEsperado)} em dinheiro no caixa.", dinheiroNoCaixa = resumo.DinheiroEsperado });
        }

        Context.MovimentosCaixa.Add(new MovimentoCaixa
        {
            EmpresaId = empresa.Value,
            CaixaId = caixa.Id,
            Tipo = tipo,
            Valor = valor,
            Descricao = descricao,
            Usuario = QuemFez,
        });
        await Context.SaveChangesAsync();
        return Ok(await DetalheAsync(caixa, comVendas: true));
    }

    [HttpPost("fechar")]
    public async Task<IActionResult> Fechar(int empresaId, FecharCaixaRequest request)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId);
        if (empresa is null)
            return Forbid();
        if (request.ValorContado < 0 || request.ValorContado > ValorMaximo)
            return BadRequest(new { mensagem = "Informe quanto tem de dinheiro na gaveta (pode ser zero)." });

        var caixa = await Context.Caixas.FirstOrDefaultAsync(c => c.EmpresaId == empresa.Value && c.FechadoEm == null);
        if (caixa is null)
            return Conflict(new { mensagem = "O caixa já está fechado." });

        var resumo = await CaixaUtil.ResumoAsync(Context, caixa);
        caixa.FechadoEm = DateTime.UtcNow;
        caixa.FechadoPor = QuemFez;
        caixa.ValorContado = decimal.Round(request.ValorContado, 2);
        caixa.DinheiroEsperado = resumo.DinheiroEsperado;
        caixa.ObservacaoFechamento = Limpar(request.Observacao, Caixa.MaxObservacao);
        try
        {
            await Context.SaveChangesAsync();
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(new { mensagem = "O caixa já está fechado." });
        }
        return Ok(await DetalheAsync(caixa, comVendas: false));
    }

    [HttpGet("historico")]
    public async Task<IActionResult> Historico(int empresaId)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId);
        if (empresa is null)
            return Forbid();

        var caixas = await Context.Caixas
            .OrderByDescending(c => c.AbertoEm)
            .Take(60)
            .ToListAsync();
        var lista = new List<object>();
        foreach (var c in caixas)
        {
            var r = await CaixaUtil.ResumoAsync(Context, c);
            var esperado = c.FechadoEm is null ? r.DinheiroEsperado : c.DinheiroEsperado ?? r.DinheiroEsperado;
            lista.Add(new
            {
                c.Id,
                Aberto = c.FechadoEm is null,
                c.AbertoEm,
                c.FechadoEm,
                c.AbertoPor,
                c.FechadoPor,
                c.ValorAbertura,
                r.QuantidadeVendas,
                r.TotalVendas,
                r.TotalRecebido,
                DinheiroEsperado = esperado,
                c.ValorContado,
                Diferenca = c.ValorContado is null ? (decimal?)null : c.ValorContado.Value - esperado,
            });
        }
        return Ok(lista);
    }

    [HttpGet("{caixaId:int}")]
    public async Task<IActionResult> Detalhe(int empresaId, int caixaId)
    {
        var empresa = await ObterEmpresaAutorizadaAsync(empresaId);
        if (empresa is null)
            return Forbid();
        var caixa = await Context.Caixas.FirstOrDefaultAsync(c => c.Id == caixaId);
        if (caixa is null)
            return NotFound(new { mensagem = "Caixa não encontrado." });
        return Ok(await DetalheAsync(caixa, comVendas: true));
    }

    [HttpPut("configuracao")]
    public async Task<IActionResult> Configurar(int empresaId, ConfiguracaoCaixaRequest request)
    {
        var empresa = await ObterEmpresaDonoAsync(empresaId);
        if (empresa is null)
            return Forbid();
        var e = await Context.Empresas.FirstAsync(x => x.Id == empresa.Value);
        e.ExigirCaixaAberto = request.ExigirCaixaAberto;
        await Context.SaveChangesAsync();
        return Ok(new { e.ExigirCaixaAberto });
    }
}
