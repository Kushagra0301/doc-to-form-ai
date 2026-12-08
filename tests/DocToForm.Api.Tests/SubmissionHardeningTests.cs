using System.Text.Json;
using DocToForm.Api.Domain;
using static DocToForm.Api.Tests.Build;

namespace DocToForm.Api.Tests;

// Answers sent straight to the public submit endpoint, skipping the browser's checks.
public class SubmissionHardeningTests
{
    private static List<string> Errors(FormDefinition form, object answers) =>
        FormValidator.ValidateSubmission(form, Answers(answers)).Select(i => i.Message).ToList();

    [Fact]
    public void Each_question_takes_only_its_own_kind_of_answer()
    {
        var form = Form(Field("age", FieldType.Number), Field("name", FieldType.Text), Field("ok", FieldType.Checkbox),
            Choice("tags", FieldType.CheckboxGroup, "a", "b"), Field("when", FieldType.Date));
        Assert.Equal(5, Errors(form, new { age = "abc", name = new { x = 1 }, ok = "yes", tags = "a", when = 20260101 }).Count);
        Assert.Empty(Errors(form, new { age = 3, name = "Asha", ok = true, tags = new[] { "a" }, when = "2026-01-01" }));
    }

    [Fact]
    public void Ticking_the_same_item_twice_does_not_count_twice()
    {
        var c = Choice("crit", FieldType.Checklist, "a", "b");
        c.Validation = new FieldValidation { ChecklistRule = ChecklistRule.All };
        Assert.NotEmpty(Errors(Form(c), new { crit = new[] { "a", "a" } }));
        Assert.Empty(Errors(Form(c), new { crit = new[] { "a", "b" } }));
    }

    [Fact]
    public void Answers_have_a_size_limit()
    {
        var form = Form(Field("notes", FieldType.Textarea));
        Assert.NotEmpty(Errors(form, new { notes = new string('x', FormValidator.MaxAnswerChars + 1) }));
    }

    [Theory]
    [InlineData("typed:Asha Rao", true)]
    [InlineData("data:image/png;base64,iVBORw0KGgo=", true)]
    [InlineData("javascript:alert(1)", false)]
    [InlineData("https://example.com/x.png", false)]
    public void A_signature_is_drawn_or_typed(string value, bool ok)
    {
        var form = Form(Field("sig", FieldType.Signature));
        Assert.Equal(ok, Errors(form, new { sig = value }).Count == 0);
    }

    [Fact]
    public void Unknown_answers_and_table_columns_are_dropped()
    {
        var table = Field("lines", FieldType.RepeatingTable);
        table.Columns = [new TableColumn { Id = "item", Label = "Item", Type = ColumnType.Text }];
        var form = Form(Field("name", FieldType.Text), table);
        var kept = FormValidator.KnownAnswersOnly(form, Answers(new { name = "A", junk = "x", lines = new[] { new { item = "pen", evil = "y" } } }));
        Assert.Equal(["name", "lines"], kept.Keys.ToArray());
        Assert.Equal("""[{"item":"pen"}]""", kept["lines"].GetRawText());
    }

    [Fact]
    public void A_table_cell_must_be_text_a_number_or_a_tick()
    {
        var table = Field("lines", FieldType.RepeatingTable);
        table.Columns = [new TableColumn { Id = "item", Label = "Item", Type = ColumnType.Text }, new TableColumn { Id = "done", Label = "Done", Type = ColumnType.Checkbox }];
        var form = Form(table);
        Assert.NotEmpty(Errors(form, new { lines = new object[] { new { item = new[] { 1 } } } }));
        Assert.NotEmpty(Errors(form, new { lines = new object[] { new { item = "pen", done = "yes" } } }));
        Assert.Empty(Errors(form, new { lines = new object[] { new { item = "pen", done = true } } }));
        Assert.NotEmpty(Errors(form, new { lines = Enumerable.Range(0, FormValidator.MaxRows + 1).Select(i => new { item = "x" }).ToArray() }));
    }
}

public class ForFillingTests
{
    [Fact]
    public void A_filler_gets_no_document_links_or_turned_off_questions()
    {
        var on = Field("name", FieldType.Text);
        on.SourceRef = "b12";
        var off = Field("secret", FieldType.Text);
        off.Disabled = true;
        var form = Form(on, off);
        form.Sections[0].SourceRefs = ["b12"];

        var shown = form.ForFilling();

        var field = Assert.Single(shown.Sections[0].Fields);
        Assert.Equal("name", field.Id);
        Assert.Null(field.SourceRef);
        Assert.Null(shown.Sections[0].SourceRefs);
        Assert.Equal("b12", on.SourceRef); // the stored form is untouched
    }
}

public class PhoneTests
{
    [Theory]
    [InlineData("98765 43210", true)]
    [InlineData("+44 (20) 7946-0958", true)]
    [InlineData("12", false)]
    [InlineData("call me", false)]
    [InlineData("1234567890123456", false)]
    public void A_phone_number_has_7_to_15_digits(string phone, bool ok)
    {
        var form = Form(Field("tel", FieldType.Phone));
        Assert.Equal(ok, FormValidator.ValidateSubmission(form, Answers(new { tel = phone })).Count == 0);
    }
}

public class EmptyRowTests
{
    [Fact]
    public void An_empty_row_does_not_answer_a_required_repeating_table()
    {
        var table = Field("contacts", FieldType.RepeatingTable, required: true);
        table.Columns = [new TableColumn { Id = "name", Label = "Name", Type = ColumnType.Text }];
        var form = Form(table);
        var kept = FormValidator.KnownAnswersOnly(form, Answers(new { contacts = new object[] { new { name = "" } } }));
        Assert.NotEmpty(FormValidator.ValidateSubmission(form, kept));
        kept = FormValidator.KnownAnswersOnly(form, Answers(new { contacts = new object[] { new { name = "Asha" }, new { name = " " } } }));
        Assert.Empty(FormValidator.ValidateSubmission(form, kept));
        Assert.Equal(1, kept["contacts"].GetArrayLength());
    }
}
