using DocToForm.Api.Extraction;
using UglyToad.PdfPig.Content;
using UglyToad.PdfPig.Core;
using UglyToad.PdfPig.Fonts.Standard14Fonts;
using UglyToad.PdfPig.Writer;

namespace DocToForm.Api.Tests;

// PDFs are built in memory with PdfPig's writer: a small questionnaire with fill-in lines and a table.
public class PdfExtractorTests
{
    private sealed record Text(string Value, double X, double Y, double Size = 10, int Page = 1);

    private static (List<DocumentBlock> Blocks, int Pages) Extract(params Text[] texts)
    {
        var builder = new PdfDocumentBuilder();
        var font = builder.AddStandard14Font(Standard14Font.Helvetica);
        foreach (var group in texts.GroupBy(t => t.Page).OrderBy(g => g.Key))
        {
            var page = builder.AddPage(PageSize.A4);
            foreach (var t in group) page.AddText(t.Value, t.Size, new PdfPoint(t.X, t.Y), font);
        }
        using var ms = new MemoryStream(builder.Build());
        var result = new PdfExtractor().Extract(ms);
        return (result.Blocks, result.PageCount);
    }

    private static readonly Text[] Questionnaire =
    [
        new("PATIENT QUESTIONNAIRE", 50, 800, 16),
        new("Name: ______________", 50, 770),
        new("Age: ____ years", 50, 755),
        new("Date: ________", 300, 755),
        new("Visit schedule", 50, 720, 13),
        new("Visit", 50, 700),
        new("Planned date", 200, 700),
        new("Completed", 350, 700),
        new("Screening", 50, 686),
        new("Week 4", 50, 672),
        new("Week 12", 50, 658),
        new("2026-01-05", 200, 658),
        new("Please sign below.", 50, 620)
    ];

    [Fact]
    public void Larger_text_becomes_headings()
    {
        var (blocks, _) = Extract(Questionnaire);
        var headings = blocks.Where(b => b.Kind == BlockKind.Heading).ToList();
        Assert.Equal(["PATIENT QUESTIONNAIRE", "Visit schedule"], headings.Select(h => h.Text));
        Assert.Equal([1, 2], headings.Select(h => h.Level));
    }

    [Fact]
    public void Fill_in_lines_stay_paragraphs()
    {
        var (blocks, _) = Extract(Questionnaire);
        var paragraphs = blocks.Where(b => b.Kind == BlockKind.Paragraph).Select(b => b.Text).ToList();
        Assert.Contains("Name: ______________", paragraphs);
        Assert.Contains(paragraphs, p => p.StartsWith("Age: ____ years") && p.EndsWith("Date: ________"));
        Assert.Contains("Please sign below.", paragraphs);
    }

    [Fact]
    public void Rows_with_empty_cells_stay_in_the_table()
    {
        var (blocks, _) = Extract(Questionnaire);
        var table = Assert.Single(blocks, b => b.Kind == BlockKind.Table);
        Assert.Equal(
        [
            ["Visit", "Planned date", "Completed"],
            ["Screening", "", ""],
            ["Week 4", "", ""],
            ["Week 12", "2026-01-05", ""]
        ], table.Rows);
    }

    [Fact]
    public void Blocks_keep_their_page()
    {
        var (blocks, pages) = Extract(
            new Text("First page text.", 50, 800),
            new Text("Second page text.", 50, 800, Page: 2));
        Assert.Equal(2, pages);
        Assert.Equal([1, 2], blocks.Select(b => b.Page));
    }
    // A table drawn with grid lines, like Word or a report tool makes. Columns sit closer together
    // than the gap rule would split, and most cells are empty.
    private static List<DocumentBlock> ExtractGrid(Text[] texts, double[] xs, double[] ys)
    {
        var builder = new PdfDocumentBuilder();
        var font = builder.AddStandard14Font(Standard14Font.Helvetica);
        var page = builder.AddPage(PageSize.A4);
        foreach (var x in xs) page.DrawLine(new PdfPoint(x, ys.Min()), new PdfPoint(x, ys.Max()), 0.5);
        foreach (var y in ys) page.DrawLine(new PdfPoint(xs.Min(), y), new PdfPoint(xs.Max(), y), 0.5);
        foreach (var t in texts) page.AddText(t.Value, t.Size, new PdfPoint(t.X, t.Y), font);
        using var ms = new MemoryStream(builder.Build());
        return new PdfExtractor().Extract(ms).Blocks;
    }

    private static readonly double[] RatingColumns = [100, 220, 270, 320, 370, 420];
    private static readonly double[] RatingRows = [700, 682, 664, 646];

    private static readonly Text[] Rating =
    [
        new("Please rate each part of your visit.", 100, 720),
        new("Poor", 228, 688), new("Fair", 278, 688), new("Good", 328, 688), new("Great", 376, 688),
        new("Booking", 105, 670),
        new("Waiting room", 105, 652),
        new("Comments about your visit are welcome.", 100, 620)
    ];

    [Fact]
    public void Drawn_grid_gives_columns_and_keeps_empty_cells()
    {
        var blocks = ExtractGrid(Rating, RatingColumns, RatingRows);
        var table = Assert.Single(blocks, b => b.Kind == BlockKind.Table);
        Assert.Equal(
            [["", "Poor", "Fair", "Good", "Great"], ["Booking", "", "", "", ""], ["Waiting room", "", "", "", ""]],
            table.Rows!);
    }

    [Fact]
    public void Text_outside_the_grid_is_not_added_to_it()
    {
        var blocks = ExtractGrid(Rating, RatingColumns, RatingRows);
        Assert.Equal(BlockKind.Paragraph, blocks[0].Kind);
        Assert.Equal("Comments about your visit are welcome.", blocks[^1].Text);
        Assert.Equal(BlockKind.Paragraph, blocks[^1].Kind);
    }

    [Fact]
    public void Text_wrapped_inside_a_cell_stays_one_row()
    {
        var blocks = ExtractGrid(
            [
                new("Role", 105, 688), new("Name", 255, 688),
                new("Second approver", 105, 670), new("(over 5,000)", 105, 658), new("A. Shah", 255, 670)
            ],
            [100, 250, 400], [700, 682, 650]);
        var table = Assert.Single(blocks, b => b.Kind == BlockKind.Table);
        Assert.Equal([["Role", "Name"], ["Second approver (over 5,000)", "A. Shah"]], table.Rows!);
    }

    [Fact]
    public void Extra_space_between_lines_starts_a_new_paragraph()
    {
        var (blocks, _) = Extract(
            new Text("1.1 The first clause starts here and runs on", 50, 700),
            new Text("to a second line of the same clause.", 50, 688),
            new Text("1.2 The second clause is a separate paragraph", 50, 670),
            new Text("that also wraps onto another line.", 50, 658));
        Assert.Equal(
            ["1.1 The first clause starts here and runs on to a second line of the same clause.",
             "1.2 The second clause is a separate paragraph that also wraps onto another line."],
            blocks.Select(b => b.Text));
    }
}
