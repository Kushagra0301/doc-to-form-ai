using System.Text;
using System.Text.Json.Serialization;

namespace DocToForm.Api.Extraction;

[JsonConverter(typeof(JsonStringEnumConverter<BlockKind>))]
public enum BlockKind
{
    [JsonStringEnumMemberName("heading")] Heading,
    [JsonStringEnumMemberName("paragraph")] Paragraph,
    [JsonStringEnumMemberName("list_item")] ListItem,
    [JsonStringEnumMemberName("table")] Table
}

// One piece of the document in reading order. The id (b1, b2, ...) lets the AI say
// which part of the document a section or field came from, and lets the UI highlight it.
public sealed class DocumentBlock
{
    public string Id { get; set; } = "";
    public BlockKind Kind { get; set; }
    public int Level { get; set; }          // heading level, 1 = top
    public string Text { get; set; } = "";
    public int Page { get; set; } = 1;
    public List<List<string>>? Rows { get; set; } // table cells, first row is usually the header
}

public sealed class ExtractionResult
{
    public List<DocumentBlock> Blocks { get; set; } = [];
    public int PageCount { get; set; } = 1;
}

public static class BlockText
{
    // Renders blocks as compact markdown-like text for the AI prompt.
    // Each block starts with its id in square brackets so the AI can cite it.
    public static string ToPrompt(IEnumerable<DocumentBlock> blocks)
    {
        var sb = new StringBuilder();
        foreach (var b in blocks)
        {
            switch (b.Kind)
            {
                case BlockKind.Heading:
                    sb.Append('[').Append(b.Id).Append("] ")
                      .Append(new string('#', Math.Clamp(b.Level, 1, 4))).Append(' ').AppendLine(b.Text);
                    break;
                case BlockKind.ListItem:
                    sb.Append('[').Append(b.Id).Append("] - ").AppendLine(b.Text);
                    break;
                case BlockKind.Table:
                    sb.Append('[').Append(b.Id).AppendLine("] TABLE");
                    foreach (var row in b.Rows ?? [])
                        sb.Append("| ").Append(string.Join(" | ", row.Select(c => c.Replace("|", "/")))).AppendLine(" |");
                    break;
                default:
                    sb.Append('[').Append(b.Id).Append("] ").AppendLine(b.Text);
                    break;
            }
            sb.AppendLine();
        }
        return sb.ToString();
    }
}
