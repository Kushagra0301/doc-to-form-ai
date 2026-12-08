namespace DocToForm.Api.Domain;

public enum DocumentStatus { Uploaded, Analyzing, Analyzed, Failed }

public enum FormStatus { Draft, Published }

// Who may fill in a published form.
public enum FillAccess
{
    Anyone,    // anyone with the link, no sign-in
    SignedIn,  // anyone signed in with Google
    Shared     // only the owner and the people it is shared with
}

// What a person may do with a form. Higher includes lower.
public enum FormRole { None, Viewer, Editor, Owner }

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
    // The Google account that uploaded it. Null only for documents from before sign-in existed.
    public string? OwnerId { get; set; }
    public string? OwnerEmail { get; set; }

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
    public string? OwnerId { get; set; }
    public string? OwnerEmail { get; set; }
    public FillAccess FillAccess { get; set; } = FillAccess.Anyone;

    public List<FormSubmission> Submissions { get; set; } = [];
    public List<FormShare> Shares { get; set; } = [];
}

public sealed class FormSubmission
{
    public Guid Id { get; set; }
    public Guid FormId { get; set; }
    public FormEntity? Form { get; set; }
    public int FormVersion { get; set; }
    public string DataJson { get; set; } = "{}";
    public DateTime SubmittedAt { get; set; }
    // The signed-in person who sent it; null when the form was filled in without signing in.
    public string? SubmittedBy { get; set; }
}

// A form shared with someone by email. They get access when they sign in with that address.
public sealed class FormShare
{
    public Guid FormId { get; set; }
    public FormEntity? Form { get; set; }
    public string Email { get; set; } = "";
    public FormRole Role { get; set; } = FormRole.Viewer;
    public DateTime CreatedAt { get; set; }
}

// Who did what and when: uploads, analyses, publishing, sharing and deletions.
public sealed class AuditEvent
{
    public Guid Id { get; set; }
    public DateTime At { get; set; }
    public string Actor { get; set; } = "";
    public string Action { get; set; } = "";
    public Guid? DocumentId { get; set; }
    public Guid? FormId { get; set; }
    public string? Detail { get; set; }
}
