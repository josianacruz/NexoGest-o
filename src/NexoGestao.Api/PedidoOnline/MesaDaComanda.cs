using NexoGestao.Api.Domain;

namespace NexoGestao.Api.PedidoOnline;

// Regras da mesa pelo QR Code, usadas pela página do cliente e pela tela de Comandas.
public static class MesaDaComanda
{
    // "Mesa 03", " 3 " e "3" são a mesma mesa. Texto (ex.: "Varanda 2") fica como veio, sem espaços nas pontas.
    public static string? Normalizar(string? mesa)
    {
        var t = (mesa ?? "").Trim();
        if (t.StartsWith("mesa", StringComparison.OrdinalIgnoreCase))
            t = t[4..].Trim();
        if (t.Length == 0)
            return null;
        if (t.All(char.IsAsciiDigit))
            t = t.TrimStart('0') is { Length: > 0 } semZero ? semZero : "0";
        return t.Length > 10 ? t[..10] : t;
    }

    // Conta de mesa feita pelo site (as comandas antigas, de antes desta mudança, têm PedidosNaMesa 0 e seguem como eram).
    public static bool EhContaDaMesa(Comanda c) =>
        c.Origem == OrigemComanda.Site && c.Modo == ModoPedido.NoLocal && !string.IsNullOrEmpty(c.Mesa) && c.PedidosNaMesa > 0;

    // O Pix aparece para quem escolheu "Pix agora" ou, na mesa, depois de "Pedir a conta" (com o total da mesa toda).
    public static bool MostraPix(Comanda c) => c.PagarPorPix || (EhContaDaMesa(c) && c.ContaPedidaEm is not null);

    // O chamado que ainda espera a equipe: o mais novo, se veio depois do último "Já atendi". A conta pesa mais que o garçom.
    public static ChamadoMesa? ChamadoAberto(Comanda c) => ChamadoAberto(c.GarcomChamadoEm, c.ContaPedidaEm, c.ChamadoAtendidoEm);

    public static ChamadoMesa? ChamadoAberto(DateTime? garcomEm, DateTime? contaEm, DateTime? atendidoEm)
    {
        bool aberto(DateTime? em) => em is not null && (atendidoEm is null || em > atendidoEm);
        if (aberto(contaEm)) return ChamadoMesa.Conta;
        if (aberto(garcomEm)) return ChamadoMesa.Garcom;
        return null;
    }

    public static string JuntarObservacao(string? atual, string nova)
    {
        var junto = string.IsNullOrWhiteSpace(atual) ? nova : $"{atual} | {nova}";
        return junto.Length > 200 ? junto[..200] : junto;
    }
}
