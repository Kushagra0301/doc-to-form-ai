using DocToForm.Api.Extraction;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;

namespace DocToForm.Api.Tests;

// Word files are built in memory, laid out like the sample protocol: no heading styles,
// headings are bold runs set larger than 8.5pt body text and numbered "1.", "2." ...
public class DocxExtractorTests
{
    private const string Body = "17"; // half-points: 8.5pt

    private static Paragraph Para(string text, bool bold = false, string size = Body)
    {
        var props = new RunProperties(new FontSize { Val = size });
        if (bold) props.PrependChild(new Bold());
        return new Paragraph(new Run(props, new Text(text) { Space = SpaceProcessingModeValues.Preserve }));
    }

    private static Table Grid(params string[][] rows) =>
        new(rows.Select(r => new TableRow(r.Select(c => new TableCell(Para(c))))));

    private static List<DocumentBlock> Extract(params OpenXmlElement[] content)
    {
        using var ms = new MemoryStream();
        using (var doc = WordprocessingDocument.Create(ms, WordprocessingDocumentType.Document))
        {
            var main = doc.AddMainDocumentPart();
            main.Document = new Document(new DocumentFormat.OpenXml.Wordprocessing.Body(content));
        }
        ms.Position = 0;
        return new DocxExtractor().Extract(ms).Blocks;
    }

    [Fact]
    public void Bold_larger_numbered_lines_are_headings_without_styles()
    {
        var blocks = Extract(
            Para("1. PROTOCOL SYNOPSIS", bold: true, size: "24"),
            Para("This study compares dapagliflozin with placebo."),
            Para("2.1 Study design", bold: true),
            Para("Bold but not a heading because it is an ordinary sentence.", bold: true));

        Assert.Equal([BlockKind.Heading, BlockKind.Paragraph, BlockKind.Heading, BlockKind.Paragraph], blocks.Select(b => b.Kind));
        Assert.Equal(1, blocks[0].Level);
        Assert.Equal(2, blocks[2].Level);
    }

    [Fact]
    public void Heading_styles_are_used_when_present()
    {
        var p = Para("Eligibility");
        p.PrependChild(new ParagraphProperties(new ParagraphStyleId { Val = "Heading2" }));
        var block = Extract(p, Para("Body text.")).First();
        Assert.Equal(BlockKind.Heading, block.Kind);
        Assert.Equal(2, block.Level);
    }

    [Fact]
    public void Tables_keep_their_cells_and_skip_empty_rows()
    {
        var block = Extract(Grid(
            ["Inclusion Criteria", "Exclusion Criteria"],
            ["", ""],
            ["Aged 40 to 85", "LVEF < 40%"])).Single();

        Assert.Equal(BlockKind.Table, block.Kind);
        Assert.Equal([["Inclusion Criteria", "Exclusion Criteria"], ["Aged 40 to 85", "LVEF < 40%"]], block.Rows);
    }

    [Fact]
    public void A_one_cell_table_is_a_title_box()
    {
        var block = Extract(Grid(["DAPA-HFpEF Phase III Protocol"])).Single();
        Assert.Equal(BlockKind.Paragraph, block.Kind);
        Assert.Equal("DAPA-HFpEF Phase III Protocol", block.Text);
    }

    [Fact]
    public void Numbered_paragraphs_are_list_items()
    {
        var item = Para("Adults aged 40 to 85 years.");
        item.PrependChild(new ParagraphProperties(new NumberingProperties(new NumberingLevelReference { Val = 0 }, new NumberingId { Val = 1 })));
        Assert.Equal(BlockKind.ListItem, Extract(item).Single().Kind);
    }

    [Fact]
    public void Content_inside_content_controls_is_read()
    {
        var sdt = new SdtBlock(new SdtContentBlock(Para("Protocol ID: DAPA-HFpEF-2026-03")));
        Assert.Equal("Protocol ID: DAPA-HFpEF-2026-03", Extract(sdt).Single().Text);
    }

    [Fact]
    public void Page_breaks_move_blocks_to_the_next_page()
    {
        var breakPara = new Paragraph(new Run(new Break { Type = BreakValues.Page }));
        var blocks = Extract(Para("Page one."), breakPara, Para("Page two."));
        Assert.Equal([1, 2], blocks.Select(b => b.Page));
    }

    [Fact]
    public void Blocks_are_numbered_in_reading_order()
    {
        var blocks = Extract(Para("A"), Para(""), Para("B"), Grid(["x", "y"], ["1", "2"]));
        Assert.Equal(["b1", "b2", "b3"], blocks.Select(b => b.Id));
    }
}
