using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;

namespace DocToForm.Api.Auth;

// How the API knows who is calling.
//
// People sign in with Google on the web app (Next.js). The web app keeps their session in an
// httpOnly cookie and, for each call to this API, hands the browser a short-lived token (5 minutes)
// that it signs with SigningKey. This API checks that token: signature, issuer, audience and expiry.
// Google's own tokens never reach the browser or this API.
public sealed class AuthOptions
{
    public const string Section = "Auth";

    public string Issuer { get; set; } = "doc-to-form-web";
    public string Audience { get; set; } = "doc-to-form-api";

    // Shared with the web app (API_TOKEN_SECRET there). At least 32 characters. Never committed.
    public string SigningKey { get; set; } = "";

    // Documents and forms made before sign-in existed have no owner. The first time this person
    // signs in, they become the owner of all of them.
    public string? ExistingDataOwner { get; set; }

    public SymmetricSecurityKey Key()
    {
        if (Encoding.UTF8.GetByteCount(SigningKey) < 32)
            throw new InvalidOperationException("Auth:SigningKey must be set and at least 32 characters long.");
        return new SymmetricSecurityKey(Encoding.UTF8.GetBytes(SigningKey));
    }

    // What a token must satisfy to be accepted.
    public TokenValidationParameters ValidationParameters() => new()
    {
        ValidIssuer = Issuer,
        ValidAudience = Audience,
        IssuerSigningKey = Key(),
        ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
        RequireExpirationTime = true,
        ClockSkew = TimeSpan.FromSeconds(30),
        NameClaimType = "email"
    };
}

// The person making the request, read from the checked token. Anonymous when there is no token
// (people filling in a public form).
public sealed class CurrentUser(IHttpContextAccessor http)
{
    private ClaimsPrincipal? User => http.HttpContext?.User;

    public bool IsSignedIn => User?.Identity?.IsAuthenticated == true && Id.Length > 0;

    // Google's stable account id ("sub"). Emails can change; this can't.
    public string Id => User?.FindFirstValue("sub") ?? "";

    public string Email => (User?.FindFirstValue("email") ?? "").Trim().ToLowerInvariant();

    public string? Name => User?.FindFirstValue("name");
}
