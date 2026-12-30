using System.Globalization;
using System.Text.Json;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.PedidoOnline;

// Um dia do horário de funcionamento: 0 = domingo ... 6 = sábado. "Fecha" menor ou igual a "Abre" passa da meia-noite
// (ex.: abre 18:00 e fecha 02:00 de sábado vale até as 2h do domingo).
public record HorarioDoDia(int Dia, string Abre, string Fecha);
public record TaxaDoBairro(string Bairro, decimal Taxa);

// Regras da entrega do pedido pelo site: horário da loja, taxa por bairro e pedido mínimo.
// Tudo opcional: sem horário a loja recebe a qualquer hora; sem bairros e sem taxa, entrega sem taxa (como antes).
public static class RegrasDaEntrega
{
    public const int MaximoDeBairros = 80;
    public const decimal TaxaMaxima = 200m;
    public static readonly TimeSpan Brasilia = TimeSpan.FromHours(-3); // o Brasil não tem mais horário de verão
    private static readonly string[] NomeDoDia = { "domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado" };
    private static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true, PropertyNamingPolicy = JsonNamingPolicy.CamelCase };

    // ---------- horário ----------

    public static List<HorarioDoDia>? LerHorarios(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<List<HorarioDoDia>>(json, Json); }
        catch (JsonException) { return null; }
    }

    public static string? EscreverHorarios(List<HorarioDoDia>? h) => h is null ? null : JsonSerializer.Serialize(h, Json);

    private static bool LerHora(string? texto, out TimeSpan hora) =>
        TimeSpan.TryParseExact(texto ?? "", @"hh\:mm", CultureInfo.InvariantCulture, out hora) && hora < TimeSpan.FromDays(1);

    // Confere o que a dona mandou: um horário por dia, hora no formato 18:30. Devolve a lista limpa, ou o erro.
    public static string? Validar(List<HorarioDoDia>? horarios, out List<HorarioDoDia>? limpos)
    {
        limpos = null;
        if (horarios is null) return null;
        if (horarios.Count > 7 || horarios.Select(h => h.Dia).Distinct().Count() != horarios.Count)
            return "Use um horário para cada dia da semana.";
        foreach (var h in horarios)
        {
            if (h.Dia is < 0 or > 6) return "Dia da semana inválido.";
            if (!LerHora(h.Abre, out var a) || !LerHora(h.Fecha, out var f))
                return $"Confira o horário de {NomeDoDia[h.Dia]} (use o formato 18:00).";
            if (a == f && a != TimeSpan.Zero) return $"No(a) {NomeDoDia[h.Dia]}, a hora de abrir e de fechar estão iguais.";
        }
        limpos = horarios.OrderBy(h => h.Dia).ToList();
        return null;
    }

    // Aberta agora? Sem horário cadastrado: sempre aberta. Dia sem horário: fechada nesse dia.
    public static bool EstaAberta(List<HorarioDoDia>? horarios, DateTime agoraUtc)
    {
        if (horarios is null) return true;
        var local = agoraUtc + Brasilia;
        var hoje = (int)local.DayOfWeek;
        var hora = local.TimeOfDay;
        foreach (var h in horarios)
        {
            if (!LerHora(h.Abre, out var a) || !LerHora(h.Fecha, out var f)) continue;
            var viraNoite = f <= a; // fecha depois da meia-noite (00:00 às 00:00 = 24 horas)
            if (h.Dia == hoje && hora >= a && (viraNoite || hora < f)) return true;
            if (viraNoite && h.Dia == (hoje + 6) % 7 && hora < f) return true; // ainda é a noite de ontem
        }
        return false;
    }

    // "Abre hoje às 18:00" / "Abre sexta às 18:00", para o cliente quando a loja está fechada.
    public static string? QuandoAbre(List<HorarioDoDia>? horarios, DateTime agoraUtc)
    {
        if (horarios is null || horarios.Count == 0) return null;
        var local = agoraUtc + Brasilia;
        for (var n = 0; n < 8; n++)
        {
            var dia = (int)local.AddDays(n).DayOfWeek;
            var h = horarios.FirstOrDefault(x => x.Dia == dia);
            if (h is null || !LerHora(h.Abre, out var a)) continue;
            if (n == 0 && local.TimeOfDay >= a) continue;
            var quando = n == 0 ? "hoje" : n == 1 ? "amanhã" : NomeDoDia[dia];
            return $"Abre {quando} às {h.Abre}.";
        }
        return null;
    }

    // ---------- bairros e taxa ----------

    public static List<TaxaDoBairro> LerBairros(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new();
        try { return JsonSerializer.Deserialize<List<TaxaDoBairro>>(json, Json) ?? new(); }
        catch (JsonException) { return new(); }
    }

    public static string? EscreverBairros(List<TaxaDoBairro> b) => b.Count == 0 ? null : JsonSerializer.Serialize(b, Json);

    public static string? Validar(List<TaxaDoBairro>? bairros, out List<TaxaDoBairro> limpos)
    {
        limpos = new();
        foreach (var b in bairros ?? new())
        {
            var nome = string.Join(' ', (b.Bairro ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries));
            if (nome.Length == 0) continue;
            if (nome.Length > 60) return "Use até 60 letras no nome do bairro.";
            if (b.Taxa < 0 || b.Taxa > TaxaMaxima) return $"A taxa de {nome} precisa ficar entre R$ 0 e R$ {TaxaMaxima:0}.";
            if (limpos.Any(x => Igual(x.Bairro, nome))) return $"O bairro {nome} está repetido.";
            limpos.Add(new TaxaDoBairro(nome, Math.Round(b.Taxa, 2)));
        }
        if (limpos.Count > MaximoDeBairros) return $"Cadastre até {MaximoDeBairros} bairros.";
        limpos = limpos.OrderBy(b => b.Bairro, StringComparer.Create(new CultureInfo("pt-BR"), true)).ToList();
        return null;
    }

    private static bool Igual(string a, string b) =>
        string.Compare(a, b, CultureInfo.GetCultureInfo("pt-BR"), CompareOptions.IgnoreCase | CompareOptions.IgnoreNonSpace) == 0;

    // Taxa para o bairro do cliente. null = a loja não entrega nesse bairro.
    // Sem lista de bairros: a taxa "outros bairros" vale para todos (ou zero, se a loja não pôs taxa).
    public static (decimal? Taxa, string? Bairro) TaxaPara(ConfiguracaoPedidoOnline c, string? bairroDoCliente)
    {
        var bairros = LerBairros(c.TaxasPorBairroJson);
        var nome = string.Join(' ', (bairroDoCliente ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries));
        if (bairros.Count == 0)
            return (c.TaxaOutrosBairros ?? 0, nome.Length == 0 ? null : nome);
        var achado = bairros.FirstOrDefault(b => Igual(b.Bairro, nome));
        if (achado is not null) return (achado.Taxa, achado.Bairro);
        return (c.TaxaOutrosBairros, nome.Length == 0 ? null : nome);
    }
}
