namespace DocToForm.Api.Extraction;

public sealed class ExtractionService(DocxExtractor docx, PdfExtractor pdf)
{
    public const string DocxType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    public const string PdfType = "application/pdf";

    // Decide the file type from its first bytes, not from the name or the browser's claim.
    // A .docx is a zip file (starts with "PK"), a PDF starts with "%PDF".
    public static string? DetectType(ReadOnlySpan<byte> head)
    {
        if (head.Length >= 4 && head[0] == 0x25 && head[1] == 0x50 && head[2] == 0x44 && head[3] == 0x46) return PdfType;
        if (head.Length >= 2 && head[0] == 0x50 && head[1] == 0x4B) return DocxType;
        return null;
    }

    public ExtractionResult Extract(byte[] content, string contentType)
    {
        using var ms = new MemoryStream(content, writable: false);
        return contentType switch
        {
            PdfType => pdf.Extract(ms),
            DocxType => docx.Extract(ms),
            _ => throw new InvalidDataException("Only .docx and .pdf files are supported.")
        };
    }
}
