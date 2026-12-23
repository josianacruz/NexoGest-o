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
// Aparelho: o selo de "aparelho confiável" guardado neste celular/computador (vale 30 dias). Sem ele, pede código.
public record LoginRequest(string Email, string Senha, string? Aparelho = null);
// Segunda etapa do login: o desafio devolvido pelo login e o código (do e-mail, do app autenticador ou de recuperação).
public record VerificarEntradaRequest(string Desafio, string Codigo, bool LembrarAparelho = true);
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
    private readonly GeoLocalizacao? _geo;

    public AuthController(UserManager<IdentityUser> userManager, IConfiguration configuration, AppDbContext context, IEnvioDeEmail? email = null, GeoLocalizacao? geo = null)
    {
        _geo = geo;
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
        await RegistroDeAcessos.GravarAsync(_context, TipoAcesso.ContaCriada, usuario.Id, email, nome, pedido: HttpContext);

        // O aparelho em que a conta acabou de ser criada já fica confiável (não há o que proteger ainda). O e-mail é
        // confirmado na primeira entrada por outro aparelho, quando o código chega nele.
        var selo = _configuration["Jwt:Key"] is { Length: > 0 } chaveJwt ? SegundaEtapa.GerarSeloDoAparelho(usuario.Id, usuario.SecurityStamp, chaveJwt, DateTime.UtcNow) : null;
        return Ok(new { mensagem = "Usuário criado com sucesso.", aparelho = selo });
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
            await AvisarSeForAtaqueAsync(email);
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
            await AvisarSeForAtaqueAsync(email);
            if (await _userManager.IsLockedOutAsync(usuario))
                return StatusCode(StatusCodes.Status429TooManyRequests, new { mensagem = MensagemContaTravada });
            return Unauthorized(new { mensagem = "E-mail ou senha inválidos." });
        }
        if (await _userManager.GetAccessFailedCountAsync(usuario) > 0)
            await _userManager.ResetAccessFailedCountAsync(usuario);

        var agora = DateTime.UtcNow;
        var chave = _configuration["Jwt:Key"]!;
        var aparelhoConfiavel = await SegundaEtapa.AparelhoConfiavelAsync(request.Aparelho, usuario.Id, usuario.SecurityStamp, chave, agora);
        // Aparelho conhecido, mas entrando de uma cidade onde a conta nunca entrou: pede o código também.
        var outraCidade = aparelhoConfiavel && await CidadeDiferenteDaHabitualAsync(usuario.Id);
        if (outraCidade)
            aparelhoConfiavel = false;

        // Aparelho já conhecido (e da cidade de sempre): só a senha basta, também para quem tem o app autenticador.
        // O selo é renovado a cada entrada, então o aparelho fica lembrado enquanto for usado.
        if (aparelhoConfiavel)
            return Ok(await EntrarAsync(usuario, aparelhoNovo: false, lembrarAparelho: true));

        // Conta com app autenticador (obrigatório para a administradora): em aparelho novo pede o código do app.
        if (usuario.TwoFactorEnabled && await _userManager.GetAuthenticationTokenAsync(usuario, SegundaEtapa.Provedor, SegundaEtapa.NomeChaveApp) is { Length: > 0 })
        {
            return Ok(new
            {
                etapa = SegundaEtapa.TipoApp,
                desafio = SegundaEtapa.GerarDesafio(usuario.Id, SegundaEtapa.TipoApp, !aparelhoConfiavel, usuario.SecurityStamp, chave, agora),
            });
        }

        // Aparelho novo (ou esquecido): manda um código de 6 números para o e-mail da conta.
        // Sem envio de e-mail ligado (computador de teste), entra só com a senha, como antes.
        if (_email is { Configurado: true } && usuario.Email is not null)
        {
            var codigo = SegundaEtapa.NovoCodigoDeSeisNumeros();
            await _userManager.SetAuthenticationTokenAsync(usuario, SegundaEtapa.Provedor, SegundaEtapa.NomeCodigoEmail,
                SegundaEtapa.GuardarCodigo(usuario.Id, codigo, chave, agora));
            var para = usuario.Email;
            var envio = _email;
            var bonito = $"{codigo[..3]} {codigo[3..]}";
            var motivo = outraCidade
                ? "Pedimos o código porque a entrada veio de uma cidade diferente das que você costuma usar."
                : "Pedimos o código porque é a primeira vez que você entra por este aparelho.";
            _ = Task.Run(() => envio.EnviarAsync(
                para,
                $"NexoGestão: seu código é {bonito}",
                $"Olá!\n\nSeu código para entrar no NexoGestão é: {bonito}\n\nEle vale 10 minutos. {motivo}\n\nSe não foi você, não passe este código para ninguém e troque sua senha em \"Esqueci minha senha\".",
                $"<p>Olá!</p><p>Seu código para entrar no NexoGestão é:</p><p style=\"font-size:28px;font-weight:bold;letter-spacing:4px\">{bonito}</p><p>Ele vale 10 minutos. {motivo}</p><p>Se não foi você, não passe este código para ninguém e troque sua senha em \"Esqueci minha senha\".</p>"));
            return Ok(new
            {
                etapa = SegundaEtapa.TipoEmail,
                desafio = SegundaEtapa.GerarDesafio(usuario.Id, SegundaEtapa.TipoEmail, true, usuario.SecurityStamp, chave, agora),
                email = SegundaEtapa.MascararEmail(usuario.Email),
                motivo = outraCidade ? "cidade" : "aparelho",
            });
        }

        return Ok(await EntrarAsync(usuario, aparelhoNovo: false, lembrarAparelho: false));
    }

    // Segunda etapa: confere o código (do e-mail ou do app; no app também vale um código de recuperação) e entra.
    // Errar o código conta como senha errada para a trava da conta (8 erros = 15 minutos).
    [HttpPost("login/verificar")]
    [Microsoft.AspNetCore.Authorization.AllowAnonymous]
    [EnableRateLimiting("autenticacao")]
    public async Task<IActionResult> VerificarEntrada(VerificarEntradaRequest request)
    {
        var agora = DateTime.UtcNow;
        var chave = _configuration["Jwt:Key"]!;
        IdentityUser? usuario = null;
        var desafio = await SegundaEtapa.ConferirDesafioAsync(request.Desafio, chave, agora, async id =>
        {
            usuario = await _userManager.FindByIdAsync(id);
            return usuario?.SecurityStamp ?? (usuario is null ? null : "");
        });
        if (desafio is null || usuario is null)
            return BadRequest(new { mensagem = "Passou do tempo. Volte e entre com a senha de novo.", codigo = "desafio_vencido" });

        if (await _userManager.IsLockedOutAsync(usuario))
            return StatusCode(StatusCodes.Status429TooManyRequests, new { mensagem = MensagemContaTravada });

        bool certo;
        if (desafio.Tipo == SegundaEtapa.TipoEmail)
        {
            var guardado = await _userManager.GetAuthenticationTokenAsync(usuario, SegundaEtapa.Provedor, SegundaEtapa.NomeCodigoEmail);
            var (resultado, guardar) = SegundaEtapa.ConferirCodigo(guardado, usuario.Id, request.Codigo, chave, agora);
            if (guardar is null)
                await _userManager.RemoveAuthenticationTokenAsync(usuario, SegundaEtapa.Provedor, SegundaEtapa.NomeCodigoEmail);
            else
                await _userManager.SetAuthenticationTokenAsync(usuario, SegundaEtapa.Provedor, SegundaEtapa.NomeCodigoEmail, guardar);
            if (resultado == SegundaEtapa.ResultadoDoCodigo.VencidoOuEsgotado)
            {
                await _userManager.AccessFailedAsync(usuario);
                return BadRequest(new { mensagem = "Esse código venceu ou já foi tentado muitas vezes. Volte e entre com a senha de novo para receber outro.", codigo = "codigo_vencido" });
            }
            certo = resultado == SegundaEtapa.ResultadoDoCodigo.Certo;
            if (certo && !usuario.EmailConfirmed)
            {
                // Quem recebeu o código no e-mail provou que o e-mail é dela (auditoria M2).
                usuario.EmailConfirmed = true;
                await _userManager.UpdateAsync(usuario);
            }
        }
        else
        {
            certo = await ConferirCodigoDoAppOuRecuperacaoAsync(_userManager, usuario, request.Codigo, agora);
        }

        if (!certo)
        {
            await _userManager.AccessFailedAsync(usuario);
            await AvisarSeForAtaqueAsync(usuario.Email ?? "");
            if (await _userManager.IsLockedOutAsync(usuario))
                return StatusCode(StatusCodes.Status429TooManyRequests, new { mensagem = MensagemContaTravada });
            return Unauthorized(new { mensagem = "Código errado. Confira e digite de novo." });
        }
        if (await _userManager.GetAccessFailedCountAsync(usuario) > 0)
            await _userManager.ResetAccessFailedCountAsync(usuario);

        return Ok(await EntrarAsync(usuario, desafio.AparelhoNovo, request.LembrarAparelho));
    }

    // Confere o código de 6 números do app autenticador (sem aceitar de novo um código já usado) ou um código de
    // recuperação (que deixa de valer depois de usado).
    public static async Task<bool> ConferirCodigoDoAppOuRecuperacaoAsync(UserManager<IdentityUser> usuarios, IdentityUser usuario, string? codigo, DateTime agora)
    {
        if (SegundaEtapa.PareceCodigoDeRecuperacao(codigo))
        {
            var guardados = await usuarios.GetAuthenticationTokenAsync(usuario, SegundaEtapa.Provedor, SegundaEtapa.NomeRecuperacao);
            var restantes = SegundaEtapa.UsarRecuperacao(guardados, codigo);
            if (restantes is null)
                return false;
            await usuarios.SetAuthenticationTokenAsync(usuario, SegundaEtapa.Provedor, SegundaEtapa.NomeRecuperacao, restantes);
            return true;
        }
        var chaveApp = await usuarios.GetAuthenticationTokenAsync(usuario, SegundaEtapa.Provedor, SegundaEtapa.NomeChaveApp);
        var ultimo = long.TryParse(await usuarios.GetAuthenticationTokenAsync(usuario, SegundaEtapa.Provedor, SegundaEtapa.NomeUltimoPasso), out var u) ? u : 0;
        var passo = SegundaEtapa.ConferirCodigoDoApp(chaveApp, codigo, agora, ultimo);
        if (passo is null)
            return false;
        await usuarios.SetAuthenticationTokenAsync(usuario, SegundaEtapa.Provedor, SegundaEtapa.NomeUltimoPasso, passo.Value.ToString());
        return true;
    }

    // Entrada liberada: sessão nova, registro do acesso (com IP, aparelho e cidade) e, se for aparelho novo, o selo de
    // aparelho confiável e um e-mail avisando da entrada.
    private async Task<object> EntrarAsync(IdentityUser usuario, bool aparelhoNovo, bool lembrarAparelho)
    {
        var agora = DateTime.UtcNow;
        var token = GerarToken(usuario);
        var refreshToken = await CriarRefreshTokenAsync(usuario.Id);
        await RegistrarLoginAsync(usuario, aparelhoNovo ? TipoAcesso.AparelhoNovo : TipoAcesso.Login);
        var selo = lembrarAparelho ? SegundaEtapa.GerarSeloDoAparelho(usuario.Id, usuario.SecurityStamp, _configuration["Jwt:Key"]!, agora) : null;
        if (aparelhoNovo)
            AvisarEntradaEmAparelhoNovo(usuario, agora);
        return new
        {
            token,
            refreshToken,
            aparelho = selo,
            // A administradora sem app autenticador entra como pessoa comum até ligar o app (tela /seguranca).
            precisaLigarAutenticador = AdminMaster.EstaNaLista(usuario.Email, _configuration) && !usuario.TwoFactorEnabled,
        };
    }

    private void AvisarEntradaEmAparelhoNovo(IdentityUser usuario, DateTime agora)
    {
        if (_email is not { Configurado: true } || usuario.Email is null)
            return;
        var quando = agora.AddHours(-3).ToString("dd/MM/yyyy 'às' HH:mm");
        var aparelho = LocalDoAcesso.AparelhoDe(HttpContext) ?? "aparelho desconhecido";
        var ip = LocalDoAcesso.IpDe(HttpContext) ?? "desconhecido";
        var para = usuario.Email;
        var envio = _email;
        _ = Task.Run(() => envio.EnviarAsync(
            para,
            "NexoGestão: entrada num aparelho novo",
            $"Olá!\n\nAlguém entrou na sua conta do NexoGestão num aparelho novo.\n\nQuando: {quando} (horário de Brasília)\nAparelho: {aparelho}\nIP: {ip}\n\nSe foi você, não precisa fazer nada. Se não foi, troque a senha agora em \"Esqueci minha senha\": isso encerra todas as sessões abertas.",
            $"<p>Olá!</p><p>Alguém entrou na sua conta do NexoGestão num aparelho novo.</p><p><b>Quando:</b> {quando} (horário de Brasília)<br><b>Aparelho:</b> {System.Net.WebUtility.HtmlEncode(aparelho)}<br><b>IP:</b> {System.Net.WebUtility.HtmlEncode(ip)}</p><p>Se foi você, não precisa fazer nada. Se não foi, troque a senha agora em \"Esqueci minha senha\": isso encerra todas as sessões abertas.</p>"));
    }

    // Muitas senhas erradas do mesmo IP (em várias contas ou numa só): grava um aviso no registro de acessos e manda
    // alerta para a administradora (no máximo um por IP por hora). Ver AlertaDeAtaque.
    private async Task AvisarSeForAtaqueAsync(string email)
    {
        var ip = LocalDoAcesso.IpDe(HttpContext);
        if (ip is null || !AlertaDeAtaque.SenhaErrada(ip, email, DateTime.UtcNow, out var resumo))
            return;
        await RegistroDeAcessos.GravarAsync(_context, TipoAcesso.AcessoSuspeito, nome: Cortar(resumo), pedido: HttpContext);
        var alerta = HttpContext?.RequestServices?.GetService<AlertaAdmin>();
        if (alerta is not null)
            _ = alerta.EnviarAsync("Acesso suspeito no NexoGestão", $"{resumo} vindas do IP {ip}. Veja Administração > Novos clientes > Acessos.", urgente: true);
        if (_email is { Configurado: true })
        {
            var envio = _email;
            foreach (var admin in AdminMaster.Lista(_configuration))
                _ = Task.Run(() => envio.EnviarAsync(admin, "NexoGestão: acesso suspeito",
                    $"{resumo} vindas do IP {ip}. Veja Administração > Novos clientes > Acessos. As contas tentadas ficam travadas por 15 minutos depois de 8 erros.",
                    $"<p>{System.Net.WebUtility.HtmlEncode(resumo)} vindas do IP {System.Net.WebUtility.HtmlEncode(ip)}.</p><p>Veja Administração &gt; Novos clientes &gt; Acessos. As contas tentadas ficam travadas por 15 minutos depois de 8 erros.</p>"));
        }
    }

    // Compara a cidade e o estado do IP de agora com os das entradas anteriores dessa conta (últimos 6 meses). Sem a
    // consulta de cidade ligada, sem histórico ou se a consulta falhar, não pede nada a mais.
    private async Task<bool> CidadeDiferenteDaHabitualAsync(string usuarioId)
    {
        if (_geo is not { Configurado: true })
            return false;
        var ip = LocalDoAcesso.IpDe(HttpContext);
        if (!LocalDoAcesso.EhIpPublico(ip))
            return false;
        (string? Cidade, string? Estado, string? Pais)? agora;
        try
        {
            using var limite = new CancellationTokenSource(TimeSpan.FromSeconds(3));
            agora = await _geo.BuscarAsync(ip!, limite.Token);
        }
        catch
        {
            return false;
        }
        if (agora?.Cidade is not { Length: > 0 } cidade)
            return false;
        var conhecidas = await _context.RegistrosAcesso.AsNoTracking()
            .Where(r => r.UsuarioId == usuarioId && (r.Tipo == TipoAcesso.Login || r.Tipo == TipoAcesso.AparelhoNovo) && r.Cidade != null)
            .OrderByDescending(r => r.Data).Take(50)
            .Select(r => new { r.Cidade, r.Estado })
            .ToListAsync();
        if (conhecidas.Count == 0)
            return false;
        return !conhecidas.Any(c => string.Equals(c.Cidade, cidade, StringComparison.OrdinalIgnoreCase)
                                    && string.Equals(c.Estado ?? "", agora.Value.Estado ?? "", StringComparison.OrdinalIgnoreCase));
    }

    private static string Cortar(string texto) => texto.Length > 80 ? texto[..80] : texto;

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
    private async Task RegistrarLoginAsync(IdentityUser usuario, TipoAcesso tipo = TipoAcesso.Login)
    {
        var nome = await _context.UserClaims.AsNoTracking().Where(c => c.UserId == usuario.Id && c.ClaimType == ClaimNome).Select(c => c.ClaimValue).FirstOrDefaultAsync();
        var empresa = await _context.MembrosEmpresa.AsNoTracking().Where(m => m.UsuarioId == usuario.Id)
            .OrderBy(m => m.Papel).ThenBy(m => m.EmpresaId)
            .Select(m => new { m.EmpresaId, m.Empresa.Nome }).FirstOrDefaultAsync();
        await RegistroDeAcessos.GravarAsync(_context, tipo, usuario.Id, usuario.Email, nome, empresa?.EmpresaId, empresa?.Nome, pedido: HttpContext);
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

    internal async Task EncerrarTodasAsSessoesAsync(string usuarioId, DateTime agora)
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

    internal async Task<string> CriarRefreshTokenAsync(string usuarioId)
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

    internal string GerarToken(IdentityUser usuario)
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
        // Sessão de conta com app autenticador ligado: é o que libera o acesso de administradora (AdminMaster).
        // Ao ligar o app, todas as sessões antigas são encerradas, então toda sessão com esta marca passou pelo código.
        if (usuario.TwoFactorEnabled)
            claims.Add(new Claim(AdminMaster.ClaimAutenticador, "1"));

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
