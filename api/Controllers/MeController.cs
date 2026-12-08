using DocToForm.Api.Auth;
using DocToForm.Api.Contracts;
using Microsoft.AspNetCore.Mvc;

namespace DocToForm.Api.Controllers;

// GET /api/me  -> who the API thinks is signed in. Handy for checking the token wiring.
[ApiController]
[Route("api/me")]
public sealed class MeController(CurrentUser me) : ControllerBase
{
    [HttpGet]
    public MeDto Get() => new(me.Id, me.Email, me.Name);
}
