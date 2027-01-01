using NexoGestao.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.ResponseCompression;
using NexoGestao.Api.Shared;
using System.IO.Compression;
using Microsoft.IdentityModel.Tokens;
using System.Text;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;

// Evita um NullReferenceException do próprio .NET ao processar o cabeçalho
// Alt-Svc que a CDN da Shopee devolve (ShopeeMetadataFetcher) — bug conhecido
// no parsing de Alt-Svc malformado, independente da versão HTTP pedida.
AppContext.SetSwitch("System.Net.SocketsHttpHandler.Http3Support", false);

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.

// Enums trafegam como nome (ex.: "Pix"), nunca como número — necessário pro
// FormaPagamentoRecebido do módulo financeiro (e deixa qualquer enum futuro
// legível no corpo da requisição/resposta em vez de um índice arbitrário).
builder.Services.AddControllers(o => o.Filters.Add<NexoGestao.Api.Shared.AcessoBloqueadoFilter>())
    .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()))
    // Campo no formato errado (letra onde é número, data inválida, campo faltando): resposta em português simples,
    // no mesmo formato { mensagem } das outras recusas, em vez do erro técnico em inglês.
    .ConfigureApiBehaviorOptions(options => options.InvalidModelStateResponseFactory = contexto =>
        new Microsoft.AspNetCore.Mvc.BadRequestObjectResult(new
        {
            mensagem = "Algum campo está em branco ou no formato errado (por exemplo, letra onde é número). Confira e tente de novo.",
            campos = contexto.ModelState.Where(e => e.Value?.Errors.Count > 0).Select(e => e.Key.TrimStart('$', '.')).Where(k => k.Length > 0).ToList(),
        }));
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();

var origensPermitidas = NexoGestao.Api.Shared.OrigensPermitidas.Montar(builder.Configuration["Cors:AllowedOrigins"]);

builder.Services.AddCors(options =>
{
    options.AddPolicy("PermitirFrontend", policy =>
    {
        policy.WithOrigins(origensPermitidas)
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

// Compressão das respostas (Brotli quando o navegador aceita, senão gzip): o JSON de listas fica de 3 a 10 vezes menor,
// o que pesa bastante em celular com internet fraca. As respostas usam o token no cabeçalho (não cookie), então é seguro com HTTPS.
builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
    options.Providers.Add<BrotliCompressionProvider>();
    options.Providers.Add<GzipCompressionProvider>();
});
builder.Services.Configure<BrotliCompressionProviderOptions>(o => o.Level = CompressionLevel.Fastest);
builder.Services.Configure<GzipCompressionProviderOptions>(o => o.Level = CompressionLevel.Fastest);

// Conexão com o banco: acrescenta (sem sobrescrever o que já estiver na string) ajustes de estabilidade para o Neon,
// que suspende o banco ocioso e derruba as conexões abertas. Ver ConexaoBanco.
var conexaoPadrao = ConexaoBanco.Ajustar(builder.Configuration.GetConnectionString("DefaultConnection"));
builder.Services.AddDbContext<AppDbContext>(options => options.UseNpgsql(conexaoPadrao));

builder.Services.AddIdentity<IdentityUser, IdentityRole>(o =>
    {
        // Senha errada muitas vezes seguidas na mesma conta trava só essa conta por 15 minutos (o limite por IP
        // sozinho não segura quem tenta de vários endereços). "Esqueci minha senha" destrava na hora.
        o.Lockout.AllowedForNewUsers = true;
        o.Lockout.MaxFailedAccessAttempts = NexoGestao.Api.Auth.AuthController.TentativasAntesDeTravar;
        o.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(NexoGestao.Api.Auth.AuthController.MinutosTravada);
        // Senha: 10+ caracteres, sem obrigar símbolo; recusa senha comum e senha com o e-mail (ver RegraDeSenha).
        NexoGestao.Api.Auth.RegraDeSenha.Aplicar(o.Password);
    })
    .AddEntityFrameworkStores<AppDbContext>()
    .AddPasswordValidator<NexoGestao.Api.Auth.SenhaComumValidator>();
// Hash da senha mais forte (PBKDF2-SHA512, 210 mil rodadas). Senhas antigas são refeitas sozinhas no próximo login.
builder.Services.Configure<PasswordHasherOptions>(o => o.IterationCount = NexoGestao.Api.Auth.RegraDeSenha.RodadasDoHash);

// Usada pra criptografar credenciais de API de afiliados (App Id/App Secret)
// em repouso — nativa do ASP.NET Core, sem serviço externo.
builder.Services.AddDataProtection();

// Nota fiscal preparada e desligada: cofre dos segredos fiscais e ligação com o provedor (Brasil NFe).
// Só chama o provedor quando a loja liga a nota e completa a configuração.
builder.Services.AddSingleton<NexoGestao.Api.Fiscal.SegredoFiscal>();
builder.Services.AddHttpClient<NexoGestao.Api.Fiscal.IProvedorFiscal, NexoGestao.Api.Fiscal.BrasilNFeProvedor>(c => c.Timeout = TimeSpan.FromSeconds(30));
// Reforma tributária e NCM: tabelas oficiais (iguais para todas as lojas) em memória, conferência do cadastro
// fiscal e o robô que baixa a tabela do NCM do Siscomex uma vez por semana.
builder.Services.AddSingleton<NexoGestao.Api.Fiscal.Reforma.CatalogoNcm>();
builder.Services.AddScoped<NexoGestao.Api.Fiscal.Reforma.ConferenciaFiscal>();
builder.Services.AddHttpClient<NexoGestao.Api.Fiscal.Reforma.AtualizadorNcm>(c => { c.Timeout = TimeSpan.FromMinutes(3); c.DefaultRequestHeaders.UserAgent.ParseAdd("NexoGestao/1.0"); });
builder.Services.AddHostedService<NexoGestao.Api.Fiscal.Reforma.AtualizadorNcmService>();

// Aviso no celular (ntfy.sh, grátis) de novas contas e de banco enchendo; só funciona se Alertas__NtfyTopico existir.
builder.Services.AddHttpClient<NexoGestao.Api.Shared.AlertaAdmin>();
builder.Services.AddHostedService<NexoGestao.Api.Shared.MonitorDeUsoService>();
// Monitor da administradora (tela Administração > Monitor): tempos e erros dos pedidos, guardados só na memória.
builder.Services.AddSingleton<NexoGestao.Api.Shared.MonitorDoServidor>();
builder.Services.AddSingleton<NexoGestao.Api.Shared.PresencaOnline>();
// E-mail do "Esqueci minha senha": pelo Brevo (Brevo__ApiKey + Email__Remetente) ou, em servidor que libera, por SMTP.
builder.Services.AddHttpClient<NexoGestao.Api.Shared.IEnvioDeEmail, NexoGestao.Api.Shared.SmtpEnvioDeEmail>(c => c.Timeout = TimeSpan.FromSeconds(15));
// Cidade e estado aproximados de cada entrada, pelo IP (ipgeolocation.io): só consulta se existir Geo__IpGeolocationChave.
builder.Services.AddHttpClient<NexoGestao.Api.Shared.GeoLocalizacao>(c => c.Timeout = TimeSpan.FromSeconds(4));
// Tirar dúvida com IA (DeepSeek): só chama se existir DeepSeek__ApiKey; sem ela, o site fica com a busca grátis.
builder.Services.AddHttpClient<NexoGestao.Api.Ajuda.AssistenteDeDuvidas>(c => c.Timeout = TimeSpan.FromSeconds(20));
builder.Services.AddSingleton<NexoGestao.Api.Ajuda.LimiteDaAjudaIa>();
// Pedido gigante é recusado antes de chegar nas rotas (a maior foto aceita tem bem menos que isso).
builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = 5 * 1024 * 1024);
// Consumo do plano grátis do Neon: só consulta se existirem Neon__ApiKey e Neon__ProjetoId.
builder.Services.AddHttpClient<NexoGestao.Api.Shared.ConsumoNeon>(c => c.Timeout = TimeSpan.FromSeconds(8));
// Dados enviados pelo Render no mês: só consulta se existirem Render__ApiKey e Render__ServicoId.
builder.Services.AddHttpClient<NexoGestao.Api.Shared.ConsumoRender>(c => c.Timeout = TimeSpan.FromSeconds(8));
// Faxina diária da avaliação por foto: expira orçamentos vencidos e apaga fotos com mais de 30 dias (LGPD).
builder.Services.AddHostedService<NexoGestao.Api.Avaliacoes.LimpezaDeAvaliacoesService>();
builder.Services.AddHostedService<NexoGestao.Api.Shared.AvisosDoTesteGratisService>();
builder.Services.AddHostedService<NexoGestao.Api.Produtos.AvisosDeEstoqueService>();
builder.Services.AddHostedService<NexoGestao.Api.ContasReceber.AvisosDeFiadoService>();
builder.Services.AddHttpClient<NexoGestao.Api.Shared.ManterAcordadoService>(c => c.Timeout = TimeSpan.FromSeconds(30));
builder.Services.AddHostedService(sp => sp.GetRequiredService<NexoGestao.Api.Shared.ManterAcordadoService>());

// Lê só o 1º redirecionamento de links curtos do TikTok (vt.tiktok.com) para achar o número do produto;
// AllowAutoRedirect desligado de propósito pra nunca seguir além disso.
builder.Services.AddHttpClient<NexoGestao.Api.Shared.ResolvedorLinkTikTok>(c => c.Timeout = TimeSpan.FromSeconds(6))
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false });

var jwtKey = builder.Configuration["Jwt:Key"]!;
var jwtIssuer = builder.Configuration["Jwt:Issuer"]!;
var jwtAudience = builder.Configuration["Jwt:Audience"]!;

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidateAudience = true,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        ValidIssuer = jwtIssuer,
        ValidAudience = jwtAudience,
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey))
    };
});

// Login obrigatório por padrão: toda rota nova nasce fechada. Só as rotas públicas de propósito (página de agendar,
// cardápio, login, cadastro...) têm [AllowAnonymous]. Antes, uma rota que esquecesse o [Authorize] ficava aberta.
builder.Services.AddAuthorization(options =>
{
    options.FallbackPolicy = new Microsoft.AspNetCore.Authorization.AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build();
});

// HTTPS obrigatório no navegador por 1 ano (o Render já entrega só HTTPS; isto impede o navegador de tentar HTTP).
builder.Services.AddHsts(o =>
{
    o.MaxAge = TimeSpan.FromDays(365);
    o.IncludeSubDomains = false;
    o.Preload = false;
});

// Limite por IP nos endpoints públicos (sem login) — impede spam de
// interesse/agendamento/vaga sem afetar o resto da API.
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

    // Limite geral por IP em TODA a API (auditoria, etapa 2): 300 pedidos por minuto. Uma pessoa usando o sistema fica
    // bem abaixo disso; um robô disparando milhares de pedidos é barrado logo na entrada, sem chegar no banco.
    // Não substitui uma proteção contra ataque grande (ver a proposta do Cloudflare): isso segura abuso de poucos IPs.
    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(contexto =>
        contexto.Request.Path.StartsWithSegments("/health")
            ? RateLimitPartition.GetNoLimiter("saude")
            : RateLimitPartition.GetFixedWindowLimiter("ip:" + (contexto.Connection.RemoteIpAddress?.ToString() ?? "desconhecido"),
                _ => new FixedWindowRateLimiterOptions { PermitLimit = LimiteGeralPorMinuto, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    options.OnRejected = async (context, cancellationToken) =>
    {
        context.HttpContext.Response.ContentType = "application/json";
        await context.HttpContext.Response.WriteAsync(
            "{\"mensagem\":\"Muitas tentativas. Aguarde um instante e tente de novo.\"}",
            cancellationToken);
    };

    // Leitura pública (página da loja, horários livres, novidades): mais folgada, porque a tela adianta pedidos para
    // ficar instantânea e muita gente divide o mesmo IP (rede de operadora, Wi-Fi de salão). Criar coisas continua no
    // limite rígido "publico" abaixo.
    options.AddPolicy("publico-leitura", httpContext => RateLimitPartition.GetFixedWindowLimiter(
        partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "desconhecido",
        factory: _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 120,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
        }));

    // Entrar e criar conta: bloqueia quem tenta adivinhar senhas (10 tentativas por minuto por IP). A renovação da sessão
    // ("refresh") tem folga maior, porque acontece sozinha quando o app abre.
    options.AddPolicy("autenticacao", httpContext => RateLimitPartition.GetFixedWindowLimiter(
        partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "desconhecido",
        factory: _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 10,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
        }));
    options.AddPolicy("autenticacao-renovar", httpContext => RateLimitPartition.GetFixedWindowLimiter(
        partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "desconhecido",
        factory: _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 60,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
        }));

    options.AddPolicy("publico", httpContext => RateLimitPartition.GetFixedWindowLimiter(
        partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "desconhecido",
        factory: _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 15,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
        }));
});

var app = builder.Build();

// Migrations + seed da loja de demonstração rodam DEPOIS que a API já abriu a porta, em segundo
// plano e com novas tentativas: banco acordando/lento (Neon) ou migration demorando nunca segura
// a subida nem faz o Render reprovar o deploy por não abrir a porta a tempo (foi o que derrubou
// os deploys de 24/12/2026, mesmo com o seed já em segundo plano — faltavam as migrations).
// Se algo falhar, fica no log e tenta de novo; a API continua no ar com a versão anterior do banco.
app.Lifetime.ApplicationStarted.Register(() => _ = Task.Run(async () =>
{
    for (var tentativa = 1; tentativa <= 6; tentativa++)
    {
        try
        {
            // Se existir ConnectionStrings:Migracoes (conexão DIRETA do Neon, sem "-pooler"), é ela
            // que aplica as migrations: o pooler não combina com o bloqueio que o EF usa para migrar.
            var conexaoMigracoes = builder.Configuration.GetConnectionString("Migracoes");
            if (!string.IsNullOrWhiteSpace(conexaoMigracoes))
            {
                using var dbMigracao = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(ConexaoBanco.Ajustar(conexaoMigracoes)).Options);
                await dbMigracao.Database.MigrateAsync();
            }
            else
            {
                using var scope = app.Services.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                if ((await db.Database.GetPendingMigrationsAsync()).Any())
                    await db.Database.MigrateAsync();
            }
            break;
        }
        catch (Exception ex)
        {
            app.Logger.LogError(ex, "Migration falhou (tentativa {Tentativa}/6); a API segue no ar e tenta de novo.", tentativa);
            if (tentativa < 6) await Task.Delay(TimeSpan.FromSeconds(15));
        }
    }
    using var scopeSeed = app.Services.CreateScope();
    var dbSeed = scopeSeed.ServiceProvider.GetRequiredService<AppDbContext>();
    await SeedDepositoGm.GarantirAsync(dbSeed, builder.Configuration, app.Logger);
}));

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi().AllowAnonymous();
    app.MapSwaggerUI("swagger", options =>
    {
        options.SwaggerEndpoint("/openapi/v1.json", "NexoGestao API v1");
    });
}

// Render (e outros PaaS) terminam o HTTPS no proxy deles e falam HTTP com o
// container — sem isso, UseHttpsRedirection entra em loop de redirecionamento.
// Aqui só o protocolo (https) vem do proxy. O IP de quem está usando é descoberto logo abaixo por IpDoVisitante,
// porque no Render há mais de um proxy no caminho e o último endereço da lista é o interno do Render.
// Mede tempo e erros de cada pedido para o monitor da administradora (fica por fora de tudo).
NexoGestao.Api.Shared.MonitorDoServidor.Usar(app);

var opcoesProxy = new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedProto,
    ForwardLimit = 1,
};
opcoesProxy.KnownIPNetworks.Clear();
opcoesProxy.KnownProxies.Clear();
app.UseForwardedHeaders(opcoesProxy);
NexoGestao.Api.Shared.IpDoVisitante.Usar(app);

app.UseResponseCompression();

// Proteções do navegador em toda resposta da API (auditoria de segurança, B2). Ver CabecalhosDeSeguranca.
app.Use(async (contexto, proximo) =>
{
    CabecalhosDeSeguranca.Aplicar(contexto);
    await proximo();
});
if (!app.Environment.IsDevelopment())
    app.UseHsts();

// Falha de conexão com o banco (Neon acordando, rede oscilando): em vez de "erro 500" genérico, responde 503 com uma
// mensagem clara e "Retry-After". As telas tentam de novo sozinhas nas leituras e mantêm o que a pessoa digitou.
app.Use(async (contexto, proximo) =>
{
    try
    {
        await proximo();
    }
    catch (Exception ex) when (ConexaoBanco.EhFalhaDeConexao(ex) && !contexto.Response.HasStarted)
    {
        app.Logger.LogWarning(ex, "Falha de conexão com o banco em {Metodo} {Caminho}", contexto.Request.Method, contexto.Request.Path);
        contexto.Response.Clear();
        contexto.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
        contexto.Response.Headers.RetryAfter = "3";
        contexto.Response.ContentType = "application/json";
        await contexto.Response.WriteAsync("{\"mensagem\":\"O servidor está se reconectando ao banco de dados. Tente de novo em alguns segundos. O que você digitou não foi perdido.\"}");
    }
});

app.UseHttpsRedirection();

app.UseCors("PermitirFrontend");

app.UseAuthentication();
app.UseAuthorization();
// "Online agora" na tela Novos clientes: cada pedido de quem está logado marca a hora (só na memória).
app.Use(async (contexto, proximo) =>
{
    var usuario = contexto.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
                  ?? contexto.User.FindFirst("sub")?.Value;
    if (usuario is not null)
        contexto.RequestServices.GetRequiredService<NexoGestao.Api.Shared.PresencaOnline>().Marcar(usuario, DateTime.UtcNow);
    await proximo();
});
app.UseRateLimiter();

app.MapControllers();
app.MapGet("/health", () => Results.Ok("ok")).AllowAnonymous();

// Saúde "de verdade": faz uma consulta mínima ao banco e mede o tempo. Serve para monitorar (ex.: um verificador de
// disponibilidade gratuito) e para conferir a conexão servidor-banco depois de qualquer troca de configuração.
app.MapGet("/health/db", async (AppDbContext db, CancellationToken ct) =>
{
    var relogio = System.Diagnostics.Stopwatch.StartNew();
    try
    {
        await db.Database.ExecuteSqlRawAsync("SELECT 1", ct);
        return Results.Ok(new { banco = "ok", ms = relogio.ElapsedMilliseconds });
    }
    catch (Exception ex) when (ConexaoBanco.EhFalhaDeConexao(ex) || ex is OperationCanceledException)
    {
        return Results.Json(new { banco = "indisponivel", ms = relogio.ElapsedMilliseconds }, statusCode: StatusCodes.Status503ServiceUnavailable);
    }
}).AllowAnonymous();

app.Run();

public partial class Program
{
    public const int LimiteGeralPorMinuto = 300;
}
