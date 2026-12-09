using DocToForm.Api.Extraction;

namespace DocToForm.Api.Ai;

public sealed class ScanResult
{
    public List<DocumentBlock> Blocks { get; set; } = [];
}

// Tidies the blocks the model wrote out for a scanned PDF: drops empty ones, keeps headings at
// levels 1 to 4, keeps a table's text in its cells, and numbers the blocks b1, b2, ...
public static class ScanBlocks
{
    public static List<DocumentBlock> From(IEnumerable<DocumentBlock> read)
    {
        var blocks = new List<DocumentBlock>();
        foreach (var b in read)
        {
            b.Text = b.Text?.Trim() ?? "";
            if (b.Kind == BlockKind.Table)
            {
                b.Rows = (b.Rows ?? []).Select(r => r.Select(c => c?.Trim() ?? "").ToList()).Where(r => r.Any(c => c.Length > 0)).ToList();
                if (b.Rows.Count == 0) continue;
                b.Text = "";
            }
            else
            {
                b.Rows = null;
                if (b.Text.Length == 0) continue;
            }
            b.Level = b.Kind == BlockKind.Heading ? Math.Clamp(b.Level, 1, 4) : 0;
            b.Page = Math.Max(1, b.Page);
            b.Id = $"b{blocks.Count + 1}";
            blocks.Add(b);
        }
        return blocks;
    }

    // Too little text for the pages it has: the pages are pictures, not text.
    public static bool LooksScanned(ExtractionResult result) =>
        result.Blocks.Sum(b => b.Text.Length + (b.Rows?.Sum(r => r.Sum(c => c.Length)) ?? 0)) < 40 * Math.Max(1, result.PageCount);
}
