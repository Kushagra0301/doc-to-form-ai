using DocToForm.Api.Domain;
using static DocToForm.Api.Tests.Build;

namespace DocToForm.Api.Tests;

// The server checks every submission again: the browser's checks can be skipped by anyone.
public class FormValidatorSubmissionTests
{
    private static List<string> Errors(FormDefinition form, object answers) =>
        FormValidator.ValidateSubmission(form, Answers(answers)).Select(i => i.Message).ToList();

    [Fact]
    public void Required_fields_must_be_answered()
    {
        var form = Form(Field("name", FieldType.Text, required: true), Field("notes", FieldType.Textarea));
        Assert.Equal(["name is required."], Errors(form, new { name = "  ", notes = "" }));
        Assert.Empty(Errors(form, new { name = "Asha" }));
    }

    [Fact]
    public void Static_text_is_never_required()
    {
        var note = Field("note", FieldType.StaticText, required: true);
        note.Content = "Read this.";
        Assert.Empty(Errors(Form(note), new { }));
    }

    [Theory]
    [InlineData(34, true)]
    [InlineData(34.5, false)]
    [InlineData(-1, false)]
    [InlineData(121, false)]
    public void Age_is_a_whole_number_in_range(double age, bool ok)
    {
        var form = Form(Field("age", FieldType.Number, validation: new FieldValidation { Min = 0, Max = 120, WholeNumber = true }));
        Assert.Equal(ok, Errors(form, new { age }).Count == 0);
    }

    [Theory]
    [InlineData("asha@example.com", true)]
    [InlineData("nope", false)]
    [InlineData("a@b", false)]
    public void Email_must_look_like_an_address(string email, bool ok)
    {
        var form = Form(Field("email", FieldType.Email));
        Assert.Equal(ok, Errors(form, new { email }).Count == 0);
    }

    [Fact]
    public void Date_of_birth_cannot_be_in_the_future()
    {
        var form = Form(Field("dob", FieldType.Date, validation: new FieldValidation { MaxDate = "today" }));
        Assert.Empty(Errors(form, new { dob = "1990-05-17" }));
        Assert.Empty(Errors(form, new { dob = Today() }));
        Assert.Equal(["dob can't be after today."], Errors(form, new { dob = "2099-01-01" }));
    }

    [Fact]
    public void Today_allows_one_day_either_side_for_time_zones()
    {
        // The server runs on UTC; someone in India can be a day ahead of it.
        var past = Form(Field("signed", FieldType.Date, validation: new FieldValidation { MaxDate = "today" }));
        var future = Form(Field("planned", FieldType.Date, validation: new FieldValidation { MinDate = "today" }));
        Assert.Empty(Errors(past, new { signed = Today(1) }));
        Assert.Empty(Errors(future, new { planned = Today(-1) }));
        Assert.NotEmpty(Errors(past, new { signed = Today(2) }));
        Assert.NotEmpty(Errors(future, new { planned = Today(-2) }));
    }

    [Fact]
    public void A_date_in_another_format_is_rejected()
    {
        var form = Form(Field("dob", FieldType.Date));
        Assert.Equal(["dob is not a valid date."], Errors(form, new { dob = "17/05/1990" }));
    }

    [Theory]
    [InlineData("9876543210", true)]
    [InlineData("+91 98765 43210", true)]
    [InlineData("1234567890", false)]
    [InlineData("98765", false)]
    public void Indian_mobile_pattern_from_the_presets(string mobile, bool ok)
    {
        var rule = new FieldValidation { Pattern = @"^(\+91[ -]?)?[6-9]\d{4} ?\d{5}$", Message = "Enter a 10-digit mobile number." };
        var form = Form(Field("mobile", FieldType.Phone, validation: rule));
        Assert.Equal(ok, Errors(form, new { mobile }).Count == 0);
    }

    [Fact]
    public void Text_length_limits_apply()
    {
        var form = Form(Field("code", FieldType.Text, validation: new FieldValidation { MinLength = 3, MaxLength = 5 }));
        Assert.Equal(["code is too short."], Errors(form, new { code = "ab" }));
        Assert.Equal(["code is too long."], Errors(form, new { code = "abcdef" }));
    }

    [Fact]
    public void Inclusion_criteria_must_all_be_ticked()
    {
        var inclusion = Choice("inclusion", FieldType.Checklist, "age", "consent", "lvef");
        inclusion.Required = true;
        inclusion.Validation = new FieldValidation { ChecklistRule = ChecklistRule.All };
        var form = Form(inclusion);
        Assert.Empty(Errors(form, new { inclusion = new[] { "age", "consent", "lvef" } }));
        Assert.Equal(["All items in 'inclusion' must be met."], Errors(form, new { inclusion = new[] { "age" } }));
    }

    [Fact]
    public void Exclusion_criteria_pass_when_nothing_is_ticked_even_if_required()
    {
        var exclusion = Choice("exclusion", FieldType.Checklist, "pregnant", "dialysis");
        exclusion.Required = true;
        exclusion.Validation = new FieldValidation { ChecklistRule = ChecklistRule.None };
        var form = Form(exclusion);
        Assert.Empty(Errors(form, new { exclusion = Array.Empty<string>() }));
        Assert.Equal(["No item in 'exclusion' may apply."], Errors(form, new { exclusion = new[] { "dialysis" } }));
    }

    [Fact]
    public void Checkbox_group_tick_counts_apply()
    {
        var group = Choice("symptoms", FieldType.CheckboxGroup, "a", "b", "c");
        group.Validation = new FieldValidation { MinSelected = 2, MaxSelected = 2 };
        var form = Form(group);
        Assert.Equal(["Tick at least 2 in 'symptoms'."], Errors(form, new { symptoms = new[] { "a" } }));
        Assert.Equal(["Tick at most 2 in 'symptoms'."], Errors(form, new { symptoms = new[] { "a", "b", "c" } }));
        Assert.Empty(Errors(form, new { symptoms = new[] { "a", "c" } }));
    }

    [Fact]
    public void A_custom_message_replaces_the_default()
    {
        var form = Form(Field("age", FieldType.Number, validation: new FieldValidation { Min = 18, Message = "Adults only." }));
        Assert.Equal(["Adults only."], Errors(form, new { age = 12 }));
    }

    [Fact]
    public void Choices_must_be_one_of_the_options()
    {
        var form = Form(Choice("gender", FieldType.Dropdown, "female", "male"), Choice("days", FieldType.CheckboxGroup, "mon", "tue"));
        Assert.Empty(Errors(form, new { gender = "female", days = new[] { "mon" } }));
        Assert.Equal(["Choose one of the options for gender."], Errors(form, new { gender = "robot" }));
        Assert.Equal(["days has an answer that isn't one of its options."], Errors(form, new { days = new[] { "sun" } }));
    }

    [Fact]
    public void Table_cells_are_checked_per_row()
    {
        var table = Field("contacts", FieldType.RepeatingTable);
        table.Columns =
        [
            new TableColumn { Id = "name", Label = "Name", Type = ColumnType.Text, Required = true },
            new TableColumn { Id = "age", Label = "Age", Type = ColumnType.Number },
            new TableColumn { Id = "seen", Label = "Seen", Type = ColumnType.Date },
            new TableColumn { Id = "kind", Label = "Kind", Type = ColumnType.Dropdown, Options = [new FieldOption { Value = "a", Label = "A" }] }
        ];
        var form = Form(table);
        Assert.Empty(Errors(form, new { contacts = new[] { new { name = "Ravi", age = "40", seen = "2026-01-02", kind = "a" } } }));
        Assert.Equal(
            ["contacts: Name is required in row 1.", "contacts: Age in row 1 isn't valid.", "contacts: Seen in row 1 isn't valid.", "contacts: Kind in row 1 isn't valid."],
            Errors(form, new { contacts = new[] { new { name = "", age = "forty", seen = "soon", kind = "z" } } }));
    }

    [Fact]
    public void Fixed_table_rows_are_named_in_errors()
    {
        var table = Field("kpi", FieldType.Table);
        table.FixedRows = ["Revenue", "Margin"];
        table.Columns = [new TableColumn { Id = "target", Label = "Target", Type = ColumnType.Number, Required = true }];
        Assert.Equal(["kpi: Target is required in 'Margin'."], Errors(Form(table), new { kpi = new[] { new { target = "5" }, new { target = "" } } }));
    }
}
