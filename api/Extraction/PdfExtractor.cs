using System.Text.RegularExpressions;
using UglyToad.PdfPig;
using UglyToad.PdfPig.Content;
using UglyToad.PdfPig.Core;
using UglyToad.PdfPig.Graphics;

namespace DocToForm.Api.Extraction;

// Reads a PDF with PdfPig. A PDF has no real paragraphs or tables, only positioned words,
// so we rebuild lines from word positions (grouped by baseline, so "Name: ____" stays one line),
// mark bigger lines as headings, and treat lines with wide gaps between word groups as table rows.
// Once a table starts, later lines that line up with its columns are rows too, even with empty cells.
// When the PDF draws the table's grid, the vertical rules give the columns instead: that keeps
// blank cells and tightly packed columns, which gaps between words can't.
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
    // Rules: x positions of the vertical grid lines this line sits between, or null if none.
    // RowTop: for a ruled line, the y of the nearest horizontal rule above it, so lines between
    // the same two rules (text wrapped inside a cell) can be joined into one row.
    private sealed record Line(string Text, double FontSize, double Top, double Bottom, double Baseline, List<Cell> Cells,
        List<double>? Rules = null, double? RowTop = null);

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
            List<double>? tableRules = null;
            double? rowTop = null;
            double lastBottom = double.MaxValue, lastBaseline = double.MaxValue;
            var pitch = TypicalPitch(lines);

            foreach (var line in lines)
            {
                var gap = lastBottom - line.Top;
                var step = lastBaseline - line.Baseline;
                lastBottom = line.Bottom;
                lastBaseline = line.Baseline;

                // A line inside a drawn grid: its cells come from the rules. Same rules as the
                // table above means the next row of it.
                if (line.Rules != null)
                {
                    para = null;
                    var cells = line.Cells.Select(c => c.Text).ToList();
                    if (table != null && tableRules != null && SameRules(tableRules, line.Rules))
                    {
                        // Same horizontal rule above as the previous line: text wrapped inside the
                        // row's cells, so add it to that row instead of starting a new one.
                        var last = table.Block.Rows![^1];
                        if (line.RowTop != null && line.RowTop == rowTop)
                            for (var c = 0; c < cells.Count; c++)
                                last[c] = string.Join(" ", new[] { last[c], cells[c] }.Where(t => t.Length > 0));
                        else
                            table.Block.Rows!.Add(cells);
                        rowTop = line.RowTop;
                        continue;
                    }
                    var ruled = new DocumentBlock { Kind = BlockKind.Table, Page = pageNo, Rows = [cells] };
                    blocks.Add(ruled);
                    table = new OpenTable(ruled, line.Cells.Select(c => c.Centre).ToList());
                    tableRules = line.Rules;
                    rowTop = line.RowTop;
                    continue;
                }
                // Left the drawn grid: that table is finished.
                if (tableRules != null) table = null;
                tableRules = null;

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

                // Join a line to the previous paragraph unless there is a visible gap, or the lines are
                // clearly further apart than lines usually are on this page (space between paragraphs).
                if (para != null && gap < line.FontSize * 1.2 && step <= pitch * 1.3)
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

    // The usual distance between baselines of neighbouring lines on a page, used to tell a
    // line break inside a paragraph from the extra space between paragraphs.
    private static double TypicalPitch(List<Line> lines)
    {
        var steps = lines.Zip(lines.Skip(1))
            .Select(p => p.First.Baseline - p.Second.Baseline)
            .Where(d => d > 0 && d < 40)
            .OrderBy(d => d)
            .ToList();
        return steps.Count == 0 ? double.MaxValue : steps[steps.Count / 2];
    }

    private static bool SameRules(List<double> a, List<double> b) =>
        a.Count == b.Count && a.Zip(b).All(p => Math.Abs(p.First - p.Second) < 3);

    private sealed record Segment(double Fixed, double From, double To);

    // Lines drawn on the page (table borders), from strokes and from thin filled boxes.
    // Vertical ones keep their x, horizontal ones their y.
    private static (List<Segment> Vertical, List<Segment> Horizontal) DrawnRules(Page page)
    {
        var rules = new List<Segment>();
        var flat = new List<Segment>();
        void Add(PdfPoint a, PdfPoint b)
        {
            if (Math.Abs(a.X - b.X) < 1.5 && Math.Abs(a.Y - b.Y) > 4)
                rules.Add(new Segment((a.X + b.X) / 2, Math.Min(a.Y, b.Y), Math.Max(a.Y, b.Y)));
            else if (Math.Abs(a.Y - b.Y) < 1.5 && Math.Abs(a.X - b.X) > 4)
                flat.Add(new Segment((a.Y + b.Y) / 2, Math.Min(a.X, b.X), Math.Max(a.X, b.X)));
        }
        // Paths that are neither stroked nor filled are clipping areas (often the whole page), not lines.
        foreach (var path in page.Paths.Where(p => p.IsStroked || p.IsFilled))
            foreach (var sub in path)
            {
                var box = sub.GetBoundingRectangle();
                // A filled box thin enough to be a line.
                if (box is { } r && r.Width < 2.5 && r.Height > 4)
                {
                    rules.Add(new Segment((r.Left + r.Right) / 2, r.Bottom, r.Top));
                    continue;
                }
                if (box is { } h && h.Height < 2.5 && h.Width > 4)
                {
                    flat.Add(new Segment((h.Bottom + h.Top) / 2, h.Left, h.Right));
                    continue;
                }
                PdfPoint? start = null, last = null;
                foreach (var cmd in sub.Commands)
                {
                    switch (cmd)
                    {
                        case PdfSubpath.Move m:
                            start = last = m.Location;
                            break;
                        case PdfSubpath.Line l:
                            Add(l.From, l.To);
                            last = l.To;
                            break;
                        case PdfSubpath.Close when start is { } s0 && last is { } l0:
                            Add(l0, s0);
                            break;
                    }
                }
            }
        return (rules, flat);
    }

    // The x positions of the vertical rules crossing a line, merged when they are a hair apart.
    // Needs three or more (two or more cells) that enclose all the line's words, else null.
    private static List<double>? RulesAcross(List<Segment> rules, double top, double bottom, double left, double right)
    {
        var mid = (top + bottom) / 2;
        var xs = rules.Where(r => r.From <= mid && r.To >= mid).Select(r => r.Fixed).OrderBy(x => x).ToList();
        var merged = new List<double>();
        foreach (var x in xs)
            if (merged.Count == 0 || x - merged[^1] > 3) merged.Add(x);
        if (merged.Count < 3 || left < merged[0] - 2 || right > merged[^1] + 2) return null;
        return merged;
    }

    private static List<Line> BuildLines(Page page)
    {
        var words = page.GetWords().Where(w => !string.IsNullOrWhiteSpace(w.Text)).ToList();
        var lines = new List<Line>();
        var (vertical, horizontal) = DrawnRules(page);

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
            var top = ordered.Max(w => w.BoundingBox.Top);
            var bottom = ordered.Min(w => w.BoundingBox.Bottom);
            var text = string.Join(" ", ordered.Select(w => w.Text));

            // Inside a drawn grid: one cell per gap between rules, empty ones included.
            var across = RulesAcross(vertical, top, bottom, ordered[0].BoundingBox.Left, ordered[^1].BoundingBox.Right);
            if (across != null)
            {
                var ruledCells = new List<Cell>();
                for (var c = 0; c < across.Count - 1; c++)
                {
                    var (l, r) = (across[c], across[c + 1]);
                    var inCell = ordered.Where(w => (w.BoundingBox.Left + w.BoundingBox.Right) / 2 is var x && x > l && x < r);
                    ruledCells.Add(new Cell(string.Join(" ", inCell.Select(w => w.Text)), l, r));
                }
                var rowTop = horizontal
                    // Word draws borders one cell at a time, so a rule across the first column is enough.
                    .Where(h => h.Fixed >= top - 1 && h.From <= across[0] + 3 && h.To >= across[1] - 3)
                    .Select(h => (double?)h.Fixed)
                    .Min();
                lines.Add(new Line(text, size, top, bottom, Baseline(ordered[0]), ruledCells, across, rowTop));
                continue;
            }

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

            lines.Add(new Line(text, size, top, bottom, Baseline(ordered[0]), cells));
        }

        return lines;
    }
}
