using System.Text.Json;
using DocToForm.Api.Ai;
using DocToForm.Api.Auth;
using DocToForm.Api.Contracts;
using DocToForm.Api.Data;
using DocToForm.Api.Domain;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace DocToForm.Api.Controllers;

// Every endpoint needs a signed-in user except the three a person filling in a form uses:
// reading a published form, sending answers, and the sample. Permission rules: Auth/Access.cs.
[ApiController]
[Route("api/forms")]
public sealed class FormsController(
    AppDbContext db,
    Access access,
    IFormGenerator generator,
    IWebHostEnvironment env,
    ILogger<FormsController> log) : ControllerBase
{
    private CurrentUser Me => access.User;

    // GET /api/forms  -> forms I own or that are shared with me
    [HttpGet]
    public async Task<List<FormSummaryDto>> List(CancellationToken ct)
    {
        var forms = await access.VisibleForms().AsNoTracking()
            .OrderByDescending(f => f.UpdatedAt)
            .Select(f => new
            {
                Form = f,
                DocumentName = f.Document != null ? f.Document.FileName : null,
                Shared = f.Shares.Where(s => s.Email == Me.Email).Select(s => (FormRole?)s.Role).FirstOrDefault()
            })
            .ToListAsync(ct);

        return forms.Select(x =>
        {
            var def = Read(x.Form.SchemaJson);
            var role = x.Form.OwnerId == Me.Id ? FormRole.Owner : x.Shared ?? FormRole.None;
            return new FormSummaryDto(x.Form.Id, x.Form.Title, x.Form.Status.ToString(), x.Form.Version,
                x.Form.DocumentId, x.DocumentName, def.Sections.Count,
                def.Sections.Sum(s => s.Fields.Count(f => f.Type != FieldType.StaticText)),
                x.Form.UpdatedAt, x.Form.PublishedAt, RoleName(role), x.Form.OwnerEmail);
        }).ToList();
    }

    // GET /api/forms/{id}
    // People with a role get the whole form. Anyone else gets it only if it is published and its
    // fill access lets them in, and then without the link to the source document.
    [HttpGet("{id:guid}")]
    [AllowAnonymous]
    public async Task<ActionResult<FormDetailDto>> Get(Guid id, CancellationToken ct)
    {
        var x = await db.Forms.AsNoTracking().Include(f => f.Shares)
            .Where(f => f.Id == id)
            .Select(f => new { Form = f, DocumentName = f.Document != null ? f.Document.FileName : null })
            .FirstOrDefaultAsync(ct);
        if (x is null) return NotFound();

        var role = access.RoleFor(x.Form, x.Form.Shares);
        if (role > FormRole.None) return ToDetail(x.Form, x.DocumentName, Read(x.Form.SchemaJson), role);

        if (x.Form.Status != FormStatus.Published) return NotFound();
        if (Access.CanFill(x.Form, role, Me.IsSignedIn))
            // Only what the fill page needs: not the owner's email, the source document or questions turned off.
            return ToDetail(x.Form, null, Read(x.Form.SchemaJson).ForFilling(), FormRole.None) with
            {
                DocumentId = null, Issues = [], OwnerEmail = null, AiModel = null, CreatedAt = x.Form.PublishedAt ?? x.Form.UpdatedAt
            };

        // Published but not open to this person: say what would let them in.
        return Me.IsSignedIn
            ? Problem(statusCode: 403, title: "This form is shared with specific people",
                detail: $"You are signed in as {Me.Email}, which hasn't been given access. Ask the form's owner to share it with you.")
            : Problem(statusCode: 401, title: "Sign in to fill in this form", detail: "The owner of this form asks people to sign in first.");
    }

    // GET /api/forms/sample  -> a hand-made form for the DAPA-HFpEF protocol, for UI work without AI.
    [HttpGet("sample")]
    [AllowAnonymous]
    public async Task<ActionResult<FormDefinition>> Sample(CancellationToken ct)
    {
        var path = Path.Combine(env.ContentRootPath, "Samples", "dapa-hfpef.form.json");
        if (!System.IO.File.Exists(path)) return NotFound();
        await using var stream = System.IO.File.OpenRead(path);
        return (await JsonSerializer.DeserializeAsync<FormDefinition>(stream, Json.Options, ct))!;
    }

    // POST /api/forms  -> create a form from a definition (duplicate, JSON import, the sample)
    [HttpPost]
    [RequestSizeLimit(4 * 1024 * 1024)]
    public async Task<ActionResult<FormDetailDto>> Create(CreateFormRequest req, CancellationToken ct)
    {
        var def = FormNormalizer.Normalize(req.Definition);
        string? docName = null;
        if (req.DocumentId is Guid docId)
        {
            // Linking to a document needs access to it, or anyone could attach themselves to someone else's file.
            if (!await access.CanSeeDocumentAsync(docId, ct))
                return Problem(statusCode: 400, title: "Unknown document", detail: "documentId does not exist.");
            docName = await db.Documents.Where(d => d.Id == docId).Select(d => d.FileName).FirstAsync(ct);
        }

        var now = DateTime.UtcNow;
        var form = new FormEntity
        {
            Id = Guid.NewGuid(),
            DocumentId = req.DocumentId,
            Title = def.Title,
            SchemaJson = JsonSerializer.Serialize(def, Json.Options),
            CreatedAt = now,
            UpdatedAt = now,
            OwnerId = Me.Id,
            OwnerEmail = Me.Email
        };
        db.Forms.Add(form);
        access.Log("form.created", req.DocumentId, form.Id, def.Title);
        await db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(Get), new { id = form.Id }, ToDetail(form, docName, def, FormRole.Owner));
    }

    // PUT /api/forms/{id}  -> save the edited definition (owner or editor).
    // Saving is allowed with validation issues (it's a draft); they are returned so the editor can show them.
    // Editing a published form starts a new version, which has to be published again.
    [HttpPut("{id:guid}")]
    public async Task<ActionResult<FormDetailDto>> Update(Guid id, UpdateFormRequest req, CancellationToken ct)
    {
        var form = await db.Forms.Include(f => f.Document).Include(f => f.Shares).FirstOrDefaultAsync(f => f.Id == id, ct);
        if (form is null) return NotFound();
        var role = access.RoleFor(form, form.Shares);
        if (role == FormRole.None) return NotFound();
        if (role < FormRole.Editor) return CannotEdit();

        var def = FormNormalizer.Normalize(req.Definition);
        if (form.Status == FormStatus.Published)
        {
            form.Version++;
            form.Status = FormStatus.Draft;
            form.PublishedAt = null;
            access.Log("form.new_version", form.DocumentId, form.Id, $"v{form.Version}");
        }
        form.Title = def.Title;
        form.SchemaJson = JsonSerializer.Serialize(def, Json.Options);
        form.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return ToDetail(form, form.Document?.FileName, def, role);
    }

    // POST /api/forms/validate  -> check a definition without saving it
    [HttpPost("validate")]
    public ActionResult<List<ValidationIssue>> Validate(UpdateFormRequest req) =>
        FormValidator.ValidateDefinition(FormNormalizer.Normalize(req.Definition));

    // POST /api/forms/{id}/sections/{sectionId}/regenerate  (owner or editor)
    // Asks the AI to redo one section. Returns the new section; the editor decides whether to keep it.
    [HttpPost("{id:guid}/sections/{sectionId}/regenerate")]
    [EnableRateLimiting("ai")]
    public async Task<ActionResult<FormSection>> RegenerateSection(Guid id, string sectionId, RegenerateSectionRequest? req, CancellationToken ct)
    {
        var form = await db.Forms.AsNoTracking().Include(f => f.Document).Include(f => f.Shares).FirstOrDefaultAsync(f => f.Id == id, ct);
        if (form is null) return NotFound();
        var role = access.RoleFor(form, form.Shares);
        if (role == FormRole.None) return NotFound();
        if (role < FormRole.Editor) return CannotEdit();
        if (form.Document is null)
            return Problem(statusCode: 400, title: "No source document", detail: "This form is not linked to a document, so there is nothing to regenerate from.");

        var def = Read(form.SchemaJson);
        var section = def.Sections.FirstOrDefault(s => s.Id == sectionId);
        if (section is null) return NotFound();

        try
        {
            var blocks = DocumentsController.ReadBlocks(form.Document.ExtractedJson);
            return await generator.RegenerateSectionAsync(section, blocks, req?.Instruction, ct);
        }
        catch (Exception ex) when (ex is AiException or HttpRequestException or TaskCanceledException or JsonException)
        {
            log.LogError(ex, "Regenerate failed for form {Id} section {Section}", id, sectionId);
            return Problem(statusCode: 502, title: "Regeneration failed",
                detail: ex is AiException ? ex.Message : "The AI service did not respond. Please try again.");
        }
    }

    // POST /api/forms/{id}/publish  -> only a valid form can be published (owner or editor)
    [HttpPost("{id:guid}/publish")]
    public async Task<ActionResult<FormDetailDto>> Publish(Guid id, CancellationToken ct)
    {
        var form = await db.Forms.Include(f => f.Document).Include(f => f.Shares).FirstOrDefaultAsync(f => f.Id == id, ct);
        if (form is null) return NotFound();
        var role = access.RoleFor(form, form.Shares);
        if (role == FormRole.None) return NotFound();
        if (role < FormRole.Editor) return CannotEdit();

        var def = Read(form.SchemaJson);
        var issues = FormValidator.ValidateDefinition(def);
        if (issues.Count > 0)
            return ValidationProblem(new ValidationProblemDetails(
                issues.GroupBy(i => i.Path).ToDictionary(g => g.Key, g => g.Select(i => i.Message).ToArray()))
            { Title = "Fix these issues before publishing." });

        form.Status = FormStatus.Published;
        form.PublishedAt = DateTime.UtcNow;
        form.UpdatedAt = DateTime.UtcNow;
        access.Log("form.published", form.DocumentId, form.Id, $"v{form.Version}");
        await db.SaveChangesAsync(ct);
        return ToDetail(form, form.Document?.FileName, def, role);
    }

    // DELETE /api/forms/{id}  (owner only)
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var role = await access.RoleForAsync(id, ct);
        if (role == FormRole.None) return NotFound();
        if (role < FormRole.Owner) return Problem(statusCode: 403, title: "Only the owner can delete this form");

        var title = await db.Forms.Where(f => f.Id == id).Select(f => f.Title).FirstAsync(ct);
        await db.Forms.Where(f => f.Id == id).ExecuteDeleteAsync(ct);
        access.Log("form.deleted", null, id, title);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    // ---------- Sharing ----------

    // GET /api/forms/{id}/access  -> owner, fill access and the people it is shared with (any role)
    [HttpGet("{id:guid}/access")]
    public async Task<ActionResult<FormAccessDto>> GetAccess(Guid id, CancellationToken ct)
    {
        var form = await db.Forms.AsNoTracking().Include(f => f.Shares).FirstOrDefaultAsync(f => f.Id == id, ct);
        if (form is null) return NotFound();
        var role = access.RoleFor(form, form.Shares);
        if (role == FormRole.None) return NotFound();
        return ToAccess(form, role);
    }

    // PUT /api/forms/{id}/access  -> who may fill it in (owner only)
    [HttpPut("{id:guid}/access")]
    public async Task<ActionResult<FormAccessDto>> SetFillAccess(Guid id, FillAccessRequest req, CancellationToken ct)
    {
        var form = await db.Forms.Include(f => f.Shares).FirstOrDefaultAsync(f => f.Id == id, ct);
        if (form is null) return NotFound();
        var role = access.RoleFor(form, form.Shares);
        if (role == FormRole.None) return NotFound();
        if (role < FormRole.Owner) return OnlyOwnerShares();
        if (!Enum.TryParse<FillAccess>(req.FillAccess, ignoreCase: true, out var fill) || !Enum.IsDefined(fill))
            return Problem(statusCode: 400, title: "Unknown fill access", detail: "Use Anyone, SignedIn or Shared.");

        form.FillAccess = fill;
        access.Log("form.fill_access", form.DocumentId, form.Id, fill.ToString());
        await db.SaveChangesAsync(ct);
        return ToAccess(form, role);
    }

    // POST /api/forms/{id}/shares  -> share with someone by email, or change their role (owner only)
    [HttpPost("{id:guid}/shares")]
    public async Task<ActionResult<FormAccessDto>> Share(Guid id, ShareRequest req, CancellationToken ct)
    {
        var form = await db.Forms.Include(f => f.Shares).FirstOrDefaultAsync(f => f.Id == id, ct);
        if (form is null) return NotFound();
        var role = access.RoleFor(form, form.Shares);
        if (role == FormRole.None) return NotFound();
        if (role < FormRole.Owner) return OnlyOwnerShares();

        var email = (req.Email ?? "").Trim().ToLowerInvariant();
        if (!System.Text.RegularExpressions.Regex.IsMatch(email, @"^[^\s@]+@[^\s@]+\.[^\s@]+$") || email.Length > 320)
            return Problem(statusCode: 400, title: "Enter an email address", detail: "Use the address the person signs in to Google with.");
        if (email == form.OwnerEmail)
            return Problem(statusCode: 400, title: "That's the owner", detail: "The owner already has full access.");
        if (!Enum.TryParse<FormRole>(req.Role, ignoreCase: true, out var shareRole) || shareRole is not (FormRole.Editor or FormRole.Viewer))
            return Problem(statusCode: 400, title: "Unknown role", detail: "Use Editor or Viewer.");

        var existing = form.Shares.FirstOrDefault(s => s.Email == email);
        if (existing is null)
            form.Shares.Add(new FormShare { FormId = form.Id, Email = email, Role = shareRole, CreatedAt = DateTime.UtcNow });
        else
            existing.Role = shareRole;
        access.Log(existing is null ? "form.shared" : "form.share_changed", form.DocumentId, form.Id, $"{email} as {shareRole}");
        await db.SaveChangesAsync(ct);
        return ToAccess(form, role);
    }

    // DELETE /api/forms/{id}/shares/{email}  -> stop sharing (owner only; anyone may remove themselves)
    [HttpDelete("{id:guid}/shares/{email}")]
    public async Task<ActionResult<FormAccessDto>> Unshare(Guid id, string email, CancellationToken ct)
    {
        var form = await db.Forms.Include(f => f.Shares).FirstOrDefaultAsync(f => f.Id == id, ct);
        if (form is null) return NotFound();
        var role = access.RoleFor(form, form.Shares);
        if (role == FormRole.None) return NotFound();
        email = email.Trim().ToLowerInvariant();
        if (role < FormRole.Owner && email != Me.Email) return OnlyOwnerShares();

        var share = form.Shares.FirstOrDefault(s => s.Email == email);
        if (share is null) return NotFound();
        form.Shares.Remove(share);
        access.Log("form.unshared", form.DocumentId, form.Id, email);
        await db.SaveChangesAsync(ct);
        return ToAccess(form, access.RoleFor(form, form.Shares));
    }

    // GET /api/forms/{id}/activity  -> the form's audit log, newest first (any role)
    [HttpGet("{id:guid}/activity")]
    public async Task<ActionResult<List<AuditEventDto>>> Activity(Guid id, CancellationToken ct)
    {
        if (await access.RoleForAsync(id, ct) == FormRole.None) return NotFound();
        return await db.Audit.AsNoTracking().Where(a => a.FormId == id)
            .OrderByDescending(a => a.At).Take(50)
            .Select(a => new AuditEventDto(a.At, a.Actor, a.Action, a.Detail))
            .ToListAsync(ct);
    }

    // ---------- Filling in ----------

    // POST /api/forms/{id}/submissions  -> fill in a published form, as its fill access allows
    [HttpPost("{id:guid}/submissions")]
    [AllowAnonymous]
    [EnableRateLimiting("submissions")]
    [RequestSizeLimit(2 * 1024 * 1024)]
    public async Task<IActionResult> Submit(Guid id, Dictionary<string, JsonElement> data, CancellationToken ct)
    {
        var form = await db.Forms.Include(f => f.Shares).FirstOrDefaultAsync(f => f.Id == id, ct);
        if (form is null) return NotFound();
        var role = access.RoleFor(form, form.Shares);
        if (form.Status != FormStatus.Published)
            return role > FormRole.None
                ? Problem(statusCode: 409, title: "Form not published", detail: "Only published forms accept submissions.")
                : NotFound();
        if (!Access.CanFill(form, role, Me.IsSignedIn))
            return Me.IsSignedIn
                ? Problem(statusCode: 403, title: "This form is shared with specific people")
                : Problem(statusCode: 401, title: "Sign in to fill in this form");

        // Calculated answers are worked out here, whatever the browser sent for them.
        // Questions turned off in the editor are not asked, so they are neither checked nor kept.
        var full = Read(form.SchemaJson);
        var off = full.Sections.SelectMany(s => s.Fields).Where(f => f.Disabled).Select(f => f.Id).ToHashSet();
        data = data.Where(kv => !off.Contains(kv.Key)).ToDictionary();
        var def = full.WithoutDisabled();
        data = FormValidator.KnownAnswersOnly(def, data);
        data = Formula.Apply(def, data);
        var issues = FormValidator.ValidateSubmission(def, data);
        if (issues.Count > 0)
            return ValidationProblem(new ValidationProblemDetails(
                issues.GroupBy(i => i.Path).ToDictionary(g => g.Key, g => g.Select(i => i.Message).ToArray())));

        var sub = new FormSubmission
        {
            Id = Guid.NewGuid(),
            FormId = id,
            FormVersion = form.Version,
            DataJson = JsonSerializer.Serialize(data, Json.Options),
            SubmittedAt = DateTime.UtcNow,
            SubmittedBy = Me.IsSignedIn ? Me.Email : null
        };
        db.Submissions.Add(sub);
        await db.SaveChangesAsync(ct);
        // The answers aren't sent back: the person who sent them has them.
        return Created($"/api/forms/{id}/submissions/{sub.Id}", new { sub.Id });
    }

    // GET /api/forms/{id}/submissions  -> the answers (any role)
    [HttpGet("{id:guid}/submissions")]
    public async Task<ActionResult<List<SubmissionDto>>> Submissions(Guid id, CancellationToken ct)
    {
        if (await access.RoleForAsync(id, ct) == FormRole.None) return NotFound();
        var rows = await db.Submissions.AsNoTracking()
            .Where(s => s.FormId == id).OrderByDescending(s => s.SubmittedAt).ToListAsync(ct);
        return rows.Select(s => new SubmissionDto(s.Id, s.FormVersion, s.SubmittedAt,
            JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(s.DataJson, Json.Options) ?? [], s.SubmittedBy)).ToList();
    }

    // ---------- Helpers ----------

    private ObjectResult CannotEdit() =>
        Problem(statusCode: 403, title: "You can view this form but not edit it", detail: "Ask its owner to make you an editor.");

    private ObjectResult OnlyOwnerShares() =>
        Problem(statusCode: 403, title: "Only the owner can change who has access");

    internal static string RoleName(FormRole role) => role == FormRole.None ? "filler" : role.ToString().ToLowerInvariant();

    private static FormAccessDto ToAccess(FormEntity f, FormRole role) =>
        new(f.OwnerEmail, f.FillAccess.ToString(),
            f.Shares.OrderBy(s => s.CreatedAt).Select(s => new ShareDto(s.Email, s.Role.ToString().ToLowerInvariant(), s.CreatedAt)).ToList(),
            role == FormRole.Owner, RoleName(role));

    internal static FormDefinition Read(string json) =>
        JsonSerializer.Deserialize<FormDefinition>(json, Json.Options) ?? new FormDefinition();

    internal static FormDetailDto ToDetail(FormEntity f, string? documentName, FormDefinition def, FormRole role) =>
        new(f.Id, f.Title, f.Status.ToString(), f.Version, f.DocumentId, documentName, f.AiModel,
            f.CreatedAt, f.UpdatedAt, f.PublishedAt, def, FormValidator.ValidateDefinition(def),
            RoleName(role), f.OwnerEmail, f.FillAccess.ToString());
}
