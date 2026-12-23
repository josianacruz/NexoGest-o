using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using NexoGestao.Api.Data;
using NexoGestao.Api.Shared;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;

namespace NexoGestao.Api.Auth;

public record CodigoRequest(string Codigo);

// Tela "Segurança da conta" (/seguranca): ligar e desligar o app autenticador e gerar códigos de recuperação.
// Obrigatório para a administradora (sem ele, a conta dela não abre as outras lojas); opcional para as donas.
// Fica fora de /api/auth para o site renovar a sessão sozinho se o login curto vencer no meio.
[ApiController]
[Route("api/conta/seguranca")]
[Authorize]
[EnableRateLimiting("autenticacao")]
public class SegurancaDaContaController : ControllerBase
{
    private readonly UserManager<IdentityUser> _usuarios;
    private readonly IConfiguration _configuracao;
    private readonly AppDbContext _context;

    public SegurancaDaContaController(UserManager<IdentityUser> usuarios, IConfiguration configuracao, AppDbContext context)
    {
        _usuarios = usuarios;
        _configuracao = configuracao;
        _context = context;
    }

    private async Task<IdentityUser?> UsuarioAsync()
    {
        var id = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub);
        return id is null ? null : await _usuarios.FindByIdAsync(id);
    }

    private AuthController Sessoes() => new(_usuarios, _configuracao, _context) { ControllerContext = ControllerContext };

    private Task<string?> Token(IdentityUser u, string nome) => _usuarios.GetAuthenticationTokenAsync(u, SegundaEtapa.Provedor, nome);

    [HttpGet]
    public async Task<IActionResult> Situacao()
    {
        var u = await UsuarioAsync();
        if (u is null)
            return Unauthorized();
        return Ok(new
        {
            autenticadorLigado = u.TwoFactorEnabled,
            codigosDeRecuperacaoRestantes = u.TwoFactorEnabled ? SegundaEtapa.QuantosRestam(await Token(u, SegundaEtapa.NomeRecuperacao)) : 0,
            emailConfirmado = u.EmailConfirmed,
            email = u.Email,
            ehAdministradora = AdminMaster.EstaNaLista(u.Email, _configuracao),
            administradoraLiberada = AdminMaster.Eh(User, _configuracao),
        });
    }

    // Passo 1: cria uma chave nova (ainda desligada) e devolve o link que abre o app autenticador e a chave para digitar.
    [HttpPost("autenticador/iniciar")]
    public async Task<IActionResult> Iniciar()
    {
        var u = await UsuarioAsync();
        if (u is null)
            return Unauthorized();
        if (u.TwoFactorEnabled)
            return Conflict(new { mensagem = "O app autenticador já está ligado nesta conta." });
        var chave = SegundaEtapa.NovaChaveDoApp();
        await _usuarios.SetAuthenticationTokenAsync(u, SegundaEtapa.Provedor, SegundaEtapa.NomeChaveAppPendente, chave);
        return Ok(new
        {
            chave = SegundaEtapa.ChaveEmGrupos(chave),
            link = SegundaEtapa.EnderecoParaOApp(chave, u.Email ?? "conta"),
        });
    }

    // Passo 2: a pessoa digita o código que o app mostrou. Certo: liga, encerra as outras sessões, devolve uma sessão
    // nova (já com a marca do app) e os 10 códigos de recuperação, que aparecem uma vez só.
    [HttpPost("autenticador/ativar")]
    public async Task<IActionResult> Ativar(CodigoRequest request)
    {
        var u = await UsuarioAsync();
        if (u is null)
            return Unauthorized();
        if (u.TwoFactorEnabled)
            return Conflict(new { mensagem = "O app autenticador já está ligado nesta conta." });
        var pendente = await Token(u, SegundaEtapa.NomeChaveAppPendente);
        if (string.IsNullOrEmpty(pendente))
            return BadRequest(new { mensagem = "Comece de novo: toque em Ligar o app autenticador." });
        var agora = DateTime.UtcNow;
        var passo = SegundaEtapa.ConferirCodigoDoApp(pendente, request.Codigo, agora, 0);
        if (passo is null)
            return BadRequest(new { mensagem = "Código errado. Confira se a hora do celular está certa e digite o código que aparece agora no app." });

        await _usuarios.SetAuthenticationTokenAsync(u, SegundaEtapa.Provedor, SegundaEtapa.NomeChaveApp, pendente);
        await _usuarios.RemoveAuthenticationTokenAsync(u, SegundaEtapa.Provedor, SegundaEtapa.NomeChaveAppPendente);
        await _usuarios.SetAuthenticationTokenAsync(u, SegundaEtapa.Provedor, SegundaEtapa.NomeUltimoPasso, passo.Value.ToString());
        var codigos = SegundaEtapa.NovosCodigosDeRecuperacao();
        await _usuarios.SetAuthenticationTokenAsync(u, SegundaEtapa.Provedor, SegundaEtapa.NomeRecuperacao, SegundaEtapa.GuardarRecuperacao(codigos));
        await _usuarios.SetTwoFactorEnabledAsync(u, true);

        var sessoes = Sessoes();
        await sessoes.EncerrarTodasAsSessoesAsync(u.Id, agora);
        return Ok(new
        {
            codigosDeRecuperacao = codigos,
            token = sessoes.GerarToken(u),
            refreshToken = await sessoes.CriarRefreshTokenAsync(u.Id),
            // Ligar o app troca o carimbo de segurança; este aparelho continua lembrado com um selo novo.
            aparelho = SegundaEtapa.GerarSeloDoAparelho(u.Id, u.SecurityStamp, _configuracao["Jwt:Key"]!, agora),
        });
    }

    // Códigos de recuperação novos (os antigos deixam de valer). Pede o código do app.
    [HttpPost("codigos-de-recuperacao")]
    public async Task<IActionResult> NovosCodigos(CodigoRequest request)
    {
        var u = await UsuarioAsync();
        if (u is null)
            return Unauthorized();
        if (!u.TwoFactorEnabled)
            return BadRequest(new { mensagem = "Ligue o app autenticador primeiro." });
        if (SegundaEtapa.PareceCodigoDeRecuperacao(request.Codigo) || !await AuthController.ConferirCodigoDoAppOuRecuperacaoAsync(_usuarios, u, request.Codigo, DateTime.UtcNow))
            return BadRequest(new { mensagem = "Digite o código de 6 números que aparece agora no app autenticador." });
        var codigos = SegundaEtapa.NovosCodigosDeRecuperacao();
        await _usuarios.SetAuthenticationTokenAsync(u, SegundaEtapa.Provedor, SegundaEtapa.NomeRecuperacao, SegundaEtapa.GuardarRecuperacao(codigos));
        return Ok(new { codigosDeRecuperacao = codigos });
    }

    // Desligar: pede o código do app ou um de recuperação. A administradora perde o acesso às outras lojas até ligar de novo.
    [HttpPost("autenticador/desligar")]
    public async Task<IActionResult> Desligar(CodigoRequest request)
    {
        var u = await UsuarioAsync();
        if (u is null)
            return Unauthorized();
        if (!u.TwoFactorEnabled)
            return Ok(new { mensagem = "O app autenticador já está desligado." });
        if (!await AuthController.ConferirCodigoDoAppOuRecuperacaoAsync(_usuarios, u, request.Codigo, DateTime.UtcNow))
            return BadRequest(new { mensagem = "Código errado. Use o código do app ou um código de recuperação." });
        await _usuarios.SetTwoFactorEnabledAsync(u, false);
        foreach (var nome in new[] { SegundaEtapa.NomeChaveApp, SegundaEtapa.NomeRecuperacao, SegundaEtapa.NomeUltimoPasso })
            await _usuarios.RemoveAuthenticationTokenAsync(u, SegundaEtapa.Provedor, nome);
        var sessoes = Sessoes();
        await sessoes.EncerrarTodasAsSessoesAsync(u.Id, DateTime.UtcNow);
        return Ok(new
        {
            token = sessoes.GerarToken(u),
            refreshToken = await sessoes.CriarRefreshTokenAsync(u.Id),
            aparelho = SegundaEtapa.GerarSeloDoAparelho(u.Id, u.SecurityStamp, _configuracao["Jwt:Key"]!, DateTime.UtcNow),
        });
    }

    // "Esquecer meus aparelhos": todo aparelho lembrado volta a pedir código na próxima entrada, e as outras sessões
    // abertas são encerradas. Este aparelho continua lembrado (recebe um selo novo) e segue logado.
    [HttpPost("esquecer-aparelhos")]
    public async Task<IActionResult> EsquecerAparelhos()
    {
        var u = await UsuarioAsync();
        if (u is null)
            return Unauthorized();
        await _usuarios.UpdateSecurityStampAsync(u);
        var agora = DateTime.UtcNow;
        var sessoes = Sessoes();
        await sessoes.EncerrarTodasAsSessoesAsync(u.Id, agora);
        return Ok(new
        {
            token = sessoes.GerarToken(u),
            refreshToken = await sessoes.CriarRefreshTokenAsync(u.Id),
            aparelho = SegundaEtapa.GerarSeloDoAparelho(u.Id, u.SecurityStamp, _configuracao["Jwt:Key"]!, agora),
        });
    }
}
