using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Shared;

// Grava uma linha no registro de acessos. Nunca derruba o cadastro nem o login: se falhar, só fica no log.
// Guarda 180 dias; de vez em quando apaga o que passou disso, para não ocupar o banco grátis.
public static class RegistroDeAcessos
{
    public const int DiasGuardados = 180;

    // Devolve o id da linha gravada (0 se não gravou). Com o pedido (contexto), guarda também IP e aparelho, e busca a
    // cidade em segundo plano (ver LocalDoAcesso).
    public static async Task<long> GravarAsync(AppDbContext context, TipoAcesso tipo, string? usuarioId = null, string? email = null, string? nome = null, int? empresaId = null, string? empresaNome = null, ILogger? log = null, HttpContext? pedido = null)
    {
        try
        {
            var ip = LocalDoAcesso.IpDe(pedido);
            var linha = new RegistroAcesso
            {
                Tipo = tipo,
                UsuarioId = Cortar(usuarioId, 64),
                Email = Cortar(email, 256),
                Nome = Cortar(nome, 80),
                EmpresaId = empresaId,
                EmpresaNome = Cortar(empresaNome, 120),
                Ip = Cortar(ip, 45),
                Aparelho = Cortar(LocalDoAcesso.AparelhoDe(pedido), 80),
            };
            context.RegistrosAcesso.Add(linha);
            await context.SaveChangesAsync();
            LocalDoAcesso.CompletarLocalEmSegundoPlano(pedido, linha.Id, ip);

            if (Random.Shared.Next(100) == 0 && context.Database.IsRelational())
            {
                var limite = DateTime.UtcNow.AddDays(-DiasGuardados);
                await context.RegistrosAcesso.Where(r => r.Data < limite).ExecuteDeleteAsync();
            }
            return linha.Id;
        }
        catch (Exception ex)
        {
            log?.LogWarning("Não consegui gravar o registro de acesso ({Tipo}).", ex.GetType().Name);
            foreach (var entrada in context.ChangeTracker.Entries<RegistroAcesso>().Where(e => e.State == EntityState.Added).ToList())
                entrada.State = EntityState.Detached;
            return 0;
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
