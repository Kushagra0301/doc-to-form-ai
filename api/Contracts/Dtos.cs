using DocToForm.Api.Domain;
using DocToForm.Api.Extraction;

namespace DocToForm.Api.Contracts;

public sealed record DocumentSummaryDto(
    Guid Id, string FileName, string ContentType, long SizeBytes, int PageCount,
    string Status, string? Error, DateTime UploadedAt, int BlockCount, Guid? LatestFormId);

public sealed record DocumentDetailDto(
    Guid Id, string FileName, string ContentType, long SizeBytes, int PageCount,
    string Status, string? Error, DateTime UploadedAt, List<DocumentBlock> Blocks, Guid? LatestFormId,
    bool IsOwner);

public sealed record FormSummaryDto(
    Guid Id, string Title, string Status, int Version, Guid? DocumentId, string? DocumentName,
    int SectionCount, int FieldCount, DateTime UpdatedAt, DateTime? PublishedAt,
    string Role, string? OwnerEmail);

public sealed record FormDetailDto(
    Guid Id, string Title, string Status, int Version, Guid? DocumentId, string? DocumentName,
    string? AiModel, DateTime CreatedAt, DateTime UpdatedAt, DateTime? PublishedAt,
    FormDefinition Definition, List<ValidationIssue> Issues,
    // owner, editor, viewer, or "filler" for someone who may only fill it in
    string Role, string? OwnerEmail, string FillAccess);

public sealed record CreateFormRequest(FormDefinition Definition, Guid? DocumentId);

public sealed record UpdateFormRequest(FormDefinition Definition);

public sealed record RegenerateSectionRequest(string? Instruction);

public sealed record SubmissionDto(Guid Id, int FormVersion, DateTime SubmittedAt, Dictionary<string, System.Text.Json.JsonElement> Data, string? SubmittedBy);

// Sharing and fill access, for the Share dialog.
public sealed record ShareDto(string Email, string Role, DateTime CreatedAt);

public sealed record FormAccessDto(string? OwnerEmail, string FillAccess, List<ShareDto> Shares, bool CanManage, string Role);

public sealed record ShareRequest(string Email, string Role);

public sealed record FillAccessRequest(string FillAccess);

public sealed record FileLinkDto(string Url);

public sealed record AuditEventDto(DateTime At, string Actor, string Action, string? Detail);

public sealed record MeDto(string Id, string Email, string? Name);
