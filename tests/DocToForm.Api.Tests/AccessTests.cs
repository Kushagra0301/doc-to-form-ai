using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using DocToForm.Api.Auth;
using DocToForm.Api.Domain;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace DocToForm.Api.Tests;

public class AccessTests
{
    private static readonly AuthOptions Options = new() { SigningKey = "a-test-key-that-is-long-enough-for-hs256-and-hs512-0123456789-abcdefghij" };

    // A token shaped like the ones the web app's /api/auth/token hands out.
    private static string Token(AuthOptions? signWith = null, string? audience = null, string? issuer = null,
        DateTime? expires = null, string alg = SecurityAlgorithms.HmacSha256)
    {
        var o = signWith ?? Options;
        var now = DateTime.UtcNow;
        var handler = new JwtSecurityTokenHandler();
        return handler.WriteToken(handler.CreateJwtSecurityToken(
            issuer: issuer ?? o.Issuer,
            audience: audience ?? o.Audience,
            subject: new ClaimsIdentity([new Claim("sub", "google-123"), new Claim("email", "ana@example.com")]),
            notBefore: (expires ?? now.AddMinutes(5)).AddMinutes(-10),
            expires: expires ?? now.AddMinutes(5),
            issuedAt: (expires ?? now.AddMinutes(5)).AddMinutes(-10),
            signingCredentials: new SigningCredentials(o.Key(), alg)));
    }

    private static bool Accepted(string token)
    {
        try
        {
            new JwtSecurityTokenHandler { MapInboundClaims = false }.ValidateToken(token, Options.ValidationParameters(), out _);
            return true;
        }
        catch (SecurityTokenException) { return false; }
        catch (ArgumentException) { return false; }
    }

    [Fact]
    public void A_token_from_the_web_app_is_accepted() => Assert.True(Accepted(Token()));

    [Fact]
    public void An_expired_token_is_refused() => Assert.False(Accepted(Token(expires: DateTime.UtcNow.AddMinutes(-2))));

    [Fact]
    public void A_token_for_another_audience_is_refused() => Assert.False(Accepted(Token(audience: "some-other-api")));

    [Fact]
    public void A_token_from_another_issuer_is_refused() => Assert.False(Accepted(Token(issuer: "accounts.google.com")));

    [Fact]
    public void A_token_signed_with_another_key_is_refused() =>
        Assert.False(Accepted(Token(new AuthOptions { SigningKey = "someone-elses-key-that-is-also-long-enough-0123" })));

    [Fact]
    public void A_token_with_another_algorithm_is_refused() =>
        Assert.False(Accepted(Token(alg: SecurityAlgorithms.HmacSha512)));

    [Fact]
    public void A_short_signing_key_stops_the_api_from_starting() =>
        Assert.Throws<InvalidOperationException>(() => new AuthOptions { SigningKey = "too-short" }.Key());

    // ---------- Signed file links ----------

    private sealed class Clock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private static (FileLinks links, Clock clock) Links()
    {
        var clock = new Clock(new DateTimeOffset(2026, 12, 8, 9, 0, 0, TimeSpan.Zero));
        return (new FileLinks(Microsoft.Extensions.Options.Options.Create(Options), clock), clock);
    }

    private static (long expires, string sig) Parse(string url)
    {
        var q = System.Web.HttpUtility.ParseQueryString(new Uri("http://x" + url).Query);
        return (long.Parse(q["expires"]!), q["sig"]!);
    }

    [Fact]
    public void A_file_link_works_until_it_expires()
    {
        var (links, clock) = Links();
        var id = Guid.NewGuid();
        var (expires, sig) = Parse(links.Create(id, download: false));

        Assert.True(links.IsValid(id, false, expires, sig));
        clock.Now += FileLinks.Lifetime + TimeSpan.FromSeconds(1);
        Assert.False(links.IsValid(id, false, expires, sig));
    }

    [Fact]
    public void A_file_link_only_opens_its_own_document_and_mode()
    {
        var (links, _) = Links();
        var id = Guid.NewGuid();
        var (expires, sig) = Parse(links.Create(id, download: false));

        Assert.False(links.IsValid(Guid.NewGuid(), false, expires, sig));
        Assert.False(links.IsValid(id, true, expires, sig));
        Assert.False(links.IsValid(id, false, expires + 3600, sig)); // can't stretch the expiry
        Assert.False(links.IsValid(id, false, expires, sig[..^1] + (sig[^1] == '0' ? '1' : '0')));
        Assert.False(links.IsValid(id, false, expires, null));
    }

    // ---------- Who may fill in a form ----------

    private static FormEntity Form(FillAccess fill, FormStatus status = FormStatus.Published) =>
        new() { Id = Guid.NewGuid(), Title = "T", SchemaJson = "{}", Status = status, FillAccess = fill };

    [Theory]
    //          fill access          role              signed in  may fill
    [InlineData(FillAccess.Anyone,   FormRole.None,    false,     true)]
    [InlineData(FillAccess.SignedIn, FormRole.None,    false,     false)]
    [InlineData(FillAccess.SignedIn, FormRole.None,    true,      true)]
    [InlineData(FillAccess.Shared,   FormRole.None,    true,      false)]
    [InlineData(FillAccess.Shared,   FormRole.Viewer,  true,      true)]
    [InlineData(FillAccess.Shared,   FormRole.Owner,   true,      true)]
    public void Fill_access_decides_who_can_answer(FillAccess fill, FormRole role, bool signedIn, bool expected) =>
        Assert.Equal(expected, Access.CanFill(Form(fill), role, signedIn));

    [Fact]
    public void Nobody_fills_in_a_draft() =>
        Assert.False(Access.CanFill(Form(FillAccess.Anyone, FormStatus.Draft), FormRole.Owner, true));
}
