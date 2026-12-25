using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Pix;

public record LinkDePagamentoRequest(decimal Valor, string? Referencia);

// A loja pede um link de pagamento com o valor para mandar no WhatsApp do cliente.
// Qualquer pessoa da loja pode pedir (quem atende no balcão manda o Pix), igual a mostrar o QR Code na tela.
[ApiController]
[Route("api/empresas/{empresaId:int}/pix/link")]
[Authorize]
public class LinkDePagamentoController : TenantControllerBase
{
    private readonly IConfiguration _configuracao;

    public LinkDePagamentoController(AppDbContext context, IConfiguration configuracao) : base(context)
    {
        _configuracao = configuracao;
    }

    [HttpPost]
    public async Task<IActionResult> Criar(int empresaId, LinkDePagamentoRequest request)
    {
        var autorizada = await ObterEmpresaAutorizadaAsync(empresaId);
        if (autorizada is null)
            return Forbid();
        if (request.Valor <= 0 || request.Valor > LinkDePagamento.ValorMaximo)
            return BadRequest(new { mensagem = "O valor do Pix precisa ser maior que zero." });
        if (await PixDaLoja.ObterAsync(Context, autorizada.Value) is null)
            return BadRequest(new { mensagem = "Cadastre a chave Pix da loja em Configurações para mandar o link de pagamento." });

        var agora = DateTime.UtcNow;
        var codigo = LinkDePagamento.Gerar(autorizada.Value, request.Valor, request.Referencia, _configuracao["Jwt:Key"]!, agora);
        return Ok(new { codigo, valor = Math.Round(request.Valor, 2), validoAte = agora + LinkDePagamento.Validade });
    }
}

// Página pública do link de pagamento: abre sem login, pelo link que a loja mandou no WhatsApp.
// Mostra só o nome da loja, o valor e o Pix. Nada do cliente, da venda ou de outras vendas.
[ApiController]
[Route("api/publico/pagar")]
[AllowAnonymous]
public class PagarPublicoController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IConfiguration _configuracao;

    public PagarPublicoController(AppDbContext context, IConfiguration configuracao)
    {
        _context = context;
        _configuracao = configuracao;
    }

    [HttpGet("{codigo}")]
    [EnableRateLimiting("publico-leitura")]
    public async Task<IActionResult> Ver(string codigo)
    {
        Response.Headers.CacheControl = "no-store";
        var dados = LinkDePagamento.Ler(codigo, _configuracao["Jwt:Key"]!);
        if (dados is null)
            return NotFound(new { mensagem = "Este link de pagamento não vale. Peça um novo para a loja." });

        var loja = await _context.Empresas.AsNoTracking()
            .Where(e => e.Id == dados.EmpresaId && !e.Bloqueada)
            .Select(e => new { e.Nome, e.WhatsApp })
            .FirstOrDefaultAsync();
        if (loja is null)
            return NotFound(new { mensagem = "Este link de pagamento não vale. Peça um novo para a loja." });

        if (dados.ExpiraEm < DateTime.UtcNow)
            return Ok(new { loja, valor = dados.Valor, vencido = true });

        var pix = await PixDaLoja.ObterAsync(_context, dados.EmpresaId);
        if (pix is null)
            return Ok(new { loja, valor = dados.Valor, vencido = false, pix = (object?)null });

        return Ok(new
        {
            loja,
            valor = dados.Valor,
            vencido = false,
            pix = new { copiaECola = PixDaLoja.Gerar(pix, dados.Valor, dados.Referencia), recebedor = pix.NomeRecebedor },
        });
    }
}
