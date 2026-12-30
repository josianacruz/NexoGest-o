using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;

namespace NexoGestao.Api.Empresas;

public record CriarEmpresaRequest(string Nome, string? Segmento, bool ComandasHabilitadas = true, TipoNegocio? TipoNegocio = null, string? Perfil = null);
public record AtualizarEmpresaRequest(bool ComandasHabilitadas, string? Nome = null, string? Nicho = null, string? WhatsApp = null);
public record ModuloConfigDto(string Modulo, bool Habilitado);
public record AtualizarModulosRequest(List<ModuloConfigDto> Modulos);
public record EscolherTipoRequest(string Perfil);

[ApiController]
[Route("api/empresas")]
[Authorize]
public class EmpresasController : ControllerBase
{
    private readonly AppDbContext _context;

    public EmpresasController(AppDbContext context)
    {
        _context = context;
    }

    private bool EhAdminMaster => AdminMaster.Eh(User, HttpContext?.RequestServices?.GetService<IConfiguration>());
    // Quem é a administradora (para não entrar no teste grátis), mesmo antes de ligar o app autenticador.
    private bool EhContaDaAdministradora => AdminMaster.EstaNaLista(
        User.FindFirstValue(ClaimTypes.Email) ?? User.FindFirstValue(System.IdentityModel.Tokens.Jwt.JwtRegisteredClaimNames.Email),
        HttpContext?.RequestServices?.GetService<IConfiguration>());

    private string UsuarioId =>
        User.FindFirstValue(ClaimTypes.NameIdentifier)
        ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub)
        ?? throw new InvalidOperationException("Usuário não autenticado.");

    [HttpPost]
    public async Task<IActionResult> Criar(CriarEmpresaRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Nome))
            return BadRequest(new { mensagem = "O nome da empresa é obrigatório." });

        var nome = Campos.Limpar(request.Nome);
        if (Campos.NomeDeItem(nome, "o nome do negócio", TamanhoMaximoDoNome) is { } erroNome)
            return BadRequest(new { mensagem = erroNome, campo = "nome" });

        if (request.TipoNegocio is { } tipoPedido && !Enum.IsDefined(tipoPedido))
            return BadRequest(new { mensagem = "Escolha o tipo do seu negócio." });

        // Teste grátis: a primeira loja da pessoa ganha 15 dias. Loja a mais segue a situação das que ela já tem
        // (não dá para ganhar um teste novo abrindo outra loja). A administradora não entra no teste.
        var lojasQueJaTem = await _context.MembrosEmpresa.AsNoTracking()
            .Where(m => m.UsuarioId == UsuarioId && m.Papel == PapelUsuario.Dono)
            .Select(m => new { m.Empresa.TesteAte, m.Empresa.Bloqueada })
            .ToListAsync();
        var admin = EhContaDaAdministradora;
        DateTime? testeAte = admin ? null
            : lojasQueJaTem.Count == 0 ? DateTime.UtcNow.AddDays(TesteGratis.Dias)
            : lojasQueJaTem.Any(l => l.TesteAte is null) ? null
            : lojasQueJaTem.Min(l => l.TesteAte);

        var empresa = new Empresa
        {
            Nome = nome,
            Segmento = request.Segmento,
            ComandasHabilitadas = request.ComandasHabilitadas,
            TipoNegocio = request.TipoNegocio,
            TesteAte = testeAte,
            Bloqueada = !admin && lojasQueJaTem.Any(l => l.Bloqueada),
        };
        _context.Empresas.Add(empresa);

        var membro = new MembroEmpresa
        {
            UsuarioId = UsuarioId,
            Empresa = empresa,
            Papel = PapelUsuario.Dono
        };
        _context.MembrosEmpresa.Add(membro);

        // Sem TipoNegocio informado, a empresa fica sem linhas em ModulosEmpresa —
        // o que, por design (ver TenantControllerBase), equivale a "todos os módulos
        // liberados". Com TipoNegocio, já nasce só com os módulos daquele segmento.
        // Perfil informado no cadastro (ex.: "Deposito", que é Comercio com comandas/entregas) manda nos módulos;
        // sem perfil, vale o padrão do TipoNegocio. Perfil fora da lista escolhível é ignorado.
        var modulosDoPerfil = request.Perfil is not null
            && PerfisDeAcesso.EscolhiveisPelaDona.Contains(request.Perfil, StringComparer.OrdinalIgnoreCase)
            && PerfisDeAcesso.Modulos.TryGetValue(request.Perfil, out var doPerfil) ? doPerfil : null;
        if (string.Equals(request.Perfil, "Entrega", StringComparison.OrdinalIgnoreCase))
        {
            empresa.TipoNegocio = TipoNegocio.Comercio;
            empresa.ExigirCaixaAberto = false; // App Entrega não tem caixa
        }
        if (modulosDoPerfil is not null || (request.TipoNegocio is not null && ModulosPadrao.PorTipoNegocio.TryGetValue(request.TipoNegocio.Value, out modulosDoPerfil)))
        {
            var modulos = modulosDoPerfil!;
            foreach (var modulo in modulos)
            {
                _context.ModulosEmpresa.Add(new ModuloEmpresa { Empresa = empresa, Modulo = modulo, Habilitado = true });
            }
        }

        await _context.SaveChangesAsync();

        var dono = await _context.Users.AsNoTracking().Where(u => u.Id == UsuarioId).Select(u => u.Email).FirstOrDefaultAsync();
        var nomePessoa = await _context.UserClaims.AsNoTracking().Where(c => c.UserId == UsuarioId && c.ClaimType == NexoGestao.Api.Auth.AuthController.ClaimNome).Select(c => c.ClaimValue).FirstOrDefaultAsync();
        await RegistroDeAcessos.GravarAsync(_context, TipoAcesso.LojaCadastrada, UsuarioId, dono, nomePessoa, empresa.Id, empresa.Nome);

        await AvisarAdministradoraAsync(empresa, nomePessoa);
        if (!admin && lojasQueJaTem.Count == 0)
            MandarBoasVindas(empresa, nomePessoa, dono);

        return Ok(new { empresa.Id, empresa.Nome });
    }

    public const int TamanhoMaximoDoNome = 120;

    // Loja nova: avisa a administradora no celular (ntfy, se ligado) e por e-mail (Admin__Emails, pelo Brevo).
    // Nunca atrapalha o cadastro: qualquer falha no aviso fica só no log.
    private async Task AvisarAdministradoraAsync(Empresa empresa, string? nomePessoa)
    {
        if (EhContaDaAdministradora)
            return;
        var servicos = HttpContext?.RequestServices;
        var configuracao = servicos?.GetService<IConfiguration>();
        var alerta = servicos?.GetService<AlertaAdmin>();
        var email = servicos?.GetService<IEnvioDeEmail>();
        var destinos = AdminMaster.Lista(configuracao);
        var mandaEmail = email is not null && email.Configurado && destinos.Count > 0;
        if ((alerta is null || !alerta.Configurado) && !mandaEmail)
            return;

        var totalEmpresas = await _context.Empresas.CountAsync();
        var dono = await _context.Users.AsNoTracking().Where(u => u.Id == UsuarioId).Select(u => new { u.Email, u.PhoneNumber }).FirstOrDefaultAsync();

        if (alerta is not null && alerta.Configurado)
            _ = alerta.EnviarAsync("Nova loja no NexoGestão", $"{empresa.Nome} ({AvisoDeNovaEmpresa.NomeDoRamo(empresa.TipoNegocio)}). Agora são {totalEmpresas} lojas.");

        if (mandaEmail)
        {
            var site = configuracao?["Site:Url"]?.Trim().TrimEnd('/') is { Length: > 0 } u ? u : OrigensPermitidas.Producao[0];
            var msg = AvisoDeNovaEmpresa.Montar(empresa.Nome, empresa.TipoNegocio, nomePessoa, dono?.Email, dono?.PhoneNumber, totalEmpresas, site);
            var envio = email!;
            foreach (var para in destinos)
                _ = Task.Run(() => envio.EnviarAsync(para, msg.Assunto, msg.Texto, msg.Html));
        }
    }

    // E-mail de boas-vindas para quem acabou de cadastrar a primeira loja: primeiros passos, dias de teste e o
    // WhatsApp para contratar. Em segundo plano; nunca atrapalha o cadastro.
    private void MandarBoasVindas(Empresa empresa, string? nomePessoa, string? emailDono)
    {
        if (emailDono is null || TesteGratis.EmailDeTeste(emailDono))
            return;
        var servicos = HttpContext?.RequestServices;
        var email = servicos?.GetService<IEnvioDeEmail>();
        if (email is null || !email.Configurado)
            return;
        var configuracao = servicos?.GetService<IConfiguration>();
        var site = configuracao?["Site:Url"]?.Trim().TrimEnd('/') is { Length: > 0 } u ? u : OrigensPermitidas.Producao[0];
        var msg = TesteGratis.BoasVindas(nomePessoa, empresa.Nome, empresa.TipoNegocio, empresa.TesteAte, site, TesteGratis.WhatsAppDoSuporte(configuracao));
        _ = Task.Run(() => email.EnviarAsync(emailDono, msg.Assunto, msg.Texto, msg.Html));
    }

    [HttpGet("minhas")]
    public async Task<IActionResult> Minhas()
    {
        var admin = EhAdminMaster;
        var usuarioId = UsuarioId;

        // Administrador máster: todas as empresas do sistema (a dela primeiro; as demais com papel "Admin" = modo suporte).
        // Usuário comum: só as empresas de que é membro.
        var empresas = admin
            ? await _context.Empresas
                .Select(e => new
                {
                    e.Id,
                    e.Nome,
                    e.ComandasHabilitadas,
                    e.TipoNegocio,
                    e.Nicho,
                    e.WhatsApp,
                    e.DataCriacao,
                    e.TesteAte,
                    e.Bloqueada,
                    e.Demonstracao,
                    Papel = _context.MembrosEmpresa.Where(m => m.EmpresaId == e.Id && m.UsuarioId == usuarioId).Select(m => m.Papel.ToString()).FirstOrDefault() ?? "Admin",
                    ModulosHabilitados = e.Modulos.Where(mo => mo.Habilitado).Select(mo => mo.Modulo).ToList(),
                    TemConfiguracaoDeModulos = e.Modulos.Any(),
                })
                .OrderBy(e => e.Papel == "Admin").ThenBy(e => e.Nome)
                .ToListAsync()
            : await _context.MembrosEmpresa
                .Where(m => m.UsuarioId == usuarioId)
                .Select(m => new
                {
                    m.Empresa.Id,
                    m.Empresa.Nome,
                    m.Empresa.ComandasHabilitadas,
                    m.Empresa.TipoNegocio,
                    m.Empresa.Nicho,
                    m.Empresa.WhatsApp,
                    m.Empresa.DataCriacao,
                    m.Empresa.TesteAte,
                    m.Empresa.Bloqueada,
                    m.Empresa.Demonstracao,
                    Papel = m.Papel.ToString(),
                    ModulosHabilitados = m.Empresa.Modulos.Where(mo => mo.Habilitado).Select(mo => mo.Modulo).ToList(),
                    TemConfiguracaoDeModulos = m.Empresa.Modulos.Any(),
                })
                .ToListAsync();

        // Empresa sem nenhuma linha em ModulosEmpresa (criada antes desse recurso, ou
        // criada sem TipoNegocio) mantém tudo liberado — não quebra o que já existia.
        var todosOsModulos = ModulosPadrao.TodosOsModulos.Select(m => m.ToString()).ToList();
        var agoraAcesso = DateTime.UtcNow;
        var whatsAppSuporte = TesteGratis.WhatsAppDoSuporte(HttpContext?.RequestServices?.GetService<IConfiguration>());
        var resultado = empresas.Select(e =>
        {
            var reais = (e.TemConfiguracaoDeModulos ? e.ModulosHabilitados : ModulosPadrao.LiberadosSemConfiguracao.ToList()).ToList();
            return new
            {
                e.Id,
                e.Nome,
                e.ComandasHabilitadas,
                TipoNegocio = e.TipoNegocio?.ToString(),
                Nicho = (e.Nicho ?? Nichos.Padrao(e.TipoNegocio)).ToString(),
                e.WhatsApp,
                e.Papel,
                EhAdmin = admin,
                // Loja de demonstração: Configurações esconde a troca de ramo e o tipo de produto.
                e.Demonstracao,
                // Teste grátis: a tela mostra quantos dias faltam e, se acabou, a tela de contratar (a administradora entra sempre).
                Acesso = new
                {
                    Situacao = TesteGratis.Situacao(e.TesteAte, e.Bloqueada, agoraAcesso).ToString(),
                    e.TesteAte,
                    DiasRestantes = TesteGratis.DiasRestantes(e.TesteAte, agoraAcesso),
                    Bloqueia = !admin && TesteGratis.Bloqueia(TesteGratis.Situacao(e.TesteAte, e.Bloqueada, agoraAcesso)),
                    WhatsAppSuporte = whatsAppSuporte,
                },
                // Empresa nova, sem tipo de negócio e sem módulos definidos: o painel pergunta o tipo no primeiro acesso.
                PrecisaEscolherTipo = e.Papel == "Dono" && e.TipoNegocio is null && !e.TemConfiguracaoDeModulos && e.DataCriacao > DateTime.UtcNow.AddDays(-3),
                // O que a empresa realmente tem ligado (é o que a cliente enxerga)…
                ModulosDaEmpresa = reais.Select(m => m.ToString()).ToList(),
                // …e o que ESTA pessoa pode usar: tudo, para o administrador máster; o mesmo da empresa, para os demais.
                Modulos = admin ? todosOsModulos : reais.Select(m => m.ToString()).ToList(),
            };
        });

        return Ok(resultado);
    }

    [HttpPut("{empresaId:int}")]
    public async Task<IActionResult> Atualizar(int empresaId, AtualizarEmpresaRequest request)
    {
        var membro = await _context.MembrosEmpresa
            .FirstOrDefaultAsync(m => m.UsuarioId == UsuarioId && m.EmpresaId == empresaId);

        if (!EhAdminMaster && (membro is null || membro.Papel != PapelUsuario.Dono))
            return Forbid();

        var empresa = await _context.Empresas.FirstOrDefaultAsync(e => e.Id == empresaId);
        if (empresa is null)
            return NotFound();

        // Na loja de demonstração o tipo de produto fica fixo (a tela nem mostra a escolha).
        if (!string.IsNullOrWhiteSpace(request.Nicho) && !empresa.Demonstracao)
        {
            if (!Enum.TryParse<NichoLoja>(request.Nicho, true, out var nicho) || !Enum.IsDefined(nicho))
                return BadRequest(new { mensagem = "Nicho inválido." });
            empresa.Nicho = nicho;
        }

        // WhatsApp da loja: nulo = não mexe; texto vazio = apaga; senão precisa ser um número brasileiro válido.
        if (request.WhatsApp is not null)
        {
            if (string.IsNullOrWhiteSpace(request.WhatsApp))
                empresa.WhatsApp = null;
            else if (WhatsAppUtil.Normalizar(request.WhatsApp) is { } numero)
                empresa.WhatsApp = numero;
            else
                return BadRequest(new { mensagem = "WhatsApp inválido. Use o DDD e o número, por exemplo (11) 91234-5678." });
        }

        empresa.ComandasHabilitadas = request.ComandasHabilitadas;
        if (!string.IsNullOrWhiteSpace(request.Nome))
        {
            // "Nome | frase" vem de Configurações: o | separa as duas partes.
            if (Campos.Limpar(request.Nome) != Campos.Limpar(empresa.Nome) && Campos.NomeDeItem(request.Nome, "o nome da loja", 200, barra: true) is { } erroNome)
                return BadRequest(new { mensagem = erroNome, campo = "nome" });
            empresa.Nome = Campos.Limpar(request.Nome);
        }
        await _context.SaveChangesAsync();

        return Ok(new { empresa.Id, empresa.Nome, empresa.ComandasHabilitadas, Nicho = Nichos.Efetivo(empresa).ToString(), empresa.WhatsApp });
    }

    // Primeiro acesso: o Dono escolhe o tipo do negócio e o menu passa a mostrar só o que esse tipo usa.
    // Vale uma vez (enquanto a empresa não tem tipo); mudanças depois disso ficam com a administradora (Administração).
    [HttpPut("{empresaId:int}/tipo-de-negocio")]
    public async Task<IActionResult> EscolherTipo(int empresaId, EscolherTipoRequest request)
    {
        var membro = await _context.MembrosEmpresa
            .FirstOrDefaultAsync(m => m.UsuarioId == UsuarioId && m.EmpresaId == empresaId);
        if (!EhAdminMaster && (membro is null || membro.Papel != PapelUsuario.Dono))
            return Forbid();

        var perfil = PerfisDeAcesso.EscolhiveisPelaDona.FirstOrDefault(p => string.Equals(p, request.Perfil, StringComparison.OrdinalIgnoreCase));
        if (perfil is null)
            return BadRequest(new { mensagem = "Tipo de negócio inválido. Escolha Beleza, Alimentação, Varejo, Depósito, Serviços gerais ou App Entrega." });

        var empresa = await _context.Empresas.FirstOrDefaultAsync(e => e.Id == empresaId);
        if (empresa is null)
            return NotFound();
        // Loja de demonstração: o ramo fica fixo para quem está mostrando o sistema (só a administradora troca).
        if (empresa.Demonstracao && !EhAdminMaster)
            return Conflict(new { mensagem = "Na loja de demonstração o ramo fica fixo." });
        // A dona pode trocar o ramo depois (quem vende produtos e marcou "salão" no cadastro corrige sozinha em
        // Configurações). Só muda as telas ligadas; nada é apagado.

        await AplicadorDePerfil.AplicarAsync(_context, empresa, perfil);
        return Ok(new { empresaId, Perfil = perfil });
    }

    // Endpoint preparado para o futuro painel administrativo da plataforma definir os
    // módulos de cada empresa. Por ora, só o Dono da própria empresa pode chamá-lo —
    // não há papel de "admin da plataforma" ainda, então isso fica restrito por enquanto.
    [HttpPut("{empresaId:int}/modulos")]
    public async Task<IActionResult> AtualizarModulos(int empresaId, AtualizarModulosRequest request)
    {
        var membro = await _context.MembrosEmpresa
            .FirstOrDefaultAsync(m => m.UsuarioId == UsuarioId && m.EmpresaId == empresaId);

        if (!EhAdminMaster && (membro is null || membro.Papel != PapelUsuario.Dono))
            return Forbid();

        // Empresa antiga sem configuração tem "tudo liberado". Ao ligar ou desligar um módulo só, primeiro grava esse
        // "tudo liberado" em linhas, senão a primeira linha faria todos os outros módulos sumirem.
        if (!await _context.ModulosEmpresa.AnyAsync(m => m.EmpresaId == empresaId))
        {
            foreach (var m in ModulosPadrao.LiberadosSemConfiguracao)
                _context.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = empresaId, Modulo = m, Habilitado = true });
            await _context.SaveChangesAsync();
        }

        foreach (var item in request.Modulos)
        {
            if (!Enum.TryParse<Modulo>(item.Modulo, ignoreCase: true, out var modulo))
                continue;

            var existente = await _context.ModulosEmpresa
                .FirstOrDefaultAsync(m => m.EmpresaId == empresaId && m.Modulo == modulo);

            if (existente is null)
                _context.ModulosEmpresa.Add(new ModuloEmpresa { EmpresaId = empresaId, Modulo = modulo, Habilitado = item.Habilitado });
            else
                existente.Habilitado = item.Habilitado;
        }

        await _context.SaveChangesAsync();

        var modulosAtuais = await _context.ModulosEmpresa
            .Where(m => m.EmpresaId == empresaId && m.Habilitado)
            .Select(m => m.Modulo.ToString())
            .ToListAsync();

        return Ok(new { empresaId, modulos = modulosAtuais });
    }
}
