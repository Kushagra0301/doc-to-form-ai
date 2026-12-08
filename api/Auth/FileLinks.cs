using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;

namespace DocToForm.Api.Auth;

// Signed links to an original file, valid for a few minutes, like an Azure SAS link.
// The document preview is an <iframe> and "Open file" is a plain link, and neither can send a
// sign-in header, so the API hands out a link that carries its own short-lived permission.
public sealed class FileLinks(IOptions<AuthOptions> options, TimeProvider clock)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(10);

    public string Create(Guid documentId, bool download)
    {
        var expires = clock.GetUtcNow().Add(Lifetime).ToUnixTimeSeconds();
        var sig = Sign(documentId, download, expires);
        return $"/api/documents/{documentId}/file?{(download ? "download=true&" : "")}expires={expires}&sig={sig}";
    }

    public bool IsValid(Guid documentId, bool download, long expires, string? sig)
    {
        if (string.IsNullOrEmpty(sig) || expires < clock.GetUtcNow().ToUnixTimeSeconds()) return false;
        var expected = Encoding.ASCII.GetBytes(Sign(documentId, download, expires));
        var given = Encoding.ASCII.GetBytes(sig);
        return CryptographicOperations.FixedTimeEquals(expected, given);
    }

    private string Sign(Guid documentId, bool download, long expires)
    {
        // A key of its own, derived from the signing key, so a file link can never pass as a sign-in token.
        var key = HMACSHA256.HashData(Encoding.UTF8.GetBytes(options.Value.SigningKey), "file-links"u8);
        var payload = Encoding.UTF8.GetBytes($"{documentId:N}|{(download ? 1 : 0)}|{expires.ToString(CultureInfo.InvariantCulture)}");
        return Convert.ToHexStringLower(HMACSHA256.HashData(key, payload));
    }
}
