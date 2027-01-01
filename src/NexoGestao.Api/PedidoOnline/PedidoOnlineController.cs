using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Pix;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.PedidoOnline;

public record ConfigPedidoOnlineRequest(
    bool Ativo,
    bool AceitaNoLocal,
    bool AceitaRetirar,
    bool AceitaEntrega,
    string? Aviso,
    string? CorCardapio = null,
    bool? ConfirmarPrimeiroPedidoDaMesa = null, // sem valor (tela antiga): fica como estava
    string? LinkDaLoja = null, // sem valor: fica como estava (ou é gerado pelo nome da loja)
    RegrasEntregaRequest? Entrega = null, // sem valor (tela antiga): fica como estava
    FidelidadeRequest? Fidelidade = null); // sem valor (tela antiga): fica como estava

// A cada Pedidos pedidos pelo site do mesmo celular, o próximo ganha Desconto reais.
public record FidelidadeRequest(bool Ativa, int Pedidos, decimal Desconto);

// Pedido mínimo, bairros com taxa, taxa dos outros bairros, horário (null = a qualquer hora) e confirmação de 18 anos.
public record RegrasEntregaRequest(decimal? PedidoMinimo, List<TaxaDoBairro>? Bairros, decimal? TaxaOutrosBairros,
    List<HorarioDoDia>? Horarios, bool ConfirmarIdade,
    int? TempoEntregaMin = null, int? TempoEntregaMax = null); // "30 a 45 min" que o cliente vê na página do pedido

// A dona liga o pedido pelo site e escolhe como o cliente recebe. A chave Pix fica no Pix da loja (/pix), que vale para o sistema todo.
[ApiController]
[Route("api/empresas/{empresaId:int}/pedido-online")]
[Authorize]
public class PedidoOnlineController : TenantControllerBase
{
    public PedidoOnlineController(AppDbContext context) : base(context) { }

    [HttpGet]
    public async Task<IActionResult> Obter(int empresaId)
    {
        var autorizada = await ObterEmpresaDonoAsync(empresaId, Modulo.Comandas);
        if (autorizada is null)
            return Forbid();
        var config = await Context.ConfiguracoesPedidoOnline.FirstOrDefaultAsync(c => c.EmpresaId == autorizada.Value)
                     ?? new ConfiguracaoPedidoOnline { EmpresaId = autorizada.Value };
        // Loja que ligou antes de existir o link com nome: ganha o seu agora (só quem já tem configuração salva).
        if (config.Id != 0 && string.IsNullOrEmpty(config.LinkDaLoja))
        {
            var nome = await Context.Empresas.AsNoTracking().Where(e => e.Id == autorizada.Value).Select(e => e.Nome).FirstAsync();
            await LinkDaLoja.GarantirAsync(Context, config, nome);
            await Context.SaveChangesAsync();
        }
        var tipo = await Context.Empresas.AsNoTracking().Where(e => e.Id == autorizada.Value).Select(e => e.TipoNegocio).FirstAsync();
        if (config.Id == 0 && tipo == TipoNegocio.Comercio)
            config.ConfirmarIdade = true; // depósito começa pedindo a confirmação de 18 anos
        return Ok(Resposta(config, await PixDaLoja.ObterAsync(Context, autorizada.Value) is not null, tipo == TipoNegocio.Comercio));
    }

    [HttpPut]
    public async Task<IActionResult> Salvar(int empresaId, ConfigPedidoOnlineRequest request)
    {
        var autorizada = await ObterEmpresaDonoAsync(empresaId, Modulo.Comandas);
        if (autorizada is null)
            return Forbid();
        var empresa = await Context.Empresas.FirstAsync(e => e.Id == autorizada.Value);
        if (empresa.TipoNegocio == TipoNegocio.Beleza)
            return BadRequest(new { mensagem = "No salão o pedido pelo celular fica na página de agendar." });
        var deposito = empresa.TipoNegocio == TipoNegocio.Comercio; // depósito não tem "comer aqui"
        if (request.Ativo && !((request.AceitaNoLocal && !deposito) || request.AceitaRetirar || request.AceitaEntrega))
            return BadRequest(new { mensagem = deposito ? "Escolha Retirar ou Entrega para o cliente receber o pedido." : "Escolha pelo menos um jeito de o cliente receber o pedido." });

        var config = await Context.ConfiguracoesPedidoOnline.FirstOrDefaultAsync(c => c.EmpresaId == autorizada.Value);
        if (config is null)
        {
            config = new ConfiguracaoPedidoOnline { EmpresaId = autorizada.Value };
            Context.ConfiguracoesPedidoOnline.Add(config);
        }
        config.Ativo = request.Ativo;
        config.AceitaNoLocal = request.AceitaNoLocal;
        config.AceitaRetirar = request.AceitaRetirar;
        config.AceitaEntrega = request.AceitaEntrega;
        var aviso = (request.Aviso ?? "").Trim();
        config.Aviso = aviso.Length == 0 ? null : aviso.Length > 200 ? aviso[..200] : aviso;
        var cor = (request.CorCardapio ?? "").Trim();
        config.CorCardapio = cor.Length == 0 ? null
            : System.Text.RegularExpressions.Regex.IsMatch(cor, "^#[0-9a-fA-F]{6}$") ? cor.ToLowerInvariant()
            : config.CorCardapio; // cor inválida não apaga a que já estava
        if (request.ConfirmarPrimeiroPedidoDaMesa is bool confirmar)
            config.ConfirmarPrimeiroPedidoDaMesa = confirmar;
        if (request.LinkDaLoja is not null)
        {
            var link = PedidoOnline.LinkDaLoja.Normalizar(request.LinkDaLoja);
            if (PedidoOnline.LinkDaLoja.Problema(link) is { } problema)
                return BadRequest(new { mensagem = problema });
            if (await PedidoOnline.LinkDaLoja.EmUsoAsync(Context, link, autorizada.Value))
                return BadRequest(new { mensagem = "Esse link já é de outra loja. Tente com o nome da cidade ou do bairro junto." });
            config.LinkDaLoja = link;
        }
        if (request.Entrega is { } regras)
        {
            if (regras.PedidoMinimo is < 0 or > 10000)
                return BadRequest(new { mensagem = "Confira o pedido mínimo." });
            if (regras.TaxaOutrosBairros is < 0 or > RegrasDaEntrega.TaxaMaxima)
                return BadRequest(new { mensagem = $"A taxa precisa ficar entre R$ 0 e R$ {RegrasDaEntrega.TaxaMaxima:0}." });
            if (RegrasDaEntrega.Validar(regras.Bairros, out var bairros) is { } erroBairro)
                return BadRequest(new { mensagem = erroBairro });
            if (RegrasDaEntrega.Validar(regras.Horarios, out var horarios) is { } erroHorario)
                return BadRequest(new { mensagem = erroHorario });
            config.PedidoMinimo = regras.PedidoMinimo is > 0 ? Math.Round(regras.PedidoMinimo.Value, 2) : null;
            config.TaxasPorBairroJson = RegrasDaEntrega.EscreverBairros(bairros);
            config.TaxaOutrosBairros = regras.TaxaOutrosBairros is { } t ? Math.Round(t, 2) : null;
            config.HorariosJson = RegrasDaEntrega.EscreverHorarios(horarios);
            config.ConfirmarIdade = regras.ConfirmarIdade;
            if (regras.TempoEntregaMin is < 0 or > 600 || regras.TempoEntregaMax is < 0 or > 600)
                return BadRequest(new { mensagem = "O tempo da entrega precisa ficar entre 1 e 600 minutos." });
            var tMin = regras.TempoEntregaMin is > 0 ? regras.TempoEntregaMin : null;
            var tMax = regras.TempoEntregaMax is > 0 ? regras.TempoEntregaMax : null;
            if (tMin is not null && tMax is not null && tMax < tMin)
                (tMin, tMax) = (tMax, tMin);
            config.TempoEntregaMin = tMin;
            config.TempoEntregaMax = tMax;
        }
        if (request.Fidelidade is { } fid)
        {
            if (fid.Ativa && (fid.Pedidos < PedidoOnline.Fidelidade.PedidosMinimos || fid.Pedidos > PedidoOnline.Fidelidade.PedidosMaximos))
                return BadRequest(new { mensagem = $"Na fidelidade, escolha de {PedidoOnline.Fidelidade.PedidosMinimos} a {PedidoOnline.Fidelidade.PedidosMaximos} pedidos." });
            if (fid.Ativa && (fid.Desconto <= 0 || fid.Desconto > PedidoOnline.Fidelidade.DescontoMaximo))
                return BadRequest(new { mensagem = $"Na fidelidade, o desconto precisa ficar entre R$ 0,01 e R$ {PedidoOnline.Fidelidade.DescontoMaximo:0}." });
            config.FidelidadeAtiva = fid.Ativa;
            if (fid.Pedidos >= PedidoOnline.Fidelidade.PedidosMinimos && fid.Pedidos <= PedidoOnline.Fidelidade.PedidosMaximos)
                config.FidelidadePedidos = fid.Pedidos;
            if (fid.Desconto > 0 && fid.Desconto <= PedidoOnline.Fidelidade.DescontoMaximo)
                config.FidelidadeDesconto = Math.Round(fid.Desconto, 2);
        }
        await PedidoOnline.LinkDaLoja.GarantirAsync(Context, config, empresa.Nome);
        await Context.SaveChangesAsync();
        return Ok(Resposta(config, await PixDaLoja.ObterAsync(Context, autorizada.Value) is not null, deposito));
    }

    private static object Resposta(ConfiguracaoPedidoOnline c, bool temPix, bool deposito = false) => new
    {
        Deposito = deposito,
        c.Ativo,
        c.AceitaNoLocal,
        c.AceitaRetirar,
        c.AceitaEntrega,
        c.Aviso,
        c.CorCardapio,
        c.ConfirmarPrimeiroPedidoDaMesa,
        c.LinkDaLoja,
        TemPix = temPix,
        Fidelidade = new { Ativa = c.FidelidadeAtiva, Pedidos = c.FidelidadePedidos, Desconto = c.FidelidadeDesconto },
        Entrega = new
        {
            c.PedidoMinimo,
            Bairros = RegrasDaEntrega.LerBairros(c.TaxasPorBairroJson),
            c.TaxaOutrosBairros,
            Horarios = RegrasDaEntrega.LerHorarios(c.HorariosJson),
            c.ConfirmarIdade,
            c.TempoEntregaMin,
            c.TempoEntregaMax,
        },
    };
}
