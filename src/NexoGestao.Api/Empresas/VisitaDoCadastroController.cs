using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using NexoGestao.Api.Data;
using NexoGestao.Api.Domain;
using NexoGestao.Api.Shared;

namespace NexoGestao.Api.Empresas;

// Conta quantas vezes alguém abriu a tela de cadastro (vindo do botão "Teste grátis", de um link, do LinkedIn).
// Não guarda nada de quem visitou: nem e-mail, nem endereço. O site chama uma vez por visita.
[ApiController]
[Route("api/publico/visitas")]
// Página pública (sem login), de propósito: o login obrigatório por padrão não vale aqui.
[Microsoft.AspNetCore.Authorization.AllowAnonymous]
public class VisitaDoCadastroController : ControllerBase
{
    private readonly AppDbContext _context;

    public VisitaDoCadastroController(AppDbContext context) => _context = context;

    [HttpPost("cadastro")]
    [EnableRateLimiting("publico-leitura")]
    public async Task<IActionResult> AbriuCadastro()
    {
        await RegistroDeAcessos.GravarAsync(_context, TipoAcesso.AbriuCadastro);
        return NoContent();
    }
}
