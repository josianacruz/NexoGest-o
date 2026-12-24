using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;

namespace NexoGestao.Api.Shared;

public abstract class TenantControllerBase : ControllerBase
{
    protected readonly AppDbContext Context;

    protected TenantControllerBase(AppDbContext context)
    {
        Context = context;
    }

    protected string UsuarioId =>
        User.FindFirstValue(ClaimTypes.NameIdentifier)
        ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub)
        ?? throw new InvalidOperationException("Usuário não autenticado.");

    /// <summary>
    /// Igual a <see cref="ObterEmpresaAutorizadaAsync"/>, mas só para quem é Dono da empresa.
    /// Usado em áreas sensíveis (ex.: Afiliados: links, comissões e credencial do worker),
    /// já que os papéis Gerente/Atendente ainda não têm permissões próprias.
    /// </summary>
    protected Task<int?> ObterEmpresaDonoAsync(int empresaIdSolicitada, Modulo? moduloRequerido = null) =>
        AutorizarAsync(empresaIdSolicitada, moduloRequerido, soDono: true);

    /// <summary>
    /// Confirma que o usuário pertence à empresa e, quando <paramref name="moduloRequerido"/>
    /// é informado, que o módulo está habilitado para ela — bloqueando tanto o acesso pela
    /// API quanto (indiretamente) qualquer tela que dependa desses endpoints. Empresas sem
    /// nenhuma configuração de módulos (criadas antes desse recurso) continuam com tudo
    /// liberado, pra não quebrar o que já existia.
    /// </summary>
    // liberaCozinha: só os endpoints da tela da cozinha (pedidos/itens/Pronto) aceitam o papel Cozinha;
    // todo o resto é recusado para ela, mesmo chamando a API direto.
    protected Task<int?> ObterEmpresaAutorizadaAsync(int empresaIdSolicitada, Modulo? moduloRequerido = null, bool liberaCozinha = false) =>
        AutorizarAsync(empresaIdSolicitada, moduloRequerido, soDono: false, liberaCozinha);

    // Papel de quem está chamando nesta empresa (preenchido por AutorizarAsync; administradora máster = Dono).
    protected PapelUsuario PapelAtual { get; private set; } = PapelUsuario.Atendente;

    // Toda a decisão sai de UMA consulta (antes eram até três idas ao banco em cada chamada da API, e esta checagem
    // roda em praticamente todas): pertence à empresa? é Dono? a empresa tem módulos configurados? o módulo está ligado?
    // Administrador máster (Admin:Emails): acesso a qualquer empresa, a todos os módulos, como Dono — para testes e suporte.
    protected bool EhAdminMaster => AdminMaster.Eh(User, HttpContext?.RequestServices?.GetService<IConfiguration>());

    // Cabeçalho que o site manda quando a administradora está em "Ver como a cliente" (o padrão ao entrar numa loja).
    // Com ele, a administradora passa pela MESMA trava de módulos da dona: o que a loja não tem é recusado também para ela.
    public const string CabecalhoVerComoCliente = "X-Ver-Como-Cliente";

    protected bool AdminVendoComoCliente =>
        HttpContext?.Request?.Headers.TryGetValue(CabecalhoVerComoCliente, out var v) == true && v.ToString() == "1";

    private async Task<int?> AutorizarAsync(int empresaIdSolicitada, Modulo? moduloRequerido, bool soDono, bool liberaCozinha = false)
    {
        if (EhAdminMaster)
        {
            PapelAtual = PapelUsuario.Dono;
            var empresa = await Context.Empresas.AsNoTracking()
                .Where(e => e.Id == empresaIdSolicitada)
                .Select(e => new
                {
                    TemConfiguracao = Context.ModulosEmpresa.Any(mo => mo.EmpresaId == e.Id),
                    Ligados = Context.ModulosEmpresa.Where(mo => mo.EmpresaId == e.Id && mo.Habilitado).Select(mo => mo.Modulo).ToList(),
                })
                .FirstOrDefaultAsync();
            if (empresa is null)
                return null;
            if (moduloRequerido is { } m && AdminVendoComoCliente && !ModuloLiberado(m, empresa.TemConfiguracao, empresa.Ligados.Contains(m)))
                return null;
            Context.EmpresaAtualId = empresaIdSolicitada;
            return empresaIdSolicitada;
        }

        var usuario = UsuarioId;
        var exigeModulo = moduloRequerido is not null;
        var modulo = moduloRequerido ?? default;

        var linha = await Context.MembrosEmpresa
            .AsNoTracking()
            .Where(m => m.UsuarioId == usuario && m.EmpresaId == empresaIdSolicitada)
            .Select(m => new
            {
                m.Papel,
                EhDono = m.Papel == PapelUsuario.Dono,
                TesteAte = Context.Empresas.Where(e => e.Id == empresaIdSolicitada).Select(e => e.TesteAte).FirstOrDefault(),
                Bloqueada = Context.Empresas.Any(e => e.Id == empresaIdSolicitada && e.Bloqueada),
                TemConfiguracao = Context.ModulosEmpresa.Any(mo => mo.EmpresaId == empresaIdSolicitada),
                Habilitado = exigeModulo && Context.ModulosEmpresa.Any(mo => mo.EmpresaId == empresaIdSolicitada && mo.Modulo == modulo && mo.Habilitado),
            })
            .FirstOrDefaultAsync();

        if (linha is null)
            return null;

        // Teste grátis acabou ou a administradora bloqueou: recusa (o AcessoBloqueadoFilter troca por 402 com explicação).
        if (TesteGratis.Bloqueia(TesteGratis.Situacao(linha.TesteAte, linha.Bloqueada, DateTime.UtcNow)))
        {
            HttpContext?.Items.TryAdd(TesteGratis.ChaveBloqueio, true);
            return null;
        }

        PapelAtual = linha.Papel;

        if (soDono && !linha.EhDono)
            return null;

        // Acessos por função: a cozinha só entra nos endpoints dela; o caixa vende/recebe/fecha e
        // acompanha entregas, sem relatórios do dono (Financeiro), divulgação nem agenda/serviços.
        if (linha.Papel == PapelUsuario.Cozinha && !liberaCozinha)
            return null;
        if (linha.Papel == PapelUsuario.Caixa && moduloRequerido is { } moduloDoCaixa
            && moduloDoCaixa is not (Modulo.Vendas or Modulo.Comandas or Modulo.Clientes or Modulo.Produtos or Modulo.Cobrancas))
            return null;

        if (exigeModulo && !ModuloLiberado(modulo, linha.TemConfiguracao, linha.Habilitado))
            return null;

        Context.EmpresaAtualId = empresaIdSolicitada;
        return empresaIdSolicitada;
    }

    // A regra única do módulo, igual para a dona e para a administradora em "Ver como a cliente".
    // Módulos de ligação explícita (Afiliados) não valem por padrão em empresa sem configuração de módulos.
    private static bool ModuloLiberado(Modulo modulo, bool temConfiguracao, bool habilitado)
    {
        if (!temConfiguracao)
            return !ModulosPadrao.SoComLigacaoExplicita.Contains(modulo);
        return habilitado;
    }
}
