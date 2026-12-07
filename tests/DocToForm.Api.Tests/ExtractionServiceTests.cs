using System.Text;
using DocToForm.Api.Extraction;

namespace DocToForm.Api.Tests;

// The file type comes from the first bytes, so a renamed file can't pretend to be something else.
public class ExtractionServiceTests
{
    [Theory]
    [InlineData("%PDF-1.7", ExtractionService.PdfType)]
    [InlineData("PK\u0003\u0004", ExtractionService.DocxType)]
    [InlineData("MZ", null)]
    [InlineData("", null)]
    public void Type_is_detected_from_the_first_bytes(string head, string? expected)
    {
        Assert.Equal(expected, ExtractionService.DetectType(Encoding.ASCII.GetBytes(head)));
    }

    [Fact]
    public void Other_types_are_refused()
    {
        var service = new ExtractionService(new DocxExtractor(), new PdfExtractor());
        Assert.Throws<InvalidDataException>(() => service.Extract([1, 2, 3], "image/png"));
    }
}
