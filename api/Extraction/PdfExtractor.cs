using System.Text.RegularExpressions;
using UglyToad.PdfPig;
using UglyToad.PdfPig.Content;

namespace DocToForm.Api.Extraction;

// Reads a PDF with PdfPig. A PDF has no real paragraphs or tables, only positioned words,
// so we rebuild lines from word positions, mark bigger bold-looking lines as headings,
// and treat lines with wide gaps between word groups as table rows.
public sealed partial class PdfExtractor
{
    [GeneratedRegex(@"^\d+(\.\d+)*\.?\s+[A-Z]")]
    private static partial Regex NumberedHeading();

    [GeneratedRegex(@"^(•|-|\*|●|▪|\d+[\.\)])\s+")]
    private static partial Regex Bullet();

    private sealed record Line(string Text, double FontSize, double Top, double Bottom, List<string> Cells);

    public ExtractionResult Extract(Stream stream)
    {
        using var pdf = PdfDocument.Open(stream);
        var pageLines = new List<(int Page, List<Line> Lines)>();

        foreach (var page in pdf.GetPages())
            pageLines.Add((page.Number, BuildLines(page)));

        var allSizes = pageLines.SelectMany(p => p.Lines).Select(l => l.FontSize).OrderBy(s => s).ToList();
        var bodySize = allSizes.Count == 0 ? 10 : allSizes[allSizes.Count / 2];

        var blocks = new List<DocumentBlock>();
        foreach (var (pageNo, lines) in pageLines)
        {
            DocumentBlock? para = null;
            DocumentBlock? table = null;
            double lastBottom = double.MaxValue;

            foreach (var line in lines)
            {
                var gap = lastBottom - line.Top;
                lastBottom = line.Bottom;

                // Table rows: two or more cells separated by wide gaps.
                if (line.Cells.Count >= 2)
                {
                    para = null;
                    if (table == null)
                    {
                        table = new DocumentBlock { Kind = BlockKind.Table, Page = pageNo, Rows = [] };
                        blocks.Add(table);
                    }
                    table.Rows!.Add(line.Cells);
                    continue;
                }
                table = null;

                var isHeading = line.Text.Length <= 120 &&
                                (line.FontSize >= bodySize + 1.5 || (NumberedHeading().IsMatch(line.Text) && line.Text == line.Text.ToUpperInvariant()));
                if (isHeading)
                {
                    para = null;
                    blocks.Add(new DocumentBlock
                    {
                        Kind = BlockKind.Heading,
                        Level = line.FontSize >= bodySize + 5 ? 1 : 2,
                        Text = line.Text,
                        Page = pageNo
                    });
                    continue;
                }

                if (Bullet().IsMatch(line.Text))
                {
                    para = new DocumentBlock { Kind = BlockKind.ListItem, Text = line.Text, Page = pageNo };
                    blocks.Add(para);
                    continue;
                }

                // Join a line to the previous paragraph unless there is a visible gap.
                if (para != null && gap < line.FontSize * 1.2)
                {
                    para.Text += " " + line.Text;
                }
                else
                {
                    para = new DocumentBlock { Kind = BlockKind.Paragraph, Text = line.Text, Page = pageNo };
                    blocks.Add(para);
                }
            }
        }

        foreach (var t in blocks.Where(b => b.Kind == BlockKind.Table))
            t.Text = $"Table with {t.Rows!.Count} rows";
        for (var i = 0; i < blocks.Count; i++) blocks[i].Id = $"b{i + 1}";

        return new ExtractionResult { Blocks = blocks, PageCount = pdf.NumberOfPages };
    }

    private static List<Line> BuildLines(Page page)
    {
        var words = page.GetWords().Where(w => !string.IsNullOrWhiteSpace(w.Text)).ToList();
        var lines = new List<Line>();

        // Group words whose vertical centres are close into one line, top of page first.
        foreach (var group in words
                     .OrderByDescending(w => w.BoundingBox.Centroid.Y)
                     .Aggregate(new List<List<Word>>(), (acc, w) =>
                     {
                         var last = acc.LastOrDefault();
                         if (last != null && Math.Abs(last[0].BoundingBox.Centroid.Y - w.BoundingBox.Centroid.Y) < w.BoundingBox.Height * 0.5)
                             last.Add(w);
                         else
                             acc.Add([w]);
                         return acc;
                     }))
        {
            var ordered = group.OrderBy(w => w.BoundingBox.Left).ToList();
            var size = ordered.SelectMany(w => w.Letters).Select(l => l.PointSize).DefaultIfEmpty(10).Average();

            // Split into cells where the horizontal gap is much wider than a space.
            var cells = new List<string>();
            var current = new List<string> { ordered[0].Text };
            for (var i = 1; i < ordered.Count; i++)
            {
                var gap = ordered[i].BoundingBox.Left - ordered[i - 1].BoundingBox.Right;
                if (gap > size * 2.5)
                {
                    cells.Add(string.Join(" ", current));
                    current = [];
                }
                current.Add(ordered[i].Text);
            }
            cells.Add(string.Join(" ", current));

            lines.Add(new Line(
                string.Join(" ", ordered.Select(w => w.Text)),
                size,
                ordered.Max(w => w.BoundingBox.Top),
                ordered.Min(w => w.BoundingBox.Bottom),
                cells.Count >= 2 ? cells : []));
        }

        return lines;
    }
}
