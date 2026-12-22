using System.Collections.Concurrent;

namespace NexoGestao.Api.Shared;

// Quem está com o sistema aberto agora. Fica só na MEMÓRIA do servidor (nada vai para o banco): cada pedido de quem está
// logado marca a hora, e o site manda um sinal leve a cada 2 minutos enquanto a tela está à vista. "Online agora" é quem
// deu sinal nos últimos 5 minutos. Se o servidor reinicia, a lista começa vazia e se refaz no próximo sinal de cada um.
public class PresencaOnline
{
    public static readonly TimeSpan Janela = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan Esquecer = TimeSpan.FromHours(1);

    private readonly ConcurrentDictionary<string, DateTime> _ultimoSinal = new();
    private long _marcas;

    public void Marcar(string usuarioId, DateTime agora)
    {
        _ultimoSinal[usuarioId] = agora;
        if (Interlocked.Increment(ref _marcas) % 500 == 0)
            foreach (var (id, quando) in _ultimoSinal)
                if (agora - quando > Esquecer)
                    _ultimoSinal.TryRemove(id, out _);
    }

    public DateTime? UltimoSinal(string usuarioId) => _ultimoSinal.TryGetValue(usuarioId, out var quando) ? quando : null;

    public bool EstaOnline(string usuarioId, DateTime agora) => UltimoSinal(usuarioId) is { } quando && agora - quando <= Janela;
}
