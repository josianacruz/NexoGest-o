using System.Diagnostics;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Empresas;

// Monitor da administradora máster (Admin:Emails): se o servidor e o banco estão respondendo, os últimos erros, como
// cada empresa está usando o sistema e quanto falta para os limites grátis. Qualquer outra pessoa recebe 403, mesmo
// logada e mesmo sendo dona de empresa. Só números por empresa: nenhum nome, telefone ou dado de cliente final.
[ApiController]
[Route("api/admin/monitor")]
[Authorize]
public class MonitorController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IConfiguration _configuracao;
    private readonly MonitorDoServidor _monitor;
    private readonly ConsumoNeon? _neon;
    private readonly ConsumoRender? _render;

    public MonitorController(AppDbContext context, IConfiguration configuracao, MonitorDoServidor monitor, ConsumoNeon? neon = null, ConsumoRender? render = null)
    {
        _context = context;
        _configuracao = configuracao;
        _monitor = monitor;
        _neon = neon;
        _render = render;
    }

    [HttpGet]
    public async Task<IActionResult> Ver(CancellationToken ct)
    {
        if (!AdminMaster.Eh(User, _configuracao))
            return Forbid();

        // 1) O banco responde? Quanto tempo leva uma consulta mínima.
        var relogio = Stopwatch.StartNew();
        bool bancoOk;
        try
        {
            // Banco em memória (testes) não entende SQL: conta como respondendo.
            if (_context.Database.IsRelational())
                await _context.Database.ExecuteSqlRawAsync("SELECT 1", ct);
            bancoOk = true;
        }
        catch
        {
            bancoOk = false;
        }
        var bancoMs = relogio.ElapsedMilliseconds;

        // 2) Uso por empresa. A agenda grava o dia e a hora de Brasília marcados como "UTC" (igual ao CombinarDataHora da
        // agenda), então "hoje" aqui é a data de Brasília com o mesmo carimbo, senão o PostgreSQL recusa a comparação.
        var hoje = DateTime.SpecifyKind(DateTime.UtcNow.AddHours(-3).Date, DateTimeKind.Utc);
        var amanha = hoje.AddDays(1);
        var inicioDoMes = new DateTime(hoje.Year, hoje.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var inicioDoProximoMes = inicioDoMes.AddMonths(1);

        var empresas = new List<object>();
        if (bancoOk)
        {
            var agenda = await _context.Agendamentos.IgnoreQueryFilters()
                .Where(a => a.Status != StatusAgendamento.Cancelado && a.DataHora >= inicioDoMes && a.DataHora < inicioDoProximoMes)
                .GroupBy(a => a.EmpresaId)
                .Select(g => new { Id = g.Key, Mes = g.Count(), Hoje = g.Count(a => a.DataHora >= hoje && a.DataHora < amanha) })
                .ToDictionaryAsync(x => x.Id, ct);
            var clientes = await _context.Clientes.IgnoreQueryFilters().GroupBy(c => c.EmpresaId).Select(g => new { Id = g.Key, N = g.Count() }).ToDictionaryAsync(x => x.Id, x => x.N, ct);
            var fotosLoja = await _context.MidiasLoja.IgnoreQueryFilters().GroupBy(m => m.EmpresaId).Select(g => new { Id = g.Key, Bytes = g.Sum(m => (long)m.Dados.Length) }).ToDictionaryAsync(x => x.Id, x => x.Bytes, ct);
            var fotosAvaliacao = await _context.FotosAvaliacao.IgnoreQueryFilters().GroupBy(f => f.EmpresaId).Select(g => new { Id = g.Key, Bytes = g.Sum(f => (long)f.Dados.Length) }).ToDictionaryAsync(x => x.Id, x => x.Bytes, ct);
            // Último acesso = última vez que alguém da empresa entrou ou teve a sessão renovada (o app renova ao abrir).
            var ultimaSessao = await _context.RefreshTokens.GroupBy(r => r.UsuarioId).Select(g => new { Usuario = g.Key, Ultimo = g.Max(r => r.CriadoEm) }).ToDictionaryAsync(x => x.Usuario, x => x.Ultimo, ct);
            var membros = await _context.MembrosEmpresa.AsNoTracking().Select(m => new { m.EmpresaId, m.UsuarioId }).ToListAsync(ct);
            var acessos = membros
                .Where(m => ultimaSessao.ContainsKey(m.UsuarioId))
                .GroupBy(m => m.EmpresaId)
                .ToDictionary(g => g.Key, g => g.Max(m => ultimaSessao[m.UsuarioId]));

            var lista = await _context.Empresas.AsNoTracking().Select(e => new { e.Id, e.Nome, e.TipoNegocio, e.DataCriacao }).ToListAsync(ct);
            empresas = lista
                .Select(e =>
                {
                    agenda.TryGetValue(e.Id, out var a);
                    var ultimo = acessos.TryGetValue(e.Id, out var u) ? u : (DateTime?)null;
                    return new
                    {
                        e.Id,
                        e.Nome,
                        TipoNegocio = e.TipoNegocio?.ToString(),
                        e.DataCriacao,
                        UltimoAcesso = ultimo,
                        AgendamentosHoje = a?.Hoje ?? 0,
                        AgendamentosMes = a?.Mes ?? 0,
                        Clientes = clientes.GetValueOrDefault(e.Id),
                        FotosBytes = fotosLoja.GetValueOrDefault(e.Id) + fotosAvaliacao.GetValueOrDefault(e.Id),
                    };
                })
                .OrderByDescending(e => e.UltimoAcesso ?? DateTime.MinValue)
                .ThenBy(e => e.Nome)
                .Cast<object>()
                .ToList();
        }

        // 3) Limites grátis.
        var neonTarefa = _neon is null ? Task.FromResult<ConsumoNeon.Consumo?>(null) : _neon.ObterAsync(ct);
        var renderTarefa = _render is null ? Task.FromResult<ConsumoRender.Consumo?>(null) : _render.ObterAsync(ct);
        var neon = await neonTarefa;
        var render = await renderTarefa;
        var commit = _configuracao["RENDER_GIT_COMMIT"];

        return Ok(new
        {
            Agora = DateTime.UtcNow,
            Banco = new
            {
                Ok = bancoOk,
                Ms = bancoMs,
                Bytes = bancoOk ? await LimitesDoServidor.TamanhoDoBancoAsync(_context) : null,
                LimiteBytes = neon?.ArmazenamentoLimiteBytes ?? LimitesDoServidor.BancoMaxBytes(_configuracao),
            },
            Servidor = new
            {
                NoRender = !string.IsNullOrWhiteSpace(_configuracao["RENDER"]),
                Versao = string.IsNullOrWhiteSpace(commit) ? null : commit[..Math.Min(7, commit.Length)],
            },
            Render = new
            {
                Configurado = _render?.Configurado ?? false,
                Consumo = render,
            },
            Pedidos = _monitor.Resumo(),
            Neon = new
            {
                Configurado = _neon?.Configurado ?? false,
                Consumo = neon,
            },
            Empresas = empresas,
        });
    }
}
