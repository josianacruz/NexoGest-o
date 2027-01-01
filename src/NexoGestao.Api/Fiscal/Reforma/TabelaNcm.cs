using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;

namespace NexoGestao.Api.Fiscal.Reforma;

public record ArquivoNcm(string? Vigencia, string? Ato, List<NcmOficial> Itens);

// Lê o arquivo oficial do NCM do Portal Único Siscomex
// (portalunico.siscomex.gov.br/classif/api/publico/nomenclatura/download/json?perfil=PUBLICO).
// Formato: { "Data_Ultima_Atualizacao_NCM": "Vigente em ...", "Ato": "...", "Nomenclaturas": [ { "Codigo": "0101.21.00",
// "Descricao": "-- Reprodutores de raça pura", "Data_Inicio": "01/04/2022", "Data_Fim": "31/12/9999", ... } ] }.
// As descrições vêm em degraus ("- Cavalos:", "-- Outros"): juntamos com as de cima para ficar legível.
public static class LeitorNcm
{
    public static ArquivoNcm Ler(JsonDocument doc)
    {
        var raiz = doc.RootElement;
        string? Texto(JsonElement e, string nome) =>
            e.TryGetProperty(nome, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

        var lista = raiz.TryGetProperty("Nomenclaturas", out var n) && n.ValueKind == JsonValueKind.Array ? n : default;
        var porPrefixo = new Dictionary<string, string>();
        var oitos = new List<(string Codigo, string Desc, string? Ini, string? Fim)>();
        if (lista.ValueKind == JsonValueKind.Array)
        {
            foreach (var e in lista.EnumerateArray())
            {
                var codigo = new string((Texto(e, "Codigo") ?? "").Where(char.IsAsciiDigit).ToArray());
                var desc = Limpar(Texto(e, "Descricao"));
                if (codigo.Length == 0 || desc.Length == 0)
                    continue;
                porPrefixo[codigo] = desc;
                if (codigo.Length == 8)
                    oitos.Add((codigo, desc, Texto(e, "Data_Inicio"), Texto(e, "Data_Fim")));
            }
        }

        var itens = new List<NcmOficial>(oitos.Count);
        var vistos = new HashSet<string>();
        foreach (var (codigo, desc, ini, fim) in oitos)
        {
            if (!vistos.Add(codigo))
                continue;
            var partes = new List<string>();
            foreach (var tamanho in new[] { 2, 4, 5, 6, 7 })
                if (porPrefixo.TryGetValue(codigo[..tamanho], out var d) && (partes.Count == 0 || partes[^1] != d))
                    partes.Add(d.TrimEnd(':'));
            if (partes.Count == 0 || partes[^1] != desc.TrimEnd(':'))
                partes.Add(desc);
            var completa = string.Join(" › ", partes);
            itens.Add(new NcmOficial
            {
                Codigo = codigo,
                Descricao = completa.Length > 1000 ? completa[..1000] : completa,
                DescricaoItem = desc.Length > 300 ? desc[..300] : desc,
                Inicio = Data(ini),
                Fim = Data(fim),
            });
        }
        return new ArquivoNcm(Texto(raiz, "Data_Ultima_Atualizacao_NCM"), Texto(raiz, "Ato"), itens);
    }

    private static string Limpar(string? d) => (d ?? "").Trim().TrimStart('-', ' ').Trim();

    private static DateOnly? Data(string? texto) =>
        DateOnly.TryParseExact(texto, "dd/MM/yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;
}

public record NcmAchado(string Codigo, string Formatado, string Descricao, string DescricaoItem, bool Vigente);

// A tabela do NCM em memória (uns 10 mil códigos, poucos MB), lida do banco na primeira busca e de novo depois de
// cada atualização. Serve todas as lojas, porque é a tabela oficial, igual para todo mundo.
public class CatalogoNcm
{
    private readonly IServiceScopeFactory _escopos;
    private volatile List<(NcmOficial Ncm, string Normal)>? _itens;
    private readonly SemaphoreSlim _trava = new(1, 1);

    public CatalogoNcm(IServiceScopeFactory escopos) => _escopos = escopos;

    public void Esquecer() => _itens = null;

    public static string Formatar(string codigo) =>
        codigo.Length == 8 ? $"{codigo[..4]}.{codigo[4..6]}.{codigo[6..]}" : codigo;

    public static bool Vigente(NcmOficial n, DateOnly hoje) =>
        (n.Inicio is null || n.Inicio <= hoje) && (n.Fim is null || n.Fim >= hoje);

    private async Task<List<(NcmOficial Ncm, string Normal)>> Itens(CancellationToken ct)
    {
        if (_itens is { } pronto)
            return pronto;
        await _trava.WaitAsync(ct);
        try
        {
            if (_itens is { } pronto2)
                return pronto2;
            using var escopo = _escopos.CreateScope();
            var db = escopo.ServiceProvider.GetRequiredService<AppDbContext>();
            var lista = await db.NcmsOficiais.AsNoTracking().ToListAsync(ct);
            _itens = lista.Select(n => (n, TextoFiscal.Normalizar(n.Descricao))).ToList();
            return _itens;
        }
        finally
        {
            _trava.Release();
        }
    }

    public async Task<bool> CarregadoAsync(CancellationToken ct = default) => (await Itens(ct)).Count > 0;

    public async Task<NcmOficial?> AcharAsync(string? codigo, CancellationToken ct = default)
    {
        if (codigo is null || codigo.Length != 8)
            return null;
        foreach (var (n, _) in await Itens(ct))
            if (n.Codigo == codigo)
                return n;
        return null;
    }

    public async Task<List<NcmAchado>> BuscarAsync(string? texto, int maximo = 10, CancellationToken ct = default)
    {
        var itens = await Itens(ct);
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow);
        var digitos = new string((texto ?? "").Where(char.IsAsciiDigit).ToArray());
        IEnumerable<NcmOficial> achados;
        if (digitos.Length >= 2 && digitos.Length == new string((texto ?? "").Where(c => !char.IsWhiteSpace(c) && c != '.').ToArray()).Length)
        {
            achados = itens.Where(x => x.Ncm.Codigo.StartsWith(digitos)).Select(x => x.Ncm);
        }
        else
        {
            var palavras = TextoFiscal.Palavras(texto);
            if (palavras.Count == 0)
                return new();
            achados = itens
                .Select(x => (x.Ncm, Nota: Nota(x.Ncm, x.Normal, palavras)))
                .Where(x => x.Nota > 0)
                .OrderByDescending(x => x.Nota)
                .ThenBy(x => x.Ncm.Descricao.Length)
                .Select(x => x.Ncm);
        }
        return achados
            .Where(n => Vigente(n, hoje))
            .Take(maximo)
            .Select(n => new NcmAchado(n.Codigo, Formatar(n.Codigo), n.Descricao, n.DescricaoItem, true))
            .ToList();
    }

    // Palavra no próprio item vale mais que palavra só no capítulo; todas as palavras juntas valem mais ainda.
    private static int Nota(NcmOficial n, string normal, List<string> palavras)
    {
        var item = TextoFiscal.Normalizar(n.DescricaoItem);
        var nota = 0;
        var todas = true;
        foreach (var p in palavras)
        {
            if (item.Contains(p)) nota += 3;
            else if (normal.Contains(p)) nota += 1;
            else todas = false;
        }
        return nota == 0 ? 0 : nota + (todas ? 4 : 0);
    }

    /// <summary>
    /// O nome do produto combina com a descrição oficial do NCM? true = combina; false = os NCMs que a busca acha
    /// pelo nome são de outro grupo (aviso para conferir); null = não dá para saber (nome genérico demais).
    /// </summary>
    public async Task<bool?> CombinaComNomeAsync(string nome, NcmOficial ncm, CancellationToken ct = default)
    {
        var palavras = TextoFiscal.Palavras(nome);
        if (palavras.Count == 0)
            return null;
        var desc = TextoFiscal.Normalizar(ncm.Descricao);
        if (palavras.Any(desc.Contains))
            return true;
        var sugestoes = await BuscarAsync(nome, 10, ct);
        if (sugestoes.Count == 0)
            return null;
        return sugestoes.Any(s => s.Codigo[..4] == ncm.Codigo[..4]) ? true : false;
    }
}
