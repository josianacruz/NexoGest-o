using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Produtos;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.PedidoOnline;

public record MudarEtapaRequest(EtapaPedido? Etapa, string? Entregador = null, int? EntregadorId = null);
public record EntregadorRequest(string? Nome, string? Telefone);

// Etapas do pedido pelo site e entregas com motoboy.
// - A loja muda a etapa (Recebido, Preparando, Pronto/Saiu para entrega, Entregue) e o cliente vê na página do pedido.
// - Na entrega, a loja diz quem levou: o sistema cria um link só daquele motoboy, sem login, com o mínimo para entregar.
// - O painel mostra o que está na cozinha, o que está a caminho (quem levou e há quanto tempo) e o que já foi entregue hoje.
[ApiController]
[Route("api/empresas/{empresaId:int}/entregas")]
[Authorize]
public class EntregasController : TenantControllerBase
{
    public const int MaximoNomeEntregador = 60;

    public EntregasController(AppDbContext context) : base(context) { }

    [HttpGet]
    public async Task<IActionResult> Painel(int empresaId)
    {
        var autorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (autorizada is null)
            return Forbid();

        var inicioDoDia = DateTime.SpecifyKind(DateTime.UtcNow.AddHours(-3).Date.AddHours(3), DateTimeKind.Utc); // 00:00 de Brasília
        await ApagarPontosVelhosAsync();
        var lidas = await Context.Comandas.AsNoTracking()
            .Where(c => c.Modo == ModoPedido.Entrega
                        && ((c.Status == StatusComanda.Aberta && c.Etapa != EtapaPedido.Entregue)
                            || (c.Etapa == EtapaPedido.Pronto && c.SaiuEm >= inicioDoDia.AddDays(-1))
                            || (c.Etapa == EtapaPedido.Entregue && c.EntregueEm >= inicioDoDia)))
            .OrderBy(c => c.Numero)
            .Select(c => new
            {
                c.Id,
                c.Numero,
                c.NomeCliente,
                c.Celular,
                c.Endereco,
                c.Bairro,
                c.TaxaEntrega,
                c.DescontoFidelidade,
                c.Observacao,
                c.Etapa,
                c.Status,
                c.Entregador,
                c.CodigoEntregador,
                c.EntregadorId,
                TelefoneEntregador = c.EntregadorCadastrado != null ? c.EntregadorCadastrado.Telefone : null,
                c.DataAbertura,
                c.PreparandoEm,
                c.SaiuEm,
                c.EntregueEm,
                c.PagarPorPix,
                c.ClienteAvisouPix,
                c.LatitudeMotoboy,
                c.LongitudeMotoboy,
                c.LocalizacaoEm,
                Itens = c.Itens.Select(i => new { i.Quantidade, i.Produto.Preco, i.Produto.FaixasPrecoJson }).ToList(),
            })
            .Take(200)
            .ToListAsync();

        var pedidos = lidas.Select(c => new
        {
            c.Id,
            c.Numero,
            c.NomeCliente,
            c.Celular,
            c.Endereco,
            c.Bairro,
            c.TaxaEntrega,
            c.Observacao,
            c.Etapa,
            fechada = c.Status == StatusComanda.Fechada,
            c.Entregador,
            c.CodigoEntregador,
            c.EntregadorId,
            c.TelefoneEntregador,
            c.DataAbertura,
            c.PreparandoEm,
            c.SaiuEm,
            c.EntregueEm,
            c.PagarPorPix,
            c.ClienteAvisouPix,
            motoboyAgora = c.Etapa == EtapaPedido.Pronto && c.LatitudeMotoboy is { } lat && c.LongitudeMotoboy is { } lng
                           && c.LocalizacaoEm is { } em && DateTime.UtcNow - em <= EntregaPublicaController.TempoDoPontoValer
                ? new { latitude = lat, longitude = lng, em = c.LocalizacaoEm }
                : null,
            c.DescontoFidelidade,
            total = c.TaxaEntrega - c.DescontoFidelidade + c.Itens.Sum(i => PrecoPorQuantidade.Total(i.Preco, PrecoPorQuantidade.Ler(i.FaixasPrecoJson), i.Quantidade)),
        }).ToList();

        // Nomes já usados nos últimos 30 dias, para a loja escolher o motoboy com um toque.
        var desde = DateTime.UtcNow.AddDays(-30);
        var motoboys = (await Context.Comandas.AsNoTracking()
                .Where(c => c.Entregador != null && c.SaiuEm >= desde)
                .OrderByDescending(c => c.SaiuEm)
                .Select(c => c.Entregador!)
                .Take(200)
                .ToListAsync())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(10)
            .ToList();

        return Ok(new
        {
            naCozinha = pedidos.Where(p => p.Etapa is EtapaPedido.Recebido or EtapaPedido.Preparando),
            prontosEsperando = pedidos.Where(p => p.Etapa == EtapaPedido.AguardandoMotoboy),
            aCaminho = pedidos.Where(p => p.Etapa == EtapaPedido.Pronto),
            entregues = pedidos.Where(p => p.Etapa == EtapaPedido.Entregue).OrderByDescending(p => p.EntregueEm),
            motoboys,
            entregadores = await ListarCadastradosAsync(),
        });
    }

    // Ninguém guarda onde o motoboy esteve: ponto de pedido que já não está a caminho, ou de link vencido, é apagado.
    private async Task ApagarPontosVelhosAsync()
    {
        var limite = DateTime.UtcNow - EntregaPublicaController.ValidadeDoLink;
        var velhas = await Context.Comandas
            .Where(c => c.LocalizacaoEm != null && (c.Etapa != EtapaPedido.Pronto || c.SaiuEm == null || c.SaiuEm < limite))
            .Take(100)
            .ToListAsync();
        if (velhas.Count == 0) return;
        foreach (var c in velhas) c.ApagarLocalizacao();
        await Context.SaveChangesAsync();
    }

    // ---------- relatório de entregas: quem levou, quantas, quanto tempo na rua ----------
    // de/ate são dias de Brasília (aaaa-mm-dd). Conta só pedidos entregues, pelo horário em que foram entregues.
    [HttpGet("relatorio")]
    public async Task<IActionResult> Relatorio(int empresaId, string? de = null, string? ate = null)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas) is null)
            return Forbid();
        var hoje = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-3));
        var diaDe = DateOnly.TryParse(de, out var d1) ? d1 : hoje;
        var diaAte = DateOnly.TryParse(ate, out var d2) ? d2 : diaDe;
        if (diaAte < diaDe) (diaDe, diaAte) = (diaAte, diaDe);
        if (diaAte.DayNumber - diaDe.DayNumber > 92)
            return BadRequest(new { mensagem = "Escolha no máximo 3 meses de uma vez." });

        var inicio = DateTime.SpecifyKind(diaDe.ToDateTime(TimeOnly.MinValue).AddHours(3), DateTimeKind.Utc);
        var fim = DateTime.SpecifyKind(diaAte.AddDays(1).ToDateTime(TimeOnly.MinValue).AddHours(3), DateTimeKind.Utc);

        var lidas = await Context.Comandas.AsNoTracking()
            .Where(c => c.Modo == ModoPedido.Entrega && c.Etapa == EtapaPedido.Entregue
                        && c.EntregueEm >= inicio && c.EntregueEm < fim)
            .OrderBy(c => c.EntregueEm)
            .Select(c => new
            {
                c.Numero,
                c.NomeCliente,
                c.Entregador,
                c.DataAbertura,
                c.SaiuEm,
                c.EntregueEm,
                c.TaxaEntrega,
                c.DescontoFidelidade,
                Itens = c.Itens.Select(i => new { i.Quantidade, i.Produto.Preco, i.Produto.FaixasPrecoJson }).ToList(),
            })
            .Take(2000)
            .ToListAsync();

        static int? Minutos(DateTime? a, DateTime? b) =>
            a is { } x && b is { } y && y >= x ? (int)Math.Round((y - x).TotalMinutes) : null;

        var entregas = lidas.Select(c => new RelatorioEntrega(
            c.Numero,
            c.NomeCliente,
            string.IsNullOrWhiteSpace(c.Entregador) ? "Sem motoboy" : c.Entregador!,
            c.SaiuEm,
            c.EntregueEm,
            Minutos(c.SaiuEm, c.EntregueEm),
            Minutos(c.DataAbertura, c.EntregueEm),
            c.TaxaEntrega - c.DescontoFidelidade + c.Itens.Sum(i => PrecoPorQuantidade.Total(i.Preco, PrecoPorQuantidade.Ler(i.FaixasPrecoJson), i.Quantidade)))).ToList();

        return Ok(new
        {
            de = diaDe.ToString("yyyy-MM-dd"),
            ate = diaAte.ToString("yyyy-MM-dd"),
            resumo = ResumoDe(entregas),
            porMotoboy = entregas.GroupBy(e => e.Motoboy, StringComparer.OrdinalIgnoreCase)
                .Select(g => new { motoboy = g.First().Motoboy, resumo = ResumoDe(g.ToList()) })
                .OrderByDescending(g => g.resumo.Entregas),
            entregas = entregas.OrderByDescending(e => e.EntregueEm).Take(300),
        });
    }

    public record RelatorioEntrega(int Numero, string? Cliente, string Motoboy, DateTime? SaiuEm, DateTime? EntregueEm,
        int? MinutosNaRua, int? MinutosDoPedido, decimal Total);

    public record ResumoEntregas(int Entregas, int? MediaNaRua, int? MediaDoPedido, RelatorioEntrega? MaisDemorada,
        RelatorioEntrega? MaisRapida, decimal Valor);

    public static ResumoEntregas ResumoDe(IReadOnlyList<RelatorioEntrega> e)
    {
        var naRua = e.Where(x => x.MinutosNaRua is not null).ToList();
        var pedido = e.Where(x => x.MinutosDoPedido is not null).ToList();
        return new ResumoEntregas(
            e.Count,
            naRua.Count == 0 ? null : (int)Math.Round(naRua.Average(x => x.MinutosNaRua!.Value)),
            pedido.Count == 0 ? null : (int)Math.Round(pedido.Average(x => x.MinutosDoPedido!.Value)),
            naRua.OrderByDescending(x => x.MinutosNaRua).FirstOrDefault(),
            naRua.OrderBy(x => x.MinutosNaRua).FirstOrDefault(),
            e.Sum(x => x.Total));
    }

    // ---------- tela da cozinha: só pedidos, itens, observação e o botão Pronto ----------
    // Sem preço, sem nome/telefone do cliente, sem endereço e sem caixa. É a única parte
    // que o papel Cozinha consegue chamar (liberaCozinha); dona/caixa também podem abrir.
    [HttpGet("cozinha")]
    public async Task<IActionResult> Cozinha(int empresaId)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas, liberaCozinha: true) is null)
            return Forbid();

        var pedidos = await Context.Comandas.AsNoTracking()
            .Where(c => c.Status == StatusComanda.Aberta && c.Modo != null
                        && (c.Etapa == EtapaPedido.Recebido || c.Etapa == EtapaPedido.Preparando))
            .OrderBy(c => c.DataAbertura)
            .Select(c => new
            {
                c.Id,
                c.Numero,
                c.DataAbertura,
                c.Modo,
                c.Mesa,
                c.Observacao,
                Itens = c.Itens.Select(i => new { Nome = i.Produto.Nome + (i.Gelada == true ? " (gelada)" : i.Gelada == false ? " (natural)" : ""), i.Quantidade }),
            })
            .Take(100)
            .ToListAsync();
        return Ok(pedidos);
    }

    [HttpPut("cozinha/{comandaId:int}/pronto")]
    public async Task<IActionResult> CozinhaPronto(int empresaId, int comandaId)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas, liberaCozinha: true) is null)
            return Forbid();

        var comanda = await Context.Comandas.FirstOrDefaultAsync(c => c.Id == comandaId);
        if (comanda is null || comanda.Status != StatusComanda.Aberta || comanda.Modo is null)
            return NotFound(new { mensagem = "Pedido não encontrado." });
        if (comanda.Etapa is not (EtapaPedido.Recebido or EtapaPedido.Preparando))
            return Ok(new { comanda.Id, comanda.Etapa }); // toque repetido: já estava pronto

        var agora = DateTime.UtcNow;
        comanda.PreparandoEm ??= agora;
        // Entrega: pronto na bancada, esperando o motoboy (o caixa diz quem leva e o link nasce aí).
        // Retirada/mesa: pronto para o cliente pegar.
        comanda.Etapa = comanda.Modo == ModoPedido.Entrega ? EtapaPedido.AguardandoMotoboy : EtapaPedido.Pronto;
        if (comanda.Etapa == EtapaPedido.Pronto)
            comanda.SaiuEm ??= agora;
        await Context.SaveChangesAsync();
        return Ok(new { comanda.Id, comanda.Etapa });
    }

    [HttpPut("{comandaId:int}/etapa")]
    public async Task<IActionResult> MudarEtapa(int empresaId, int comandaId, MudarEtapaRequest request)
    {
        var autorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (autorizada is null)
            return Forbid();
        if (request.Etapa is null || !Enum.IsDefined(request.Etapa.Value))
            return BadRequest(new { mensagem = "Escolha a etapa do pedido." });

        var comanda = await Context.Comandas.FirstOrDefaultAsync(c => c.Id == comandaId);
        if (comanda is null)
            return NotFound(new { mensagem = "Pedido não encontrado." });
        if (comanda.Modo is null)
            return BadRequest(new { mensagem = "Só os pedidos feitos pelo site têm etapas para o cliente acompanhar." });

        var etapa = request.Etapa.Value;
        var agora = DateTime.UtcNow;
        var codigoAntes = comanda.CodigoEntregador;
        var ehEntrega = comanda.Modo == ModoPedido.Entrega;

        if (etapa == EtapaPedido.AguardandoMotoboy)
        {
            if (!ehEntrega)
                return BadRequest(new { mensagem = "Só pedido para entregar espera o motoboy." });
            // Pronto na bancada: ainda não saiu, então o link do motoboy não vale.
            comanda.CodigoEntregador = null;
            comanda.Entregador = null;
            comanda.EntregadorId = null;
            comanda.SaiuEm = null;
            comanda.EntregueEm = null;
        }
        else if (etapa == EtapaPedido.Pronto && ehEntrega)
        {
            Entregador? cadastrado = null;
            if (request.EntregadorId is { } entregadorId)
            {
                // O filtro por empresa garante que só acha entregador desta loja.
                cadastrado = await Context.Entregadores.FirstOrDefaultAsync(e => e.Id == entregadorId && e.Ativo);
                if (cadastrado is null)
                    return BadRequest(new { mensagem = "Esse entregador não está mais cadastrado. Escolha outro." });
            }
            var nome = cadastrado?.Nome ?? Limpar(request.Entregador);
            if (nome is null)
                return BadRequest(new { mensagem = "Diga quem vai levar o pedido." });
            if (nome.Length > MaximoNomeEntregador)
                return BadRequest(new { mensagem = $"Use até {MaximoNomeEntregador} letras no nome do motoboy." });
            // Outro motoboy (ou o pedido voltou e saiu de novo): link novo, e o antigo para de abrir.
            if (comanda.CodigoEntregador is null || comanda.Etapa != EtapaPedido.Pronto
                || !string.Equals(comanda.Entregador, nome, StringComparison.OrdinalIgnoreCase))
            {
                comanda.CodigoEntregador = PedidoOnlinePublicoController.NovoCodigo();
                comanda.SaiuEm = agora;
            }
            comanda.Entregador = nome;
            comanda.EntregadorId = cadastrado?.Id;
            comanda.EntregueEm = null;
        }
        else if (etapa == EtapaPedido.Pronto)
        {
            comanda.SaiuEm ??= agora;
            comanda.EntregueEm = null;
        }
        else if (etapa == EtapaPedido.Entregue)
        {
            comanda.SaiuEm ??= agora;
            comanda.EntregueEm ??= agora;
        }
        else
        {
            // Voltou para a cozinha: o link do motoboy deixa de valer.
            comanda.CodigoEntregador = null;
            comanda.Entregador = null;
            comanda.EntregadorId = null;
            comanda.SaiuEm = null;
            comanda.EntregueEm = null;
        }
        if (etapa >= EtapaPedido.Preparando)
            comanda.PreparandoEm ??= agora;
        else
            comanda.PreparandoEm = null;

        // O ponto do motoboy só vale com o pedido a caminho e com o mesmo link.
        if (etapa != EtapaPedido.Pronto || !ehEntrega || comanda.CodigoEntregador != codigoAntes)
            comanda.ApagarLocalizacao();

        comanda.Etapa = etapa;
        await Context.SaveChangesAsync();

        var telefone = comanda.EntregadorId is { } idCadastrado
            ? await Context.Entregadores.Where(e => e.Id == idCadastrado).Select(e => e.Telefone).FirstOrDefaultAsync()
            : null;
        return Ok(new { comanda.Id, comanda.Etapa, comanda.Entregador, comanda.EntregadorId, telefoneEntregador = telefone, comanda.CodigoEntregador, comanda.SaiuEm, comanda.EntregueEm });
    }

    // ---------- cadastro de entregadores (nome e WhatsApp), só desta loja ----------

    private async Task<List<EntregadorResposta>> ListarCadastradosAsync() =>
        await Context.Entregadores.AsNoTracking()
            .Where(e => e.Ativo)
            .OrderBy(e => e.Nome)
            .Select(e => new EntregadorResposta(e.Id, e.Nome, e.Telefone))
            .Take(100)
            .ToListAsync();

    public record EntregadorResposta(int Id, string Nome, string Telefone);

    [HttpGet("entregadores")]
    public async Task<IActionResult> ListarEntregadores(int empresaId)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas) is null)
            return Forbid();
        return Ok(await ListarCadastradosAsync());
    }

    [HttpPost("entregadores")]
    public async Task<IActionResult> CriarEntregador(int empresaId, EntregadorRequest request)
    {
        var autorizada = await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas);
        if (autorizada is null)
            return Forbid();
        if (Validar(request, out var nome, out var telefone) is { } erro)
            return BadRequest(new { mensagem = erro });
        if (await Context.Entregadores.CountAsync(e => e.Ativo) >= 100)
            return BadRequest(new { mensagem = "Você já tem 100 entregadores. Remova algum para cadastrar outro." });

        // Mesmo WhatsApp já cadastrado: atualiza o nome em vez de duplicar.
        var existente = await Context.Entregadores.FirstOrDefaultAsync(e => e.Telefone == telefone);
        if (existente is not null)
        {
            existente.Nome = nome;
            existente.Ativo = true;
            await Context.SaveChangesAsync();
            return Ok(new EntregadorResposta(existente.Id, existente.Nome, existente.Telefone));
        }
        var novo = new Entregador { EmpresaId = autorizada.Value, Nome = nome, Telefone = telefone };
        Context.Entregadores.Add(novo);
        await Context.SaveChangesAsync();
        return Ok(new EntregadorResposta(novo.Id, novo.Nome, novo.Telefone));
    }

    [HttpPut("entregadores/{entregadorId:int}")]
    public async Task<IActionResult> EditarEntregador(int empresaId, int entregadorId, EntregadorRequest request)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas) is null)
            return Forbid();
        var entregador = await Context.Entregadores.FirstOrDefaultAsync(e => e.Id == entregadorId && e.Ativo);
        if (entregador is null)
            return NotFound(new { mensagem = "Entregador não encontrado." });
        if (Validar(request, out var nome, out var telefone) is { } erro)
            return BadRequest(new { mensagem = erro });
        if (await Context.Entregadores.AnyAsync(e => e.Id != entregadorId && e.Ativo && e.Telefone == telefone))
            return BadRequest(new { mensagem = "Já tem outro entregador com esse WhatsApp." });
        entregador.Nome = nome;
        entregador.Telefone = telefone;
        await Context.SaveChangesAsync();
        return Ok(new EntregadorResposta(entregador.Id, entregador.Nome, entregador.Telefone));
    }

    [HttpDelete("entregadores/{entregadorId:int}")]
    public async Task<IActionResult> RemoverEntregador(int empresaId, int entregadorId)
    {
        if (await ObterEmpresaAutorizadaAsync(empresaId, Modulo.Comandas) is null)
            return Forbid();
        var entregador = await Context.Entregadores.FirstOrDefaultAsync(e => e.Id == entregadorId && e.Ativo);
        if (entregador is null)
            return NotFound(new { mensagem = "Entregador não encontrado." });
        entregador.Ativo = false;
        await Context.SaveChangesAsync();
        return Ok(new { removido = true });
    }

    private static string? Validar(EntregadorRequest request, out string nome, out string telefone)
    {
        nome = Limpar(request.Nome) ?? "";
        telefone = "";
        if (nome.Length == 0)
            return "Diga o nome do entregador.";
        if (nome.Length > MaximoNomeEntregador)
            return $"Use até {MaximoNomeEntregador} letras no nome.";
        if (Campos.NomeDeItem(nome, "o nome", MaximoNomeEntregador) is { } erroNome)
            return erroNome;
        if (string.IsNullOrWhiteSpace(request.Telefone))
            return "Coloque o WhatsApp do entregador, com DDD.";
        if (Campos.TelefoneOpcional(request.Telefone) is { } erroTelefone)
            return erroTelefone;
        telefone = WhatsAppUtil.Normalizar(request.Telefone)!;
        return null;
    }

    private static string? Limpar(string? texto)
    {
        var t = string.Join(' ', (texto ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));
        t = new string(t.Where(c => !char.IsControl(c)).ToArray());
        return t.Length == 0 ? null : t;
    }
}
