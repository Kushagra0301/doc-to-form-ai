namespace DocToForm.Api.Domain;

public enum DocumentStatus { Uploaded, Analyzing, Analyzed, Failed }

public enum FormStatus { Draft, Published }

// An uploaded Word or PDF file. The original bytes are kept so the user can always
// look back at the source, and so every generated form keeps its link to it.
public sealed class DocumentEntity
{
    public Guid Id { get; set; }
    public string FileName { get; set; } = "";
    public string ContentType { get; set; } = "";
    public long SizeBytes { get; set; }
    public byte[] Content { get; set; } = [];
    // The extracted blocks (headings, paragraphs, tables) as JSON.
    public string ExtractedJson { get; set; } = "[]";
    public int PageCount { get; set; }
    public DocumentStatus Status { get; set; } = DocumentStatus.Uploaded;
    public string? Error { get; set; }
    public DateTime UploadedAt { get; set; }

    public List<FormEntity> Forms { get; set; } = [];
}

public sealed class FormEntity
{
    public Guid Id { get; set; }
    public Guid? DocumentId { get; set; }
    public DocumentEntity? Document { get; set; }
    public string Title { get; set; } = "";
    // The FormDefinition as JSON (jsonb column).
    public string SchemaJson { get; set; } = "{}";
    public FormStatus Status { get; set; } = FormStatus.Draft;
    public int Version { get; set; } = 1;
    public string? AiModel { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public DateTime? PublishedAt { get; set; }

    public List<FormSubmission> Submissions { get; set; } = [];
}

public sealed class FormSubmission
{
    public Guid Id { get; set; }
    public Guid FormId { get; set; }
    public FormEntity? Form { get; set; }
    public int FormVersion { get; set; }
    public string DataJson { get; set; } = "{}";
    public DateTime SubmittedAt { get; set; }
}
