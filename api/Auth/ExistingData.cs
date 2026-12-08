using DocToForm.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace DocToForm.Api.Auth;

// Documents and forms created before sign-in existed have no owner, so nobody could see them.
// When the person named in Auth:ExistingDataOwner signs in, they become their owner. This runs on
// their requests until nothing is left without an owner, then never again.
public sealed class ExistingData(RequestDelegate next, IOptions<AuthOptions> options, ILogger<ExistingData> log)
{
    private static volatile bool done;

    public async Task InvokeAsync(HttpContext http, CurrentUser user, AppDbContext db)
    {
        var owner = options.Value.ExistingDataOwner?.Trim().ToLowerInvariant();
        if (!done && !string.IsNullOrEmpty(owner) && user.IsSignedIn && user.Email == owner)
        {
            var docs = await db.Documents.Where(d => d.OwnerId == null)
                .ExecuteUpdateAsync(u => u.SetProperty(d => d.OwnerId, user.Id).SetProperty(d => d.OwnerEmail, user.Email));
            var forms = await db.Forms.Where(f => f.OwnerId == null)
                .ExecuteUpdateAsync(u => u.SetProperty(f => f.OwnerId, user.Id).SetProperty(f => f.OwnerEmail, user.Email));
            if (docs + forms > 0) log.LogInformation("Gave {Docs} documents and {Forms} forms without an owner to {Email}", docs, forms, user.Email);
            done = true;
        }
        await next(http);
    }
}
