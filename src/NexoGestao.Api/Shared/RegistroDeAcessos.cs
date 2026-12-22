using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Shared;

// Grava uma linha no registro de acessos. Nunca derruba o cadastro nem o login: se falhar, só fica no log.
// Guarda 180 dias; de vez em quando apaga o que passou disso, para não ocupar o banco grátis.
public static class RegistroDeAcessos
{
    public const int DiasGuardados = 180;

    public static async Task GravarAsync(AppDbContext context, TipoAcesso tipo, string? usuarioId = null, string? email = null, string? nome = null, int? empresaId = null, string? empresaNome = null, ILogger? log = null)
    {
        try
        {
            context.RegistrosAcesso.Add(new RegistroAcesso
            {
                Tipo = tipo,
                UsuarioId = Cortar(usuarioId, 64),
                Email = Cortar(email, 256),
                Nome = Cortar(nome, 80),
                EmpresaId = empresaId,
                EmpresaNome = Cortar(empresaNome, 120),
            });
            await context.SaveChangesAsync();

            if (Random.Shared.Next(100) == 0 && context.Database.IsRelational())
            {
                var limite = DateTime.UtcNow.AddDays(-DiasGuardados);
                await context.RegistrosAcesso.Where(r => r.Data < limite).ExecuteDeleteAsync();
            }
        }
        catch (Exception ex)
        {
            log?.LogWarning("Não consegui gravar o registro de acesso ({Tipo}).", ex.GetType().Name);
            foreach (var entrada in context.ChangeTracker.Entries<RegistroAcesso>().Where(e => e.State == EntityState.Added).ToList())
                entrada.State = EntityState.Detached;
        }
    }

    public static string? Cortar(string? texto, int max)
    {
        if (string.IsNullOrWhiteSpace(texto))
            return null;
        var t = texto.Trim();
        return t.Length > max ? t[..max] : t;
    }
}
