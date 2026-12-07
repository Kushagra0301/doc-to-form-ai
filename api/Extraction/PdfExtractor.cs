using System.Text.RegularExpressions;
using UglyToad.PdfPig;
using UglyToad.PdfPig.Content;

namespace DocToForm.Api.Extraction;

// Reads a PDF with PdfPig. A PDF has no real paragraphs or tables, only positioned words,
// so we rebuild lines from word positions (grouped by baseline, so "Name: ____" stays one line),
// mark bigger lines as headings, and treat lines with wide gaps between word groups as table rows.
// Once a table starts, later lines that line up with its columns are rows too, even with empty cells.
public sealed partial class PdfExtractor
{
    [GeneratedRegex(@"^\d+(\.\d+)*\.?\s+[A-Z]")]
    private static partial Regex NumberedHeading();

    [GeneratedRegex(@"^(•|-|\*|●|▪|\d+[\.\)])\s+")]
    private static partial Regex Bullet();

    private sealed record Cell(string Text, double Left, double Right)
    {
        public double Centre => (Left + Right) / 2;
    }
    private sealed record Line(string Text, double FontSize, double Top, double Bottom, List<Cell> Cells);

    // Column centres of the table being built, to place later rows that have empty cells.
    // Centres, not left edges: headers are often centred while the cells under them are not.
    private sealed class OpenTable(DocumentBlock block, List<double> columns)
    {
        public DocumentBlock Block { get; } = block;
        public List<double> Columns { get; } = columns;
    }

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
            OpenTable? table = null;
            double lastBottom = double.MaxValue;

            foreach (var line in lines)
            {
                var gap = lastBottom - line.Top;
                lastBottom = line.Bottom;

                var isHeading = line.Text.Length <= 120 &&
                                (line.FontSize >= bodySize + 1.5 || (NumberedHeading().IsMatch(line.Text) && line.Text == line.Text.ToUpperInvariant()));
                // Table rows: two or more cells separated by wide gaps. Either the next row of the
                // open table or the first row of a new one. Each line is offered to TryAddRow once,
                // because a successful TryAddRow has already added the row.
                if (!isHeading && line.Cells.Count >= 2)
                {
                    para = null;
                    if (table != null && TryAddRow(table, line)) continue;
                    var block = new DocumentBlock { Kind = BlockKind.Table, Page = pageNo, Rows = [line.Cells.Select(c => c.Text).ToList()] };
                    blocks.Add(block);
                    table = new OpenTable(block, line.Cells.Select(c => c.Centre).ToList());
                    continue;
                }
                // A short line close under a table that lines up with its columns is a row with empty cells.
                if (!isHeading && table != null && gap < line.FontSize * 2.2 && line.Text.Length <= 80 && TryAddRow(table, line))
                    continue;
                table = null;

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

        // A one-row, two-cell "table" holding a label and a blank ("Name: ____    Date: ____")
        // is a line of a form, not a table.
        foreach (var t in blocks.Where(b => b.Kind == BlockKind.Table && b.Rows!.Count == 1 && b.Rows[0].Count == 2).ToList())
        {
            var cells = t.Rows![0];
            if (cells.Any(c => c.TrimEnd().EndsWith(':') || c.Contains("__")))
            {
                t.Kind = BlockKind.Paragraph;
                t.Text = string.Join("   ", cells);
                t.Rows = null;
            }
        }
        foreach (var t in blocks.Where(b => b.Kind == BlockKind.Table))
            t.Text = $"Table with {t.Rows!.Count} rows";
        for (var i = 0; i < blocks.Count; i++) blocks[i].Id = $"b{i + 1}";

        return new ExtractionResult { Blocks = blocks, PageCount = pdf.NumberOfPages };
    }

    // Places each cell of the line under the table column with the nearest centre. Fails if the line
    // has more cells than the table has columns, two cells land in one column, or a cell sits far
    // outside the table.
    private static bool TryAddRow(OpenTable table, Line line)
    {
        var cols = table.Columns;
        if (line.Cells.Count > cols.Count) return false;
        var reach = line.FontSize * 6;
        var row = Enumerable.Repeat("", cols.Count).ToList();
        foreach (var cell in line.Cells)
        {
            if (cell.Centre < cols[0] - reach || cell.Centre > cols[^1] + reach) return false;
            var col = Enumerable.Range(0, cols.Count).MinBy(i => Math.Abs(cols[i] - cell.Centre));
            if (row[col].Length > 0) return false;
            row[col] = cell.Text;
        }
        table.Block.Rows!.Add(row);
        return true;
    }

    private static double Baseline(Word w) => w.Letters.Count > 0 ? w.Letters[0].StartBaseLine.Y : w.BoundingBox.Bottom;

    private static List<Line> BuildLines(Page page)
    {
        var words = page.GetWords().Where(w => !string.IsNullOrWhiteSpace(w.Text)).ToList();
        var lines = new List<Line>();

        // Group words that share a baseline into one line, top of page first. Baselines, not centres:
        // an underscore's box sits lower than a letter's, which used to split "Age: ____ years" in two.
        foreach (var group in words
                     .OrderByDescending(Baseline)
                     .Aggregate(new List<List<Word>>(), (acc, w) =>
                     {
                         var last = acc.LastOrDefault();
                         var size = w.Letters.Count > 0 ? w.Letters[0].PointSize : w.BoundingBox.Height;
                         if (last != null && Math.Abs(Baseline(last[0]) - Baseline(w)) < size * 0.4)
                             last.Add(w);
                         else
                             acc.Add([w]);
                         return acc;
                     }))
        {
            var ordered = group.OrderBy(w => w.BoundingBox.Left).ToList();
            var size = ordered.SelectMany(w => w.Letters).Select(l => l.PointSize).DefaultIfEmpty(10).Average();

            // Split into cells where the horizontal gap is much wider than a space.
            var cells = new List<Cell>();
            var current = new List<string> { ordered[0].Text };
            var left = ordered[0].BoundingBox.Left;
            var right = ordered[0].BoundingBox.Right;
            for (var i = 1; i < ordered.Count; i++)
            {
                var gap = ordered[i].BoundingBox.Left - ordered[i - 1].BoundingBox.Right;
                if (gap > size * 2.5)
                {
                    cells.Add(new Cell(string.Join(" ", current), left, right));
                    current = [];
                    left = ordered[i].BoundingBox.Left;
                }
                current.Add(ordered[i].Text);
                right = ordered[i].BoundingBox.Right;
            }
            cells.Add(new Cell(string.Join(" ", current), left, right));

            lines.Add(new Line(
                string.Join(" ", ordered.Select(w => w.Text)),
                size,
                ordered.Max(w => w.BoundingBox.Top),
                ordered.Min(w => w.BoundingBox.Bottom),
                cells));
        }

        return lines;
    }
}
