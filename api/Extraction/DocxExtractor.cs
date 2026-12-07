using System.Text.RegularExpressions;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;

namespace DocToForm.Api.Extraction;

// Reads a .docx with the OpenXML SDK and turns it into blocks in reading order.
// Headings are found from heading styles, or, when a document has no styles (common in
// generated files), from bold short paragraphs set larger than the body text.
public sealed partial class DocxExtractor
{
    [GeneratedRegex(@"^\d+(\.\d+)*\.?\s+\S")]
    private static partial Regex NumberedHeading();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();

    public ExtractionResult Extract(Stream stream)
    {
        using var doc = WordprocessingDocument.Open(stream, false);
        var body = doc.MainDocumentPart?.Document?.Body
                   ?? throw new InvalidDataException("The Word file has no body.");

        var styles = doc.MainDocumentPart!.StyleDefinitionsPart?.Styles;
        var bodySize = MedianFontSize(body);
        var blocks = new List<DocumentBlock>();
        var page = 1;

        foreach (var el in Flatten(body.ChildElements))
        {
            if (el is Paragraph p)
            {
                page += p.Descendants<Break>().Count(br => br.Type != null && br.Type.Value.Equals(BreakValues.Page));
                if (p.Descendants<LastRenderedPageBreak>().Any()) page++;

                var text = Clean(p.InnerText);
                if (text.Length == 0) continue;

                var level = HeadingLevel(p, styles, bodySize, text);
                if (level > 0)
                    blocks.Add(new DocumentBlock { Kind = BlockKind.Heading, Level = level, Text = text, Page = page });
                else if (p.ParagraphProperties?.NumberingProperties != null)
                    blocks.Add(new DocumentBlock { Kind = BlockKind.ListItem, Text = text, Page = page });
                else
                    blocks.Add(new DocumentBlock { Kind = BlockKind.Paragraph, Text = text, Page = page });
            }
            else if (el is Table t)
            {
                var rows = t.Elements<TableRow>()
                    .Select(r => r.Elements<TableCell>()
                        .Select(c => Clean(string.Join(" ", c.Elements<Paragraph>().Select(cp => cp.InnerText))))
                        .ToList())
                    .Where(r => r.Any(c => c.Length > 0))
                    .ToList();
                if (rows.Count == 0) continue;

                // A one-cell table is usually a title box, not data.
                if (rows.Count == 1 && rows[0].Count == 1)
                    blocks.Add(new DocumentBlock { Kind = BlockKind.Paragraph, Text = rows[0][0], Page = page });
                else
                    blocks.Add(new DocumentBlock { Kind = BlockKind.Table, Rows = rows, Text = $"Table with {rows.Count} rows", Page = page });
            }
        }

        for (var i = 0; i < blocks.Count; i++) blocks[i].Id = $"b{i + 1}";
        return new ExtractionResult { Blocks = blocks, PageCount = page };
    }

    // Content controls (w:sdt) wrap paragraphs and tables; step inside them.
    private static IEnumerable<OpenXmlElement> Flatten(IEnumerable<OpenXmlElement> elements)
    {
        foreach (var el in elements)
        {
            if (el is SdtBlock sdt && sdt.SdtContentBlock != null)
                foreach (var inner in Flatten(sdt.SdtContentBlock.ChildElements)) yield return inner;
            else
                yield return el;
        }
    }

    private static int HeadingLevel(Paragraph p, Styles? styles, double bodySize, string text)
    {
        var styleId = p.ParagraphProperties?.ParagraphStyleId?.Val?.Value;
        if (styleId != null)
        {
            var name = styles?.Elements<Style>().FirstOrDefault(s => s.StyleId?.Value == styleId)?.StyleName?.Val?.Value ?? styleId;
            if (name.Equals("Title", StringComparison.OrdinalIgnoreCase)) return 1;
            var m = Regex.Match(name, @"heading\s*(\d)", RegexOptions.IgnoreCase);
            if (m.Success) return int.Parse(m.Groups[1].Value);
        }

        var outline = p.ParagraphProperties?.OutlineLevel?.Val?.Value;
        if (outline is >= 0 and < 9) return outline.Value + 1;

        // No style: decide from formatting.
        if (text.Length > 150) return 0;
        var runs = p.Elements<Run>().Where(r => Clean(r.InnerText).Length > 0).ToList();
        if (runs.Count == 0 || !runs.All(IsBold)) return 0;

        var size = runs.Select(FontSize).Where(s => s > 0).DefaultIfEmpty(bodySize).Max();
        if (size >= bodySize + 6) return 1;
        if (size >= bodySize + 2 || NumberedHeading().IsMatch(text)) return 2;
        return 0;
    }

    private static bool IsBold(Run r)
    {
        var b = r.RunProperties?.Bold;
        return b != null && (b.Val == null || b.Val.Value);
    }

    // Font sizes in OpenXML are half-points: 24 means 12pt.
    private static double FontSize(Run r) =>
        double.TryParse(r.RunProperties?.FontSize?.Val?.Value, out var s) ? s : 0;

    private static double MedianFontSize(Body body)
    {
        var sizes = body.Descendants<Run>().Select(FontSize).Where(s => s > 0).OrderBy(s => s).ToList();
        return sizes.Count == 0 ? 22 : sizes[sizes.Count / 2];
    }

    private static string Clean(string s) => Spaces().Replace(s, " ").Trim();
}
