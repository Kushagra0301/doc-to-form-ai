using DocToForm.Api.Data;
using DocToForm.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace DocToForm.Api.Auth;

// Every permission rule in one place:
//
//   Documents   the owner sees and changes them. Anyone with access to a form made from a document
//               may also look at that document (the editor shows it side by side), but not change it.
//   Forms       owner: everything, including sharing and deleting.
//               editor: edit, regenerate sections, publish, see answers.
//               viewer: look at the form and its answers.
//   Filling in  a published form, by its fill access: anyone with the link, anyone signed in,
//               or only the owner and the people it is shared with.
//
// When someone has no access, the API answers 404 as if the item didn't exist, so ids can't be probed.
public sealed class Access(AppDbContext db, CurrentUser user)
{
    public CurrentUser User => user;

    // Forms this person owns or that are shared with them.
    public IQueryable<FormEntity> VisibleForms() =>
        user.IsSignedIn
            ? db.Forms.Where(f => f.OwnerId == user.Id || f.Shares.Any(s => s.Email == user.Email))
            : db.Forms.Where(_ => false);

    public IQueryable<DocumentEntity> OwnedDocuments() =>
        user.IsSignedIn ? db.Documents.Where(d => d.OwnerId == user.Id) : db.Documents.Where(_ => false);

    public FormRole RoleFor(FormEntity form, IEnumerable<FormShare> shares)
    {
        if (!user.IsSignedIn) return FormRole.None;
        if (form.OwnerId == user.Id) return FormRole.Owner;
        return shares.FirstOrDefault(s => s.Email == user.Email)?.Role ?? FormRole.None;
    }

    public async Task<FormRole> RoleForAsync(Guid formId, CancellationToken ct)
    {
        if (!user.IsSignedIn) return FormRole.None;
        var row = await db.Forms.AsNoTracking().Where(f => f.Id == formId)
            .Select(f => new { f.OwnerId, Role = f.Shares.Where(s => s.Email == user.Email).Select(s => (FormRole?)s.Role).FirstOrDefault() })
            .FirstOrDefaultAsync(ct);
        if (row is null) return FormRole.None;
        return row.OwnerId == user.Id ? FormRole.Owner : row.Role ?? FormRole.None;
    }

    // May this person look at the document? (Owner, or through a form made from it.)
    public Task<bool> CanSeeDocumentAsync(Guid documentId, CancellationToken ct) =>
        user.IsSignedIn
            ? db.Documents.AnyAsync(d => d.Id == documentId &&
                (d.OwnerId == user.Id || d.Forms.Any(f => f.OwnerId == user.Id || f.Shares.Any(s => s.Email == user.Email))), ct)
            : Task.FromResult(false);

    public static bool CanFill(FormEntity form, FormRole role, bool signedIn) =>
        form.Status == FormStatus.Published && (role > FormRole.None || form.FillAccess switch
        {
            FillAccess.Anyone => true,
            FillAccess.SignedIn => signedIn,
            _ => false
        });

    // Records an action in the audit log. Saved with the caller's next SaveChanges.
    public void Log(string action, Guid? documentId = null, Guid? formId = null, string? detail = null) =>
        db.Audit.Add(new AuditEvent
        {
            Id = Guid.NewGuid(),
            At = DateTime.UtcNow,
            Actor = user.IsSignedIn ? user.Email : "anonymous",
            Action = action,
            DocumentId = documentId,
            FormId = formId,
            Detail = detail is { Length: > 500 } ? detail[..500] : detail
        });
}
