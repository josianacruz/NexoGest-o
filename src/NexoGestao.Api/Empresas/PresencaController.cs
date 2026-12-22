using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace NexoGestao.Api.Empresas;

// Sinal de "estou com o sistema aberto". A hora já é marcada no caminho de todo pedido de quem está logado (Program.cs);
// esta rota só existe para o site avisar quando a pessoa está parada olhando a tela, sem buscar nada.
[ApiController]
[Route("api/presenca")]
[Authorize]
public class PresencaController : ControllerBase
{
    [HttpPost]
    public IActionResult Sinal() => NoContent();
}
