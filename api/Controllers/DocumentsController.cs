using System.Text.Json;
using DocToForm.Api.Ai;
using DocToForm.Api.Contracts;
using DocToForm.Api.Data;
using DocToForm.Api.Domain;
using DocToForm.Api.Extraction;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DocToForm.Api.Controllers;

[ApiController]
[Route("api/documents")]
public sealed class DocumentsController(
    AppDbContext db,
    ExtractionService extraction,
    IFormGenerator generator,
    ILogger<DocumentsController> log) : ControllerBase
{
    public const long MaxFileBytes = 20 * 1024 * 1024; // 20 MB

    // POST /api/documents  (multipart/form-data, field name "file")
    // Saves the original file, extracts its structure, and returns the blocks for the preview.
    [HttpPost]
    [RequestSizeLimit(MaxFileBytes + 1024 * 1024)]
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

        if (result.Blocks.Count == 0)
            return Problem(statusCode: 422, title: "No text found",
                detail: "No text could be read. Scanned PDFs (images of pages) are not supported yet.");

        var doc = new DocumentEntity
        {
            Id = Guid.NewGuid(),
            FileName = Path.GetFileName(file.FileName),
            ContentType = type,
            SizeBytes = bytes.Length,
            Content = bytes,
            ExtractedJson = JsonSerializer.Serialize(result.Blocks, Json.Options),
            PageCount = result.PageCount,
            UploadedAt = DateTime.UtcNow
        };
        db.Documents.Add(doc);
        await db.SaveChangesAsync(ct);

        log.LogInformation("Uploaded {File} ({Bytes} bytes, {Blocks} blocks)", doc.FileName, doc.SizeBytes, result.Blocks.Count);
        return CreatedAtAction(nameof(Get), new { id = doc.Id }, ToDetail(doc, result.Blocks, null));
    }

    // GET /api/documents
    [HttpGet]
    public async Task<List<DocumentSummaryDto>> List(CancellationToken ct)
    {
        var rows = await db.Documents.AsNoTracking()
            .OrderByDescending(d => d.UploadedAt)
            .Select(d => new
            {
                d.Id, d.FileName, d.ContentType, d.SizeBytes, d.PageCount, d.Status, d.Error, d.UploadedAt, d.ExtractedJson,
                LatestFormId = d.Forms.OrderByDescending(f => f.UpdatedAt).Select(f => (Guid?)f.Id).FirstOrDefault()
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
        var doc = await db.Documents.AsNoTracking().FirstOrDefaultAsync(d => d.Id == id, ct);
        if (doc is null) return NotFound();
        var latest = await LatestFormId(id, ct);
        return ToDetail(doc, ReadBlocks(doc.ExtractedJson), latest);
    }

    // GET /api/documents/{id}/file  -> the original file, shown inline for the preview.
    // ?download=true sends it as an attachment instead.
    [HttpGet("{id:guid}/file")]
    public async Task<IActionResult> GetFile(Guid id, [FromQuery] bool download, CancellationToken ct)
    {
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
    public async Task<ActionResult<FormDetailDto>> Analyze(Guid id, CancellationToken ct)
    {
        var doc = await db.Documents.FirstOrDefaultAsync(d => d.Id == id, ct);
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
                UpdatedAt = now
            };
            db.Forms.Add(form);
            doc.Status = DocumentStatus.Analyzed;
            await db.SaveChangesAsync(ct);

            return FormsController.ToDetail(form, doc.FileName, definition);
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
        var deleted = await db.Documents.Where(d => d.Id == id).ExecuteDeleteAsync(ct);
        return deleted == 0 ? NotFound() : NoContent();
    }

    internal static List<DocumentBlock> ReadBlocks(string json) =>
        JsonSerializer.Deserialize<List<DocumentBlock>>(json, Json.Options) ?? [];

    private Task<Guid?> LatestFormId(Guid documentId, CancellationToken ct) =>
        db.Forms.Where(f => f.DocumentId == documentId)
            .OrderByDescending(f => f.UpdatedAt).Select(f => (Guid?)f.Id).FirstOrDefaultAsync(ct);

    private static DocumentDetailDto ToDetail(DocumentEntity d, List<DocumentBlock> blocks, Guid? latestFormId) =>
        new(d.Id, d.FileName, d.ContentType, d.SizeBytes, d.PageCount, d.Status.ToString(), d.Error, d.UploadedAt, blocks, latestFormId);
}
