using DocToForm.Api.Domain;
using static DocToForm.Api.Tests.Build;

namespace DocToForm.Api.Tests;

public class RichTextTests
{
    [Theory]
    [InlineData("<p>Hello <strong>there</strong></p>", "<p>Hello <strong>there</strong></p>")]
    [InlineData("<ul><li><p>One</p></li></ul>", "<ul><li><p>One</p></li></ul>")]
    [InlineData("<p onclick=\"x()\" class=\"a\">Hi</p>", "<p>Hi</p>")]
    [InlineData("<p>Hi<script>alert(1)</script></p>", "<p>Hialert(1)</p>")]
    [InlineData("<a href=\"https://evil\">link</a><img src=x onerror=y>", "link")]
    [InlineData("<p></p>", "")]
    [InlineData("<p> </p><p><br></p>", "")]
    public void Only_simple_formatting_is_kept(string sent, string kept) =>
        Assert.Equal(kept, FormValidator.CleanHtml(sent));

    [Fact]
    public void Lengths_count_words_not_tags()
    {
        var f = Field("notes", FieldType.RichText, required: true, validation: new FieldValidation { MaxLength = 5 });
        var form = Form(f);
        var ok = FormValidator.ValidateSubmission(form, FormValidator.CleanRichText(form, Answers(new { notes = "<p><strong>Hello</strong></p>" })));
        Assert.Empty(ok);
        var empty = FormValidator.ValidateSubmission(form, FormValidator.CleanRichText(form, Answers(new { notes = "<p></p>" })));
        Assert.Contains(empty, i => i.Message.Contains("required"));
    }
}
