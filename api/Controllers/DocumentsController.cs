using Microsoft.AspNetCore.RateLimiting;
using System.Text.Json;
using DocToForm.Api.Ai;
using DocToForm.Api.Auth;
using DocToForm.Api.Contracts;
using DocToForm.Api.Data;
using DocToForm.Api.Domain;
using DocToForm.Api.Extraction;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DocToForm.Api.Controllers;

// Documents belong to the person who uploaded them. People a form is shared with may look at the
// form's source document, but only the owner can list, analyse or delete documents.
[ApiController]
[Route("api/documents")]
public sealed class DocumentsController(
    AppDbContext db,
    Access access,
    FileLinks fileLinks,
    ExtractionService extraction,
    IFormGenerator generator,
    ILogger<DocumentsController> log) : ControllerBase
{
    public const long MaxFileBytes = 20 * 1024 * 1024; // 20 MB
    private const int MaxScanPages = 30;

    // POST /api/documents  (multipart/form-data, field name "file")
    // Saves the original file, extracts its structure, and returns the blocks for the preview.
    [HttpPost]
    [RequestSizeLimit(MaxFileBytes + 1024 * 1024)]
    [EnableRateLimiting("uploads")]
    public async Task<ActionResult<DocumentDetailDto>> Upload(IFormFile? file, CancellationToken ct)
    {
        if (file is null || file.Length == 0)
            return Problem(statusCode: 400, title: "No file", detail: "Attach a .docx or .pdf file in the 'file' field.");
        if (file.Length > MaxFileBytes)
            return Problem(statusCode: 413, title: "File too large", detail: "The maximum size is 20 MB.");

        byte[] bytes;
        using (var ms = new MemoryStream())
        {
            await file.CopyToAsync(ms, ct);
            bytes = ms.ToArray();
        }

        var type = ExtractionService.DetectType(bytes.AsSpan(0, Math.Min(8, bytes.Length)));
        if (type is null)
            return Problem(statusCode: 415, title: "Unsupported file", detail: "Only Word (.docx) and PDF files are supported.");

        ExtractionResult result;
        try
        {
            result = extraction.Extract(bytes, type);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            log.LogWarning(ex, "Could not read {File}", file.FileName);
            return Problem(statusCode: 422, title: "Could not read the document",
                detail: "The file looks damaged, password-protected, or is not a real .docx/.pdf.");
        }

        // A scanned PDF has pictures of pages and almost no text: the AI reads the pages instead.
        if (type == ExtractionService.PdfType && ScanBlocks.LooksScanned(result))
        {
            if (result.PageCount > MaxScanPages)
                return Problem(statusCode: 422, title: "Scanned document too long",
                    detail: $"This PDF is scanned (pictures of pages). Scans of up to {MaxScanPages} pages can be read; this one has {result.PageCount}.");
            try
            {
                result.Blocks = await generator.ReadScanAsync(file.FileName, bytes, ct);
            }
            catch (Exception ex) when (ex is AiException or HttpRequestException or TaskCanceledException or JsonException)
            {
                log.LogWarning(ex, "Could not read scanned {File}", file.FileName);
                return Problem(statusCode: 502, title: "Could not read the scanned pages",
                    detail: "This PDF is scanned, and the AI that reads scans did not answer. Please try again.");
            }
        }

        if (result.Blocks.Count == 0)
            return Problem(statusCode: 422, title: "No text found", detail: "No text could be read from this document.");

        var doc = new DocumentEntity
        {
            Id = Guid.NewGuid(),
            FileName = Path.GetFileName(file.FileName),
            ContentType = type,
            SizeBytes = bytes.Length,
            Content = bytes,
            ExtractedJson = JsonSerializer.Serialize(result.Blocks, Json.Options),
            PageCount = result.PageCount,
            UploadedAt = DateTime.UtcNow,
            OwnerId = access.User.Id,
            OwnerEmail = access.User.Email
        };
        db.Documents.Add(doc);
        access.Log("document.uploaded", doc.Id, null, doc.FileName);
        await db.SaveChangesAsync(ct);

        log.LogInformation("Uploaded {File} ({Bytes} bytes, {Blocks} blocks)", doc.FileName, doc.SizeBytes, result.Blocks.Count);
        return CreatedAtAction(nameof(Get), new { id = doc.Id }, ToDetail(doc, result.Blocks, null, isOwner: true));
    }

    // GET /api/documents
    [HttpGet]
    public async Task<List<DocumentSummaryDto>> List(CancellationToken ct)
    {
        var me = access.User;
        var rows = await access.OwnedDocuments().AsNoTracking()
            .OrderByDescending(d => d.UploadedAt)
            .Select(d => new
            {
                d.Id, d.FileName, d.ContentType, d.SizeBytes, d.PageCount, d.Status, d.Error, d.UploadedAt, d.ExtractedJson,
                LatestFormId = d.Forms.Where(f => f.OwnerId == me.Id || f.Shares.Any(s => s.Email == me.Email)).OrderByDescending(f => f.UpdatedAt).Select(f => (Guid?)f.Id).FirstOrDefault()
            })
            .ToListAsync(ct);

        return rows.Select(d => new DocumentSummaryDto(
            d.Id, d.FileName, d.ContentType, d.SizeBytes, d.PageCount, d.Status.ToString(), d.Error, d.UploadedAt,
            ReadBlocks(d.ExtractedJson).Count, d.LatestFormId)).ToList();
    }

    // GET /api/documents/{id}
    [HttpGet("{id:guid}")]
    public async Task<ActionResult<DocumentDetailDto>> Get(Guid id, CancellationToken ct)
    {
        if (!await access.CanSeeDocumentAsync(id, ct)) return NotFound();
        var doc = await db.Documents.AsNoTracking().FirstAsync(d => d.Id == id, ct);
        var latest = await LatestFormId(id, ct);
        return ToDetail(doc, ReadBlocks(doc.ExtractedJson), latest, doc.OwnerId == access.User.Id);
    }

    // GET /api/documents/{id}/file-link?download=true  -> a signed link to the file, good for 10 minutes.
    // The preview <iframe> and the "Open file" link can't send the sign-in header, so they use this.
    [HttpGet("{id:guid}/file-link")]
    public async Task<ActionResult<FileLinkDto>> FileLink(Guid id, [FromQuery] bool download, CancellationToken ct)
    {
        if (!await access.CanSeeDocumentAsync(id, ct)) return NotFound();
        return new FileLinkDto(fileLinks.Create(id, download));
    }

    // GET /api/documents/{id}/file  -> the original file, shown inline for the preview.
    // ?download=true sends it as an attachment instead.
    // Works with a signed link from file-link, or with a sign-in header from someone who can see the document.
    [HttpGet("{id:guid}/file")]
    [AllowAnonymous]
    public async Task<IActionResult> GetFile(Guid id, [FromQuery] bool download, [FromQuery] long expires, [FromQuery] string? sig, CancellationToken ct)
    {
        var allowed = sig is not null
            ? fileLinks.IsValid(id, download, expires, sig)
            : await access.CanSeeDocumentAsync(id, ct);
        if (!allowed) return NotFound();

        var doc = await db.Documents.AsNoTracking()
            .Where(d => d.Id == id)
            .Select(d => new { d.Content, d.ContentType, d.FileName })
            .FirstOrDefaultAsync(ct);
        if (doc is null) return NotFound();

        Response.Headers.CacheControl = "private, max-age=300";
        return download
            ? File(doc.Content, doc.ContentType, doc.FileName)
            : File(doc.Content, doc.ContentType);
    }

    // POST /api/documents/{id}/analyze
    // Sends the document to the AI and saves the suggested form as a draft.
    [HttpPost("{id:guid}/analyze")]
    [EnableRateLimiting("ai")]
    public async Task<ActionResult<FormDetailDto>> Analyze(Guid id, CancellationToken ct)
    {
        var doc = await access.OwnedDocuments().FirstOrDefaultAsync(d => d.Id == id, ct);
        if (doc is null) return NotFound();
        if (doc.Status == DocumentStatus.Analyzing)
            return Problem(statusCode: 409, title: "Already analysing", detail: "This document is being analysed. Try again in a moment.");

        doc.Status = DocumentStatus.Analyzing;
        doc.Error = null;
        await db.SaveChangesAsync(ct);

        try
        {
            var blocks = ReadBlocks(doc.ExtractedJson);
            var definition = await generator.GenerateFormAsync(doc.FileName, blocks, ct);
            var now = DateTime.UtcNow;

            var form = new FormEntity
            {
                Id = Guid.NewGuid(),
                DocumentId = doc.Id,
                Title = definition.Title,
                SchemaJson = JsonSerializer.Serialize(definition, Json.Options),
                AiModel = generator.Model,
                CreatedAt = now,
                UpdatedAt = now,
                OwnerId = doc.OwnerId,
                OwnerEmail = doc.OwnerEmail
            };
            db.Forms.Add(form);
            doc.Status = DocumentStatus.Analyzed;
            access.Log("document.analysed", doc.Id, form.Id, $"{generator.Model}: {definition.Title}");
            await db.SaveChangesAsync(ct);

            return FormsController.ToDetail(form, doc.FileName, definition, FormRole.Owner);
        }
        catch (Exception ex) when (ex is AiException or HttpRequestException or TaskCanceledException or JsonException)
        {
            log.LogError(ex, "Analysis failed for {Id}", id);
            doc.Status = DocumentStatus.Failed;
            doc.Error = ex is AiException ? ex.Message : "The AI service did not respond. Please try again.";
            await db.SaveChangesAsync(CancellationToken.None);
            return Problem(statusCode: 502, title: "Analysis failed", detail: doc.Error);
        }
    }

    // DELETE /api/documents/{id}  (its forms are kept, with the link removed)
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var name = await access.OwnedDocuments().Where(d => d.Id == id).Select(d => d.FileName).FirstOrDefaultAsync(ct);
        if (name is null) return NotFound();
        await db.Documents.Where(d => d.Id == id).ExecuteDeleteAsync(ct);
        access.Log("document.deleted", null, null, name);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    internal static List<DocumentBlock> ReadBlocks(string json) =>
        JsonSerializer.Deserialize<List<DocumentBlock>>(json, Json.Options) ?? [];

    private Task<Guid?> LatestFormId(Guid documentId, CancellationToken ct) =>
        access.VisibleForms().Where(f => f.DocumentId == documentId)
            .OrderByDescending(f => f.UpdatedAt).Select(f => (Guid?)f.Id).FirstOrDefaultAsync(ct);

    private static DocumentDetailDto ToDetail(DocumentEntity d, List<DocumentBlock> blocks, Guid? latestFormId, bool isOwner) =>
        new(d.Id, d.FileName, d.ContentType, d.SizeBytes, d.PageCount, d.Status.ToString(), d.Error, d.UploadedAt, blocks, latestFormId, isOwner);
}
