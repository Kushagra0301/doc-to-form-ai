using DocToForm.Api.Domain;
using static DocToForm.Api.Tests.Build;

namespace DocToForm.Api.Tests;

// The normaliser tidies every form before it is stored, whether it came from the AI or the editor.
public class FormNormalizerTests
{
    [Theory]
    [InlineData("Date of Birth", "date_of_birth")]
    [InlineData("  Protocol ID / Version  ", "protocol_id_version")]
    [InlineData("!!!", "fallback")]
    public void Slugs_are_lowercase_snake_case(string input, string expected)
    {
        Assert.Equal(expected, FormNormalizer.Slug(input, "fallback"));
    }

    [Fact]
    public void Duplicate_ids_get_a_number()
    {
        var form = FormNormalizer.Normalize(Form(Field("name", FieldType.Text), Field("name", FieldType.Text), Field("", FieldType.Text)));
        var fields = form.Sections[0].Fields;
        Assert.Equal("name", fields[0].Id);
        Assert.Equal("name_2", fields[1].Id);
        Assert.Equal("field_1_3", fields[2].Id);
    }

    [Fact]
    public void Missing_titles_are_filled_in()
    {
        var form = FormNormalizer.Normalize(new FormDefinition { Sections = [new FormSection()] });
        Assert.Equal("Untitled form", form.Title);
        Assert.Equal("Section 1", form.Sections[0].Title);
        Assert.Equal("section_1", form.Sections[0].Id);
    }

    [Fact]
    public void Settings_a_type_does_not_use_are_removed()
    {
        var text = Choice("name", FieldType.Text, "a", "b");
        text.Columns = [new TableColumn { Id = "x", Label = "X" }];
        text.FixedRows = ["row"];
        text.Content = "text";
        var form = FormNormalizer.Normalize(Form(text));
        var f = form.Sections[0].Fields[0];
        Assert.Null(f.Options);
        Assert.Null(f.Columns);
        Assert.Null(f.FixedRows);
        Assert.Null(f.Content);
    }

    [Fact]
    public void Options_get_clean_unique_values()
    {
        var dropdown = Field("gender", FieldType.Dropdown);
        dropdown.Options =
        [
            new FieldOption { Value = "", Label = "Female" },
            new FieldOption { Value = "", Label = "Female" },
            new FieldOption { Value = "", Label = " " }
        ];
        var options = FormNormalizer.Normalize(Form(dropdown)).Sections[0].Fields[0].Options!;
        Assert.Equal(["female", "female_2"], options.Select(o => o.Value));
    }

    [Fact]
    public void Static_text_is_never_required()
    {
        var note = Field("note", FieldType.StaticText, required: true);
        note.Content = "Read this.";
        Assert.False(FormNormalizer.Normalize(Form(note)).Sections[0].Fields[0].Required);
    }

    [Fact]
    public void An_empty_validation_becomes_null()
    {
        var form = FormNormalizer.Normalize(Form(Field("name", FieldType.Text, validation: new FieldValidation())));
        Assert.Null(form.Sections[0].Fields[0].Validation);
    }

    [Fact]
    public void Read_only_cells_are_fitted_to_the_number_of_rows()
    {
        var table = Field("visits", FieldType.Table);
        table.FixedRows = ["Screening", "Week 4", "Week 12"];
        table.Columns =
        [
            new TableColumn { Id = "marks", Label = "Marks", Type = ColumnType.Static, Values = [" X ", "X", "", "extra"] },
            new TableColumn { Id = "date", Label = "Date", Type = ColumnType.Date, Values = ["ignored"] }
        ];
        var cols = FormNormalizer.Normalize(Form(table)).Sections[0].Fields[0].Columns!;
        Assert.Equal(["X", "X", ""], cols[0].Values);
        Assert.Null(cols[1].Values);
    }

    [Fact]
    public void Repeating_tables_have_no_read_only_cells()
    {
        var table = Field("meds", FieldType.RepeatingTable);
        table.Columns = [new TableColumn { Id = "note", Label = "Note", Type = ColumnType.Static, Values = ["X"] }];
        Assert.Null(FormNormalizer.Normalize(Form(table)).Sections[0].Fields[0].Columns![0].Values);
    }

    [Fact]
    public void A_table_copied_from_the_document_is_not_required()
    {
        var table = Field("schedule", FieldType.Table, required: true);
        table.FixedRows = ["Consent"];
        table.Columns = [new TableColumn { Id = "screening", Label = "Screening", Type = ColumnType.Static, Values = ["X"] }];
        Assert.False(FormNormalizer.Normalize(Form(table)).Sections[0].Fields[0].Required);
    }
}
