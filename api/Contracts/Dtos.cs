using DocToForm.Api.Domain;
using DocToForm.Api.Extraction;

namespace DocToForm.Api.Contracts;

public sealed record DocumentSummaryDto(
    Guid Id, string FileName, string ContentType, long SizeBytes, int PageCount,
    string Status, string? Error, DateTime UploadedAt, int BlockCount, Guid? LatestFormId);

public sealed record DocumentDetailDto(
    Guid Id, string FileName, string ContentType, long SizeBytes, int PageCount,
    string Status, string? Error, DateTime UploadedAt, List<DocumentBlock> Blocks, Guid? LatestFormId);

public sealed record FormSummaryDto(
    Guid Id, string Title, string Status, int Version, Guid? DocumentId, string? DocumentName,
    int SectionCount, int FieldCount, DateTime UpdatedAt, DateTime? PublishedAt);

public sealed record FormDetailDto(
    Guid Id, string Title, string Status, int Version, Guid? DocumentId, string? DocumentName,
    string? AiModel, DateTime CreatedAt, DateTime UpdatedAt, DateTime? PublishedAt,
    FormDefinition Definition, List<ValidationIssue> Issues);

public sealed record CreateFormRequest(FormDefinition Definition, Guid? DocumentId);

public sealed record UpdateFormRequest(FormDefinition Definition);

public sealed record RegenerateSectionRequest(string? Instruction);

public sealed record SubmissionDto(Guid Id, int FormVersion, DateTime SubmittedAt, Dictionary<string, System.Text.Json.JsonElement> Data);
