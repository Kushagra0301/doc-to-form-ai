using System.Text.Json;
using DocToForm.Api.Ai;
using DocToForm.Api.Contracts;
using DocToForm.Api.Data;
using DocToForm.Api.Domain;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DocToForm.Api.Controllers;

[ApiController]
[Route("api/forms")]
public sealed class FormsController(
    AppDbContext db,
    IFormGenerator generator,
    IWebHostEnvironment env,
    ILogger<FormsController> log) : ControllerBase
{
    // GET /api/forms
    [HttpGet]
    public async Task<List<FormSummaryDto>> List(CancellationToken ct)
    {
        var forms = await db.Forms.AsNoTracking()
            .OrderByDescending(f => f.UpdatedAt)
            .Select(f => new { Form = f, DocumentName = f.Document != null ? f.Document.FileName : null })
            .ToListAsync(ct);

        return forms.Select(x =>
        {
            var def = Read(x.Form.SchemaJson);
            return new FormSummaryDto(x.Form.Id, x.Form.Title, x.Form.Status.ToString(), x.Form.Version,
                x.Form.DocumentId, x.DocumentName, def.Sections.Count,
                def.Sections.Sum(s => s.Fields.Count(f => f.Type != FieldType.StaticText)),
                x.Form.UpdatedAt, x.Form.PublishedAt);
        }).ToList();
    }

    // GET /api/forms/{id}
    [HttpGet("{id:guid}")]
    public async Task<ActionResult<FormDetailDto>> Get(Guid id, CancellationToken ct)
    {
        var x = await db.Forms.AsNoTracking()
            .Where(f => f.Id == id)
            .Select(f => new { Form = f, DocumentName = f.Document != null ? f.Document.FileName : null })
            .FirstOrDefaultAsync(ct);
        if (x is null) return NotFound();
        return ToDetail(x.Form, x.DocumentName, Read(x.Form.SchemaJson));
    }

    // GET /api/forms/sample  -> a hand-made form for the DAPA-HFpEF protocol, for UI work without AI.
    [HttpGet("sample")]
    public async Task<ActionResult<FormDefinition>> Sample(CancellationToken ct)
    {
        var path = Path.Combine(env.ContentRootPath, "Samples", "dapa-hfpef.form.json");
        if (!System.IO.File.Exists(path)) return NotFound();
        await using var stream = System.IO.File.OpenRead(path);
        return (await JsonSerializer.DeserializeAsync<FormDefinition>(stream, Json.Options, ct))!;
    }

    // POST /api/forms  -> create a form from a definition (e.g. the sample, or built by hand)
    [HttpPost]
    public async Task<ActionResult<FormDetailDto>> Create(CreateFormRequest req, CancellationToken ct)
    {
        var def = FormNormalizer.Normalize(req.Definition);
        string? docName = null;
        if (req.DocumentId is Guid docId)
        {
            docName = await db.Documents.Where(d => d.Id == docId).Select(d => d.FileName).FirstOrDefaultAsync(ct);
            if (docName is null) return Problem(statusCode: 400, title: "Unknown document", detail: "documentId does not exist.");
        }

        var now = DateTime.UtcNow;
        var form = new FormEntity
        {
            Id = Guid.NewGuid(),
            DocumentId = req.DocumentId,
            Title = def.Title,
            SchemaJson = JsonSerializer.Serialize(def, Json.Options),
            CreatedAt = now,
            UpdatedAt = now
        };
        db.Forms.Add(form);
        await db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(Get), new { id = form.Id }, ToDetail(form, docName, def));
    }

    // PUT /api/forms/{id}  -> save the edited definition.
    // Saving is allowed with validation issues (it's a draft); they are returned so the editor can show them.
    // Editing a published form starts a new version, which has to be published again.
    [HttpPut("{id:guid}")]
    public async Task<ActionResult<FormDetailDto>> Update(Guid id, UpdateFormRequest req, CancellationToken ct)
    {
        var form = await db.Forms.Include(f => f.Document).FirstOrDefaultAsync(f => f.Id == id, ct);
        if (form is null) return NotFound();

        var def = FormNormalizer.Normalize(req.Definition);
        if (form.Status == FormStatus.Published)
        {
            form.Version++;
            form.Status = FormStatus.Draft;
            form.PublishedAt = null;
        }
        form.Title = def.Title;
        form.SchemaJson = JsonSerializer.Serialize(def, Json.Options);
        form.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return ToDetail(form, form.Document?.FileName, def);
    }

    // POST /api/forms/validate  -> check a definition without saving it
    [HttpPost("validate")]
    public ActionResult<List<ValidationIssue>> Validate(UpdateFormRequest req) =>
        FormValidator.ValidateDefinition(FormNormalizer.Normalize(req.Definition));

    // POST /api/forms/{id}/sections/{sectionId}/regenerate
    // Asks the AI to redo one section. Returns the new section; the editor decides whether to keep it.
    [HttpPost("{id:guid}/sections/{sectionId}/regenerate")]
    public async Task<ActionResult<FormSection>> RegenerateSection(Guid id, string sectionId, RegenerateSectionRequest? req, CancellationToken ct)
    {
        var form = await db.Forms.AsNoTracking().Include(f => f.Document).FirstOrDefaultAsync(f => f.Id == id, ct);
        if (form is null) return NotFound();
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

    // POST /api/forms/{id}/publish  -> only a valid form can be published
    [HttpPost("{id:guid}/publish")]
    public async Task<ActionResult<FormDetailDto>> Publish(Guid id, CancellationToken ct)
    {
        var form = await db.Forms.Include(f => f.Document).FirstOrDefaultAsync(f => f.Id == id, ct);
        if (form is null) return NotFound();

        var def = Read(form.SchemaJson);
        var issues = FormValidator.ValidateDefinition(def);
        if (issues.Count > 0)
            return ValidationProblem(new ValidationProblemDetails(
                issues.GroupBy(i => i.Path).ToDictionary(g => g.Key, g => g.Select(i => i.Message).ToArray()))
            { Title = "Fix these issues before publishing." });

        form.Status = FormStatus.Published;
        form.PublishedAt = DateTime.UtcNow;
        form.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return ToDetail(form, form.Document?.FileName, def);
    }

    // DELETE /api/forms/{id}
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var deleted = await db.Forms.Where(f => f.Id == id).ExecuteDeleteAsync(ct);
        return deleted == 0 ? NotFound() : NoContent();
    }

    // POST /api/forms/{id}/submissions  -> fill in a published form
    [HttpPost("{id:guid}/submissions")]
    public async Task<ActionResult<SubmissionDto>> Submit(Guid id, Dictionary<string, JsonElement> data, CancellationToken ct)
    {
        var form = await db.Forms.FirstOrDefaultAsync(f => f.Id == id, ct);
        if (form is null) return NotFound();
        if (form.Status != FormStatus.Published)
            return Problem(statusCode: 409, title: "Form not published", detail: "Only published forms accept submissions.");

        // Calculated answers are worked out here, whatever the browser sent for them.
        // Questions turned off in the editor are not asked, so they are neither checked nor kept.
        var full = Read(form.SchemaJson);
        var off = full.Sections.SelectMany(s => s.Fields).Where(f => f.Disabled).Select(f => f.Id).ToHashSet();
        data = data.Where(kv => !off.Contains(kv.Key)).ToDictionary();
        var def = full.WithoutDisabled();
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
            SubmittedAt = DateTime.UtcNow
        };
        db.Submissions.Add(sub);
        await db.SaveChangesAsync(ct);
        return Created($"/api/forms/{id}/submissions/{sub.Id}", new SubmissionDto(sub.Id, sub.FormVersion, sub.SubmittedAt, data));
    }

    // GET /api/forms/{id}/submissions
    [HttpGet("{id:guid}/submissions")]
    public async Task<List<SubmissionDto>> Submissions(Guid id, CancellationToken ct)
    {
        var rows = await db.Submissions.AsNoTracking()
            .Where(s => s.FormId == id).OrderByDescending(s => s.SubmittedAt).ToListAsync(ct);
        return rows.Select(s => new SubmissionDto(s.Id, s.FormVersion, s.SubmittedAt,
            JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(s.DataJson, Json.Options) ?? [])).ToList();
    }

    internal static FormDefinition Read(string json) =>
        JsonSerializer.Deserialize<FormDefinition>(json, Json.Options) ?? new FormDefinition();

    internal static FormDetailDto ToDetail(FormEntity f, string? documentName, FormDefinition def) =>
        new(f.Id, f.Title, f.Status.ToString(), f.Version, f.DocumentId, documentName, f.AiModel,
            f.CreatedAt, f.UpdatedAt, f.PublishedAt, def, FormValidator.ValidateDefinition(def));
}
