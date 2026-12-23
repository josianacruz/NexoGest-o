using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Empresas;

public record AplicarPerfilRequest(string Perfil);

// Console da administradora máster (Admin:Emails): vê todas as empresas e define o perfil de acesso de cada uma.
// Qualquer outra pessoa recebe 403, mesmo logada.
[ApiController]
[Route("api/admin")]
[Authorize]
public class AdminController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IConfiguration _configuracao;
    private readonly PresencaOnline _presenca;

    public AdminController(AppDbContext context, IConfiguration configuracao, PresencaOnline? presenca = null)
    {
        _context = context;
        _configuracao = configuracao;
        _presenca = presenca ?? new PresencaOnline();
    }

    private bool EhAdmin => AdminMaster.Eh(User, _configuracao);

    [HttpGet("empresas")]
    public async Task<IActionResult> Listar()
    {
        if (!EhAdmin)
            return Forbid();

        var linhas = await _context.Empresas
            .AsNoTracking()
            .OrderBy(e => e.Nome)
            .Select(e => new
            {
                e.Id,
                e.Nome,
                e.TipoNegocio,
                e.Nicho,
                e.DataCriacao,
                Ligados = e.Modulos.Where(m => m.Habilitado).Select(m => m.Modulo).ToList(),
                TemConfiguracao = e.Modulos.Any(),
                Donos = _context.MembrosEmpresa
                    .Where(m => m.EmpresaId == e.Id && m.Papel == PapelUsuario.Dono)
                    .Join(_context.Users, m => m.UsuarioId, u => u.Id, (m, u) => u.Email)
                    .ToList(),
                // Telefone informado no cadastro (só contas criadas depois que o campo virou obrigatório têm).
                Telefones = _context.MembrosEmpresa
                    .Where(m => m.EmpresaId == e.Id && m.Papel == PapelUsuario.Dono)
                    .Join(_context.Users, m => m.UsuarioId, u => u.Id, (m, u) => u.PhoneNumber)
                    .Where(t => t != null)
                    .ToList(),
            })
            .ToListAsync();

        return Ok(linhas.Select(e =>
        {
            var ligados = e.TemConfiguracao ? e.Ligados : ModulosPadrao.LiberadosSemConfiguracao.ToList();
            return new
            {
                e.Id,
                e.Nome,
                TipoNegocio = e.TipoNegocio?.ToString(),
                Nicho = (e.Nicho ?? Nichos.Padrao(e.TipoNegocio)).ToString(),
                e.DataCriacao,
                Perfil = PerfisDeAcesso.Inferir(ligados),
                Modulos = ligados.Select(m => m.ToString()).ToList(),
                e.Donos,
                Telefones = e.Telefones.Where(t => !string.IsNullOrWhiteSpace(t)).Select(t => t!).Distinct().ToList(),
            };
        }));
    }

    // Novos clientes: cada conta criada, a loja que ela cadastrou (nome, ramo, data), o telefone para chamar no WhatsApp
    // e quantas vezes entrou. "Entrar" = login com e-mail e senha; "último acesso" também conta quando o app renova a
    // sessão sozinho ao abrir. Contas sem loja são quem criou o login mas não terminou o cadastro do negócio.
    [HttpGet("novos-clientes")]
    public async Task<IActionResult> NovosClientes()
    {
        if (!EhAdmin)
            return Forbid();

        var agora = DateTime.UtcNow;
        var admins = AdminMaster.Lista(_configuracao);

        var usuarios = await _context.Users.AsNoTracking().Select(u => new { u.Id, u.Email, u.PhoneNumber }).ToListAsync();
        var nomes = await _context.UserClaims.AsNoTracking().Where(c => c.ClaimType == NexoGestao.Api.Auth.AuthController.ClaimNome)
            .Select(c => new { c.UserId, c.ClaimValue }).ToListAsync();
        var nomePorUsuario = nomes.GroupBy(n => n.UserId).ToDictionary(g => g.Key, g => g.First().ClaimValue);
        var sessoes = await _context.RefreshTokens.AsNoTracking()
            .GroupBy(r => r.UsuarioId)
            .Select(g => new { Usuario = g.Key, Primeiro = g.Min(r => r.CriadoEm), Ultimo = g.Max(r => r.CriadoEm) })
            .ToDictionaryAsync(x => x.Usuario);
        // Login de verdade = token que não nasceu da renovação de outro.
        var entradas = await _context.RefreshTokens.AsNoTracking()
            .Where(r => !_context.RefreshTokens.Any(o => o.SubstituidoPorHash == r.TokenHash))
            .Select(r => new { r.UsuarioId, r.CriadoEm })
            .ToListAsync();
        var entradasPorUsuario = entradas.GroupBy(e => e.UsuarioId).ToDictionary(g => g.Key, g => g.Select(e => e.CriadoEm).ToList());
        var lojas = await _context.MembrosEmpresa.AsNoTracking()
            .Where(m => m.Papel == PapelUsuario.Dono)
            .Select(m => new { m.UsuarioId, m.Empresa.Id, m.Empresa.Nome, m.Empresa.TipoNegocio, m.Empresa.DataCriacao, m.Empresa.TesteAte, m.Empresa.Bloqueada })
            .ToListAsync();
        var lojasPorUsuario = lojas.GroupBy(l => l.UsuarioId).ToDictionary(g => g.Key, g => g.OrderBy(l => l.DataCriacao).ToList());

        var linhas = usuarios
            .Select(u =>
            {
                lojasPorUsuario.TryGetValue(u.Id, out var suas);
                sessoes.TryGetValue(u.Id, out var sessao);
                var logins = entradasPorUsuario.TryGetValue(u.Id, out var l) ? l : new List<DateTime>();
                var cadastro = new[] { suas?.FirstOrDefault()?.DataCriacao, sessao?.Primeiro }.Where(d => d is not null).Min();
                return new
                {
                    Nome = nomePorUsuario.GetValueOrDefault(u.Id),
                    u.Email,
                    Telefone = u.PhoneNumber,
                    WhatsApp = WhatsAppUtil.Normalizar(u.PhoneNumber),
                    EhAdministradora = u.Email is not null && admins.Contains(u.Email),
                    CadastroEm = cadastro,
                    UltimoAcesso = new[] { sessao?.Ultimo, _presenca.UltimoSinal(u.Id) }.Max(),
                    OnlineAgora = _presenca.EstaOnline(u.Id, agora),
                    Entradas = logins.Count,
                    EntradasUltimos7Dias = logins.Count(d => d > agora.AddDays(-7)),
                    Lojas = (suas ?? new()).Select(x => new
                    {
                        x.Id,
                        x.Nome,
                        Ramo = AvisoDeNovaEmpresa.NomeDoRamo(x.TipoNegocio),
                        x.DataCriacao,
                        x.TesteAte,
                        x.Bloqueada,
                        Situacao = TesteGratis.Situacao(x.TesteAte, x.Bloqueada, agora).ToString(),
                        DiasRestantes = TesteGratis.DiasRestantes(x.TesteAte, agora),
                    }).ToList(),
                };
            })
            .OrderByDescending(x => x.CadastroEm ?? DateTime.MinValue)
            .ToList();

        var clientes = linhas.Where(x => !x.EhAdministradora).ToList();
        var hojeSp = agora.AddHours(-3).Date;
        return Ok(new
        {
            Agora = agora,
            Hoje = clientes.Count(x => x.CadastroEm is { } d && d.AddHours(-3).Date == hojeSp),
            Ultimos7Dias = clientes.Count(x => x.CadastroEm > agora.AddDays(-7)),
            Ultimos30Dias = clientes.Count(x => x.CadastroEm > agora.AddDays(-30)),
            SemLoja = clientes.Count(x => x.Lojas.Count == 0),
            OnlineAgora = clientes.Count(x => x.OnlineAgora),
            Total = clientes.Count,
            Contas = linhas,
        });
    }

    // Teste grátis de uma loja, pela administradora: prorrogar N dias (conta a partir de hoje se já acabou),
    // bloquear agora, liberar de vez (conta paga, sem prazo) ou voltar ao teste com N dias a partir de hoje.
    public record AcessoDaEmpresaRequest(string Acao, int? Dias = null);

    [HttpPut("empresas/{empresaId:int}/acesso")]
    public async Task<IActionResult> AlterarAcesso(int empresaId, AcessoDaEmpresaRequest request)
    {
        if (!EhAdmin)
            return Forbid();
        var empresa = await _context.Empresas.FirstOrDefaultAsync(e => e.Id == empresaId);
        if (empresa is null)
            return NotFound(new { mensagem = "Loja não encontrada." });
        var agora = DateTime.UtcNow;
        var dias = request.Dias ?? 0;
        switch ((request.Acao ?? "").Trim().ToLowerInvariant())
        {
            case "prorrogar":
                if (dias is < 1 or > 365)
                    return BadRequest(new { mensagem = "Escolha de 1 a 365 dias." });
                var base_ = empresa.TesteAte is { } fim && fim > agora ? fim : agora;
                empresa.TesteAte = base_.AddDays(dias);
                empresa.Bloqueada = false;
                empresa.AvisoFimTesteEm = null;
                break;
            case "bloquear":
                empresa.Bloqueada = true;
                break;
            case "liberar":
                empresa.TesteAte = null;
                empresa.Bloqueada = false;
                break;
            default:
                return BadRequest(new { mensagem = "Ação inválida. Use prorrogar, bloquear ou liberar." });
        }
        await _context.SaveChangesAsync();
        return Ok(new
        {
            empresa.Id,
            empresa.TesteAte,
            empresa.Bloqueada,
            Situacao = TesteGratis.Situacao(empresa.TesteAte, empresa.Bloqueada, agora).ToString(),
            DiasRestantes = TesteGratis.DiasRestantes(empresa.TesteAte, agora),
        });
    }

    // Registro de acessos: cada cadastro de conta e de loja, cada entrada (nome, e-mail, loja, dia e hora) e quantas
    // vezes abriram a tela de cadastro. Mostra os últimos 30 dias, no máximo 500 linhas.
    [HttpGet("acessos")]
    public async Task<IActionResult> Acessos([FromQuery] int dias = 30)
    {
        if (!EhAdmin)
            return Forbid();

        dias = Math.Clamp(dias, 1, RegistroDeAcessos.DiasGuardados);
        var agora = DateTime.UtcNow;
        var desde = agora.AddDays(-dias);
        var admins = AdminMaster.Lista(_configuracao);
        var hojeSp = agora.AddHours(-3).Date;
        var inicioHojeUtc = DateTime.SpecifyKind(hojeSp.AddHours(3), DateTimeKind.Utc);

        var contagem = await _context.RegistrosAcesso.AsNoTracking()
            .Where(r => r.Data >= desde)
            .GroupBy(r => r.Tipo)
            .Select(g => new { Tipo = g.Key, Total = g.Count(), Hoje = g.Count(r => r.Data >= inicioHojeUtc) })
            .ToListAsync();
        int Total(TipoAcesso t) => contagem.FirstOrDefault(c => c.Tipo == t)?.Total ?? 0;
        int Hoje(TipoAcesso t) => contagem.FirstOrDefault(c => c.Tipo == t)?.Hoje ?? 0;

        var linhas = await _context.RegistrosAcesso.AsNoTracking()
            .Where(r => r.Data >= desde && r.Tipo != TipoAcesso.AbriuCadastro)
            .OrderByDescending(r => r.Data)
            .Take(500)
            .Select(r => new { r.Id, Tipo = r.Tipo.ToString(), r.Data, r.Email, r.Nome, r.EmpresaId, r.EmpresaNome, r.Ip, r.Aparelho, r.Cidade, r.Estado, r.Pais })
            .ToListAsync();

        return Ok(new
        {
            Agora = agora,
            Dias = dias,
            AbriramCadastro = new { Hoje = Hoje(TipoAcesso.AbriuCadastro), Periodo = Total(TipoAcesso.AbriuCadastro) },
            ContasCriadas = new { Hoje = Hoje(TipoAcesso.ContaCriada), Periodo = Total(TipoAcesso.ContaCriada) },
            LojasCadastradas = new { Hoje = Hoje(TipoAcesso.LojaCadastrada), Periodo = Total(TipoAcesso.LojaCadastrada) },
            Entradas = new { Hoje = Hoje(TipoAcesso.Login) + Hoje(TipoAcesso.AparelhoNovo), Periodo = Total(TipoAcesso.Login) + Total(TipoAcesso.AparelhoNovo) },
            AparelhosNovos = new { Hoje = Hoje(TipoAcesso.AparelhoNovo), Periodo = Total(TipoAcesso.AparelhoNovo) },
            AcessosSuspeitos = new { Hoje = Hoje(TipoAcesso.AcessoSuspeito), Periodo = Total(TipoAcesso.AcessoSuspeito) },
            Registros = linhas.Select(r => new
            {
                r.Id, r.Tipo, r.Data, r.Email, r.Nome, r.EmpresaId, r.EmpresaNome, r.Ip, r.Aparelho, r.Cidade, r.Estado, r.Pais,
                EhAdministradora = r.Email is not null && admins.Contains(r.Email),
            }),
        });
    }

    // Uso do servidor: quanto do banco gratuito está ocupado e o que cada empresa consome (para você se antecipar antes
    // de o limite estourar). Só números: nada de dados de clientes finais.
    [HttpGet("uso")]
    public async Task<IActionResult> Uso()
    {
        if (!EhAdmin)
            return Forbid();

        var agora = DateTime.UtcNow;
        var clientes = await _context.Clientes.IgnoreQueryFilters().GroupBy(c => c.EmpresaId).Select(g => new { Id = g.Key, N = g.Count(), Ultima = g.Max(c => (DateTime?)c.DataCadastro) }).ToDictionaryAsync(x => x.Id);
        var produtos = await _context.Produtos.IgnoreQueryFilters().GroupBy(p => p.EmpresaId).Select(g => new { Id = g.Key, N = g.Count() }).ToDictionaryAsync(x => x.Id);
        var servicos = await _context.Servicos.IgnoreQueryFilters().GroupBy(p => p.EmpresaId).Select(g => new { Id = g.Key, N = g.Count() }).ToDictionaryAsync(x => x.Id);
        var vendas = await _context.Vendas.IgnoreQueryFilters().GroupBy(v => v.EmpresaId).Select(g => new { Id = g.Key, N = g.Count(), Ultima = g.Max(v => (DateTime?)v.Data) }).ToDictionaryAsync(x => x.Id);
        var agendamentos = await _context.Agendamentos.IgnoreQueryFilters().GroupBy(a => a.EmpresaId).Select(g => new { Id = g.Key, N = g.Count(), Ultima = g.Max(a => (DateTime?)a.DataCriacao) }).ToDictionaryAsync(x => x.Id);
        var fotos = await _context.MidiasLoja.IgnoreQueryFilters().GroupBy(m => m.EmpresaId).Select(g => new { Id = g.Key, N = g.Count(), Bytes = g.Sum(m => (long)m.Dados.Length) }).ToDictionaryAsync(x => x.Id);

        var empresas = await _context.Empresas.AsNoTracking().OrderByDescending(e => e.DataCriacao)
            .Select(e => new
            {
                e.Id,
                e.Nome,
                e.TipoNegocio,
                e.DataCriacao,
                Donos = _context.MembrosEmpresa.Where(m => m.EmpresaId == e.Id && m.Papel == PapelUsuario.Dono)
                    .Join(_context.Users, m => m.UsuarioId, u => u.Id, (m, u) => u.Email).ToList(),
            })
            .ToListAsync();

        var linhas = empresas.Select(e =>
        {
            clientes.TryGetValue(e.Id, out var c);
            vendas.TryGetValue(e.Id, out var v);
            agendamentos.TryGetValue(e.Id, out var a);
            fotos.TryGetValue(e.Id, out var f);
            var ultima = new[] { c?.Ultima, v?.Ultima, a?.Ultima }.Max();
            return new
            {
                e.Id,
                e.Nome,
                TipoNegocio = e.TipoNegocio?.ToString(),
                e.DataCriacao,
                DiasDeTesteRestantes = Math.Max(0, 14 - (int)(agora - e.DataCriacao).TotalDays),
                e.Donos,
                Clientes = c?.N ?? 0,
                Produtos = produtos.TryGetValue(e.Id, out var p) ? p.N : 0,
                Servicos = servicos.TryGetValue(e.Id, out var s) ? s.N : 0,
                Vendas = v?.N ?? 0,
                Agendamentos = a?.N ?? 0,
                Fotos = f?.N ?? 0,
                FotosBytes = f?.Bytes ?? 0L,
                UltimaAtividade = ultima,
            };
        }).ToList();

        return Ok(new
        {
            BancoBytes = await LimitesDoServidor.TamanhoDoBancoAsync(_context),
            BancoLimiteBytes = LimitesDoServidor.BancoMaxBytes(_configuracao),
            TotalEmpresas = linhas.Count,
            TotalUsuarios = await _context.Users.CountAsync(),
            MaxUsuarios = LimitesDoServidor.MaxUsuarios(_configuracao),
            NovasEm7Dias = linhas.Count(l => l.DataCriacao > agora.AddDays(-7)),
            AlertaNoCelularConfigurado = !string.IsNullOrWhiteSpace(_configuracao["Alertas:NtfyTopico"]),
            Empresas = linhas,
        });
    }

    // Aplica um perfil de acesso (Salao, Loja, Alimentacao, ServicosGerais ou Completo): liga os módulos do perfil e desliga os demais.
    // Afiliados nunca é mexido aqui (continua de ligação explícita). Nada é apagado: só muda o que aparece e o que a API libera.
    [HttpPut("empresas/{empresaId:int}/perfil")]
    public async Task<IActionResult> AplicarPerfil(int empresaId, AplicarPerfilRequest request)
    {
        if (!EhAdmin)
            return Forbid();

        if (request.Perfil is null || !PerfisDeAcesso.Modulos.TryGetValue(request.Perfil, out var doPerfil))
            return BadRequest(new { mensagem = "Perfil inválido. Use Salao, Loja, Alimentacao, ServicosGerais ou Completo." });

        var empresa = await _context.Empresas.FirstOrDefaultAsync(e => e.Id == empresaId);
        if (empresa is null)
            return NotFound(new { mensagem = "Empresa não encontrada." });

        await AplicadorDePerfil.AplicarAsync(_context, empresa, request.Perfil);

        var ligados = await _context.ModulosEmpresa.Where(m => m.EmpresaId == empresaId && m.Habilitado).Select(m => m.Modulo).ToListAsync();
        return Ok(new { empresaId, Perfil = PerfisDeAcesso.Inferir(ligados), Modulos = ligados.Select(m => m.ToString()).ToList() });
    }
}
