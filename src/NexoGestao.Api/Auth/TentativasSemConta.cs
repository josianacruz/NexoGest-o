using System.Collections.Concurrent;

namespace NexoGestao.Api.Auth;

// Conta de mentira para e-mail que não tem cadastro (auditoria B5): depois de 8 senhas erradas seguidas, o login responde
// "conta travada" por 15 minutos, igual faria com uma conta de verdade. Só na memória (some quando o servidor reinicia)
// e só com o e-mail já em minúsculas; nada vai para o banco.
public static class TentativasSemConta
{
    private const int MaxEmails = 20_000;
    private static readonly ConcurrentDictionary<string, (int Erros, DateTime Ate)> Registro = new(StringComparer.OrdinalIgnoreCase);

    // Conta mais um erro e diz se o e-mail agora está "travado".
    public static bool Errou(string email, DateTime agora)
    {
        if (string.IsNullOrWhiteSpace(email))
            return false;
        if (Registro.Count > MaxEmails)
            Limpar(agora);

        var janela = TimeSpan.FromMinutes(AuthController.MinutosTravada);
        var atual = Registro.AddOrUpdate(email.Trim(),
            _ => (1, agora + janela),
            (_, v) => v.Ate < agora ? (1, agora + janela) : (v.Erros + 1, v.Erros + 1 >= AuthController.TentativasAntesDeTravar ? agora + janela : v.Ate));
        return atual.Erros >= AuthController.TentativasAntesDeTravar;
    }

    private static void Limpar(DateTime agora)
    {
        foreach (var (chave, valor) in Registro)
            if (valor.Ate < agora)
                Registro.TryRemove(chave, out _);
        if (Registro.Count > MaxEmails)
            Registro.Clear();
    }
}
