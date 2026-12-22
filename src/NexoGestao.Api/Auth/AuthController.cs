using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;

namespace NexoGestao.Api.Auth;

// Telefone é obrigatório no cadastro: é por ele que a administradora fala com quem acabou de criar conta (aparece na tela
// Administração). Fica no campo de telefone da própria conta (AspNetUsers.PhoneNumber), sem tabela nova.
public record RegisterRequest(string Email, string Senha, string? Telefone = null, string? Nome = null);
public record LoginRequest(string Email, string Senha);
public record RefreshRequest(string RefreshToken);
public record LogoutRequest(string RefreshToken);
public record EsqueciSenhaRequest(string Email);
public record NovaSenhaRequest(string Codigo, string NovaSenha);

[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    private readonly UserManager<IdentityUser> _userManager;
    private readonly IConfiguration _configuration;
    private readonly AppDbContext _context;
    private readonly IEnvioDeEmail? _email;

    public AuthController(UserManager<IdentityUser> userManager, IConfiguration configuration, AppDbContext context, IEnvioDeEmail? email = null)
    {
        _userManager = userManager;
        _configuration = configuration;
        _context = context;
        _email = email;
    }

    public const string JaTemCadastro = "Esse e-mail já tem cadastro no NexoGestão. Entre com ele, ou toque em \"Esqueci minha senha\" se não lembrar a senha.";

    // Nome da pessoa (informado no cadastro), guardado como claim da conta: sem coluna nova em AspNetUsers.
    public const string ClaimNome = "nexo_nome";

    [HttpPost("registrar")]
    [Microsoft.AspNetCore.Authorization.AllowAnonymous]
    [EnableRateLimiting("autenticacao")]
    public async Task<IActionResult> Registrar(RegisterRequest request)
    {
        // Proteção do servidor gratuito: depois de N contas (Limites__MaxUsuarios, padrão 100) fecha novos cadastros.
        if (LimitesDoServidor.CadastrosFechados(await _userManager.Users.CountAsync(), _configuration))
        {
            var alerta = HttpContext.RequestServices.GetService<AlertaAdmin>();
            if (alerta is not null)
                _ = alerta.EnviarAsync("Cadastros fechados", "Alguém tentou criar conta, mas o limite de contas foi atingido. Aumente Limites__MaxUsuarios no Render se quiser abrir mais vagas.");
            return StatusCode(StatusCodes.Status403Forbidden, new { mensagem = "Os cadastros estão temporariamente fechados. Tente novamente em alguns dias." });
        }

        var telefone = WhatsAppUtil.Normalizar(request.Telefone);
        if (telefone is null)
            return BadRequest(new { mensagem = "Informe seu telefone com DDD (ex.: 16 99999-9999)." });

        var email = EmailDoCadastro.Limpar(request.Email);
        if (EmailDoCadastro.Validar(email) is { } erroEmail)
            return BadRequest(new { mensagem = erroEmail, campo = "email" });

        if (await _userManager.FindByEmailAsync(email) is not null)
            return Conflict(new { mensagem = JaTemCadastro, campo = "email" });

        // Nome da pessoa: telas antigas não mandam; quando vem, só letras.
        if (!string.IsNullOrWhiteSpace(request.Nome) && Campos.NomeDePessoa(request.Nome, "o seu nome") is { } erroNome)
            return BadRequest(new { mensagem = erroNome, campo = "nome" });
        var nome = string.IsNullOrWhiteSpace(request.Nome) ? null : Campos.Limpar(request.Nome);

        var usuario = new IdentityUser { UserName = email, Email = email, PhoneNumber = telefone };
        var resultado = await _userManager.CreateAsync(usuario, request.Senha);

        if (!resultado.Succeeded)
        {
            // Dois cliques ao mesmo tempo: o segundo chega depois que o primeiro criou a conta.
            if (resultado.Errors.Any(e => e.Code is "DuplicateUserName" or "DuplicateEmail"))
                return Conflict(new { mensagem = JaTemCadastro, campo = "email" });
            return BadRequest(resultado.Errors);
        }

        if (nome is not null)
            await _userManager.AddClaimAsync(usuario, new Claim(ClaimNome, nome));
        await RegistroDeAcessos.GravarAsync(_context, TipoAcesso.ContaCriada, usuario.Id, email, nome);

        return Ok(new { mensagem = "Usuário criado com sucesso." });
    }

    [HttpPost("login")]
    [Microsoft.AspNetCore.Authorization.AllowAnonymous]
    [EnableRateLimiting("autenticacao")]
    public async Task<IActionResult> Login(LoginRequest request)
    {
        var email = EmailDoCadastro.Limpar(request.Email);
        var usuario = email.Length is > 0 and < 256 ? await _userManager.FindByEmailAsync(email) : null;
        if (usuario is null || string.IsNullOrEmpty(request.Senha))
        {
            // E-mail sem conta responde igual a uma conta de verdade (auditoria B5): mesma demora (confere uma senha de
            // mentira) e a mesma trava depois de 8 tentativas. Assim ninguém descobre quem tem conta pela tela de login.
            _userManager.PasswordHasher.VerifyHashedPassword(UsuarioDeMentira, HashDeMentira(_userManager.PasswordHasher), request.Senha ?? "");
            if (TentativasSemConta.Errou(email, DateTime.UtcNow))
                return StatusCode(StatusCodes.Status429TooManyRequests, new { mensagem = MensagemContaTravada });
            return Unauthorized(new { mensagem = "E-mail ou senha inválidos." });
        }

        if (await _userManager.IsLockedOutAsync(usuario))
            return StatusCode(StatusCodes.Status429TooManyRequests, new { mensagem = MensagemContaTravada });

        var senhaValida = await _userManager.CheckPasswordAsync(usuario, request.Senha);
        if (!senhaValida)
        {
            // Conta antiga criada sem a trava ligada: liga agora, para valer também para ela.
            if (!await _userManager.GetLockoutEnabledAsync(usuario))
                await _userManager.SetLockoutEnabledAsync(usuario, true);
            await _userManager.AccessFailedAsync(usuario);
            if (await _userManager.IsLockedOutAsync(usuario))
                return StatusCode(StatusCodes.Status429TooManyRequests, new { mensagem = MensagemContaTravada });
            return Unauthorized(new { mensagem = "E-mail ou senha inválidos." });
        }
        if (await _userManager.GetAccessFailedCountAsync(usuario) > 0)
            await _userManager.ResetAccessFailedCountAsync(usuario);

        var token = GerarToken(usuario);
        var refreshToken = await CriarRefreshTokenAsync(usuario.Id);
        await RegistrarLoginAsync(usuario);
        return Ok(new { token, refreshToken });
    }

    // Troca um refresh token (de longa duração, guardado no aparelho) por um access token novo — é isso que
    // mantém a pessoa logada depois de fechar e abrir o app/navegador, sem pedir email/senha de novo.
    // Rotação: o refresh token usado aqui é invalidado e um novo é devolvido; reusar o antigo nunca mais funciona.
    [HttpPost("refresh")]
    [Microsoft.AspNetCore.Authorization.AllowAnonymous]
    [EnableRateLimiting("autenticacao-renovar")]
    public async Task<IActionResult> Refresh(RefreshRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.RefreshToken))
            return Unauthorized();

        var hash = HashDoToken(request.RefreshToken);
        var registro = await _context.RefreshTokens.FirstOrDefaultAsync(r => r.TokenHash == hash);
        if (registro is not null && SinalDeTokenRoubado(registro, DateTime.UtcNow))
        {
            // Um token já trocado voltou a ser usado: alguém tem uma cópia dele (auditoria M5). Encerra todas as sessões
            // da conta; a dona entra de novo com a senha e o ladrão fica de fora.
            await EncerrarTodasAsSessoesAsync(registro.UsuarioId, DateTime.UtcNow);
            return Unauthorized();
        }
        if (registro is null || registro.RevogadoEm != null || registro.ExpiraEm < DateTime.UtcNow)
            return Unauthorized();

        var usuario = await _userManager.FindByIdAsync(registro.UsuarioId);
        if (usuario is null)
            return Unauthorized();

        var novoRefreshToken = await CriarRefreshTokenAsync(usuario.Id);
        registro.RevogadoEm = DateTime.UtcNow;
        registro.SubstituidoPorHash = HashDoToken(novoRefreshToken);
        await _context.SaveChangesAsync();

        var token = GerarToken(usuario);
        return Ok(new { token, refreshToken = novoRefreshToken });
    }

    // Encerramento explícito ("Sair"): revoga o refresh token no servidor para que ele não possa mais
    // ser usado, mesmo que ainda esteja salvo em algum aparelho.
    [HttpPost("logout")]
    [Microsoft.AspNetCore.Authorization.AllowAnonymous]
    public async Task<IActionResult> Logout(LogoutRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.RefreshToken))
            return Ok();

        var hash = HashDoToken(request.RefreshToken);
        var registro = await _context.RefreshTokens.FirstOrDefaultAsync(r => r.TokenHash == hash);
        if (registro is not null && registro.RevogadoEm is null)
        {
            registro.RevogadoEm = DateTime.UtcNow;
            await _context.SaveChangesAsync();
        }

        return Ok();
    }

    // "Esqueci minha senha": manda por e-mail um link para criar uma senha nova. A resposta é sempre a mesma, exista a
    // conta ou não, para ninguém usar esta tela para descobrir quem tem cadastro. O link aponta só para os endereços
    // do próprio site (lista de CORS), nunca para um endereço que venha no pedido.
    public const int TentativasAntesDeTravar = 8;
    public const int MinutosTravada = 15;
    public const string MensagemContaTravada = "Muitas senhas erradas seguidas nesta conta. Por segurança, espere 15 minutos ou toque em \"Esqueci minha senha\" para criar uma nova.";

    public const string RespostaEsqueci = "Se esse e-mail tiver conta no NexoGestão, mandamos um link para criar uma senha nova. Confira a caixa de entrada e o spam. O link vale 30 minutos.";

    [HttpPost("esqueci-senha")]
    [Microsoft.AspNetCore.Authorization.AllowAnonymous]
    [EnableRateLimiting("autenticacao")]
    public async Task<IActionResult> EsqueciSenha(EsqueciSenhaRequest request)
    {
        if (_email is null || !_email.Configurado)
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { mensagem = "O envio de e-mail ainda não está ligado. Fale com o suporte do NexoGestão para trocar a senha." });

        var email = request.Email?.Trim() ?? "";
        var usuario = email.Length is > 3 and < 256 ? await _userManager.FindByEmailAsync(email) : null;
        if (usuario?.Email is not null)
        {
            var codigo = LinkDeNovaSenha.Gerar(usuario.Id, usuario.SecurityStamp, _configuration["Jwt:Key"]!, DateTime.UtcNow);
            var link = $"{EnderecoDoSite()}/nova-senha?codigo={Uri.EscapeDataString(codigo)}";
            var para = usuario.Email;
            var envio = _email;
            // Em segundo plano: a resposta não pode demorar mais quando a conta existe.
            _ = Task.Run(() => envio.EnviarAsync(
                para,
                "NexoGestão: criar uma senha nova",
                $"Olá!\n\nPara criar uma senha nova no NexoGestão, abra este link (vale 30 minutos):\n{link}\n\nSe não foi você que pediu, ignore este e-mail. Sua senha continua a mesma.",
                $"<p>Olá!</p><p>Para criar uma senha nova no NexoGestão, toque no botão abaixo. O link vale 30 minutos.</p><p><a href=\"{link}\" style=\"display:inline-block;padding:12px 20px;background:#7c3aed;color:#fff;border-radius:12px;text-decoration:none\">Criar senha nova</a></p><p>Se não foi você que pediu, ignore este e-mail. Sua senha continua a mesma.</p>"));
        }

        return Ok(new { mensagem = RespostaEsqueci });
    }

    [HttpPost("nova-senha")]
    [Microsoft.AspNetCore.Authorization.AllowAnonymous]
    [EnableRateLimiting("autenticacao")]
    public async Task<IActionResult> NovaSenha(NovaSenhaRequest request)
    {
        var usuarioId = await LinkDeNovaSenha.ValidarAsync(request.Codigo, _configuration["Jwt:Key"]!, DateTime.UtcNow, async id =>
        {
            var u = await _userManager.FindByIdAsync(id);
            return u is null ? null : u.SecurityStamp ?? "";
        });
        if (usuarioId is null)
            return BadRequest(new { mensagem = "Este link venceu ou já foi usado. Peça um novo em \"Esqueci minha senha\"." });

        var usuario = (await _userManager.FindByIdAsync(usuarioId))!;
        var novaSenha = request.NovaSenha ?? "";
        foreach (var validador in _userManager.PasswordValidators)
        {
            var r = await validador.ValidateAsync(_userManager, usuario, novaSenha);
            if (!r.Succeeded)
                return BadRequest(new { mensagem = RegraDeSenha.Mensagem });
        }

        if (await _userManager.HasPasswordAsync(usuario))
            await _userManager.RemovePasswordAsync(usuario);   // também troca o carimbo: o link deixa de valer
        var resultado = await _userManager.AddPasswordAsync(usuario, novaSenha);
        if (!resultado.Succeeded)
            return BadRequest(new { mensagem = "Não consegui trocar a senha. Peça um link novo e tente de novo." });

        // Senha nova destrava a conta que ficou presa por senha errada.
        await _userManager.SetLockoutEndDateAsync(usuario, null);
        await _userManager.ResetAccessFailedCountAsync(usuario);

        // Encerra as sessões abertas dessa conta em todos os aparelhos.
        await EncerrarTodasAsSessoesAsync(usuario.Id, DateTime.UtcNow);

        return Ok(new { mensagem = "Senha trocada. Agora é só entrar com a senha nova." });
    }

    // Endereço do site para o link do e-mail: Site__Url se existir; senão, o endereço de onde veio o pedido, se for um
    // dos endereços do próprio site; senão, o principal.
    private async Task RegistrarLoginAsync(IdentityUser usuario)
    {
        var nome = await _context.UserClaims.AsNoTracking().Where(c => c.UserId == usuario.Id && c.ClaimType == ClaimNome).Select(c => c.ClaimValue).FirstOrDefaultAsync();
        var empresa = await _context.MembrosEmpresa.AsNoTracking().Where(m => m.UsuarioId == usuario.Id)
            .OrderBy(m => m.Papel).ThenBy(m => m.EmpresaId)
            .Select(m => new { m.EmpresaId, m.Empresa.Nome }).FirstOrDefaultAsync();
        await RegistroDeAcessos.GravarAsync(_context, TipoAcesso.Login, usuario.Id, usuario.Email, nome, empresa?.EmpresaId, empresa?.Nome);
    }

    private string EnderecoDoSite()
    {
        var configurado = _configuration["Site:Url"]?.Trim().TrimEnd('/');
        if (!string.IsNullOrWhiteSpace(configurado))
            return configurado;
        var permitidas = OrigensPermitidas.Montar(_configuration["Cors:AllowedOrigins"]);
        var origem = Request?.Headers.Origin.ToString().Trim().TrimEnd('/');
        return !string.IsNullOrEmpty(origem) && permitidas.Contains(origem, StringComparer.OrdinalIgnoreCase) ? origem : OrigensPermitidas.Producao[0];
    }

    // Dois aparelhos (ou duas abas) renovando ao mesmo tempo usam o mesmo token por alguns segundos: isso é normal.
    // Reuso depois de 1 minuto de um token que já foi TROCADO por outro é sinal de cópia. Token encerrado pelo "Sair"
    // (sem substituto) só é recusado.
    public static readonly TimeSpan FolgaDeRenovacao = TimeSpan.FromMinutes(1);

    public static bool SinalDeTokenRoubado(RefreshToken registro, DateTime agora) =>
        registro.RevogadoEm is { } revogado && registro.SubstituidoPorHash is not null && agora - revogado > FolgaDeRenovacao;

    private async Task EncerrarTodasAsSessoesAsync(string usuarioId, DateTime agora)
    {
        foreach (var sessao in await _context.RefreshTokens.Where(r => r.UsuarioId == usuarioId && r.RevogadoEm == null).ToListAsync())
            sessao.RevogadoEm = agora;
        await _context.SaveChangesAsync();
    }

    private static readonly IdentityUser UsuarioDeMentira = new() { Id = "sem-conta", UserName = "sem-conta" };
    private static string? _hashDeMentira;
    private static string HashDeMentira(IPasswordHasher<IdentityUser> hasher) =>
        _hashDeMentira ??= hasher.HashPassword(UsuarioDeMentira, Convert.ToBase64String(RandomNumberGenerator.GetBytes(24)));

    private static string HashDoToken(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    private async Task<string> CriarRefreshTokenAsync(string usuarioId)
    {
        var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
            .Replace('+', '-').Replace('/', '_').TrimEnd('=');

        var dias = int.TryParse(_configuration["Jwt:RefreshTokenDias"], out var d) ? d : 30;
        _context.RefreshTokens.Add(new RefreshToken
        {
            UsuarioId = usuarioId,
            TokenHash = HashDoToken(token),
            ExpiraEm = DateTime.UtcNow.AddDays(dias),
        });
        await _context.SaveChangesAsync();

        return token;
    }

    private string GerarToken(IdentityUser usuario)
    {
        var jwtKey = _configuration["Jwt:Key"]!;
        var jwtIssuer = _configuration["Jwt:Issuer"]!;
        var jwtAudience = _configuration["Jwt:Audience"]!;
        var expiresInMinutes = int.Parse(_configuration["Jwt:ExpiresInMinutes"]!);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, usuario.Id),
            new(JwtRegisteredClaimNames.Email, usuario.Email!),
        };

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey));
        var credenciais = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: jwtIssuer,
            audience: jwtAudience,
            claims: claims,
            expires: DateTime.UtcNow.AddMinutes(expiresInMinutes),
            signingCredentials: credenciais
        );

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
