using System.Collections.Concurrent;

namespace NexoGestao.Api.Shared;

// Detecta tentativa de adivinhar senhas (auditoria de segurança, etapa 2): conta, por IP, as senhas e os códigos errados
// dos últimos 10 minutos. Passou de 20 erros, ou tentou 5 contas diferentes, é suspeito. Avisa no máximo uma vez por hora
// por IP. Só na memória: nada disso vai para o banco, a não ser o aviso (com o IP e o resumo, sem e-mails).
public static class AlertaDeAtaque
{
    public const int ErrosSuspeitos = 20;
    public const int ContasSuspeitas = 5;
    private static readonly TimeSpan Janela = TimeSpan.FromMinutes(10);
    private static readonly TimeSpan IntervaloEntreAvisos = TimeSpan.FromHours(1);

    private sealed class Contagem
    {
        public readonly List<DateTime> Erros = new();
        public readonly Dictionary<string, DateTime> Contas = new(StringComparer.OrdinalIgnoreCase);
        public DateTime UltimoAviso = DateTime.MinValue;
    }

    private static readonly ConcurrentDictionary<string, Contagem> PorIp = new();

    // Conta um erro. Devolve true quando é hora de avisar (e o resumo do que aconteceu).
    public static bool SenhaErrada(string ip, string? email, DateTime agora, out string resumo)
    {
        resumo = "";
        if (PorIp.Count > 20_000)
            PorIp.Clear();
        var c = PorIp.GetOrAdd(ip, _ => new Contagem());
        lock (c)
        {
            c.Erros.Add(agora);
            c.Erros.RemoveAll(t => agora - t > Janela);
            if (!string.IsNullOrWhiteSpace(email))
                c.Contas[email.Trim()] = agora;
            foreach (var velha in c.Contas.Where(x => agora - x.Value > Janela).Select(x => x.Key).ToList())
                c.Contas.Remove(velha);

            var suspeito = c.Erros.Count >= ErrosSuspeitos || c.Contas.Count >= ContasSuspeitas;
            if (!suspeito || agora - c.UltimoAviso < IntervaloEntreAvisos)
                return false;
            c.UltimoAviso = agora;
            resumo = $"{c.Erros.Count} senhas ou códigos errados em 10 minutos, em {c.Contas.Count} conta(s),";
            return true;
        }
    }
}
