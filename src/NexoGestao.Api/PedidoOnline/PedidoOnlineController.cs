using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.PedidoOnline;

public record ConfigPedidoOnlineRequest(
    bool Ativo,
    bool AceitaNoLocal,
    bool AceitaRetirar,
    bool AceitaEntrega,
    string? Aviso,
    TipoChavePix? TipoChavePix,
    string? ChavePix,
    string? NomeRecebedor,
    string? CidadeRecebedor);

// A dona liga o pedido pelo site e cadastra a chave Pix da loja. Só a dona (a chave Pix decide para onde vai o dinheiro).
[ApiController]
[Route("api/empresas/{empresaId:int}/pedido-online")]
[Authorize]
public class PedidoOnlineController : TenantControllerBase
{
    public PedidoOnlineController(AppDbContext context) : base(context) { }

    [HttpGet]
    public async Task<IActionResult> Obter(int empresaId)
    {
        var autorizada = await ObterEmpresaDonoAsync(empresaId, Modulo.Comandas);
        if (autorizada is null)
            return Forbid();
        var config = await Context.ConfiguracoesPedidoOnline.AsNoTracking().FirstOrDefaultAsync(c => c.EmpresaId == autorizada.Value)
                     ?? new ConfiguracaoPedidoOnline { EmpresaId = autorizada.Value };
        return Ok(Resposta(config));
    }

    [HttpPut]
    public async Task<IActionResult> Salvar(int empresaId, ConfigPedidoOnlineRequest request)
    {
        var autorizada = await ObterEmpresaDonoAsync(empresaId, Modulo.Comandas);
        if (autorizada is null)
            return Forbid();
        var empresa = await Context.Empresas.FirstAsync(e => e.Id == autorizada.Value);
        if (empresa.TipoNegocio == TipoNegocio.Beleza)
            return BadRequest(new { mensagem = "No salão o pedido pelo celular fica na página de agendar." });
        if (request.Ativo && !(request.AceitaNoLocal || request.AceitaRetirar || request.AceitaEntrega))
            return BadRequest(new { mensagem = "Escolha pelo menos um jeito de o cliente receber o pedido." });

        string? chave = null, nome = null, cidade = null;
        var querPix = !string.IsNullOrWhiteSpace(request.ChavePix);
        if (querPix)
        {
            if (request.TipoChavePix is null || !Enum.IsDefined(request.TipoChavePix.Value))
                return BadRequest(new { mensagem = "Escolha o tipo da chave Pix." });
            chave = PixCopiaECola.NormalizarChave(request.TipoChavePix.Value, request.ChavePix);
            if (chave is null)
                return BadRequest(new { mensagem = "Essa chave Pix não parece certa para o tipo escolhido. Confira os números." });
            nome = PixCopiaECola.Limpar(request.NomeRecebedor ?? "", 25);
            cidade = PixCopiaECola.Limpar(request.CidadeRecebedor ?? "", 15);
            if (nome.Length < 2)
                return BadRequest(new { mensagem = "Informe o nome de quem recebe o Pix (como aparece no banco)." });
            if (cidade.Length < 2)
                return BadRequest(new { mensagem = "Informe a cidade da loja." });
        }

        var config = await Context.ConfiguracoesPedidoOnline.FirstOrDefaultAsync(c => c.EmpresaId == autorizada.Value);
        if (config is null)
        {
            config = new ConfiguracaoPedidoOnline { EmpresaId = autorizada.Value };
            Context.ConfiguracoesPedidoOnline.Add(config);
        }
        config.Ativo = request.Ativo;
        config.AceitaNoLocal = request.AceitaNoLocal;
        config.AceitaRetirar = request.AceitaRetirar;
        config.AceitaEntrega = request.AceitaEntrega;
        var aviso = (request.Aviso ?? "").Trim();
        config.Aviso = aviso.Length == 0 ? null : aviso.Length > 200 ? aviso[..200] : aviso;
        config.TipoChavePix = querPix ? request.TipoChavePix : null;
        config.ChavePix = chave;
        config.NomeRecebedor = nome;
        config.CidadeRecebedor = cidade;
        await Context.SaveChangesAsync();
        return Ok(Resposta(config));
    }

    private static object Resposta(ConfiguracaoPedidoOnline c) => new
    {
        c.Ativo,
        c.AceitaNoLocal,
        c.AceitaRetirar,
        c.AceitaEntrega,
        c.Aviso,
        c.TipoChavePix,
        c.ChavePix,
        c.NomeRecebedor,
        c.CidadeRecebedor,
        c.TemPix,
    };
}
