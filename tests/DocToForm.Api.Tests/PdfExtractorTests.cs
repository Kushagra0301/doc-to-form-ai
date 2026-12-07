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
}
