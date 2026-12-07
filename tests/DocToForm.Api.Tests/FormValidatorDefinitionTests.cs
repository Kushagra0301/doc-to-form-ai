using DocToForm.Api.Domain;
using static DocToForm.Api.Tests.Build;

namespace DocToForm.Api.Tests;

// Checks run before a form is saved and that must pass before it is published.
public class FormValidatorDefinitionTests
{
    private static List<string> Messages(FormDefinition form) =>
        FormValidator.ValidateDefinition(form).Select(i => i.Message).ToList();

    [Fact]
    public void A_simple_valid_form_has_no_issues()
    {
        var form = Form(Field("name", FieldType.Text, required: true), Choice("gender", FieldType.Dropdown, "Female", "Male"));
        Assert.Empty(FormValidator.ValidateDefinition(form));
    }

    [Fact]
    public void Title_and_sections_are_required()
    {
        var issues = FormValidator.ValidateDefinition(new FormDefinition { Title = " " });
        Assert.Contains(issues, i => i.Path == "title");
        Assert.Contains(issues, i => i.Path == "sections");
    }

    [Fact]
    public void Field_ids_must_be_unique_across_the_form()
    {
        var form = Form(Field("name", FieldType.Text), Field("name", FieldType.Text));
        Assert.Contains("Field id 'name' is used twice.", Messages(form));
    }

    [Fact]
    public void A_radio_needs_two_options_and_a_dropdown_one()
    {
        var form = Form(Choice("yes_no", FieldType.Radio, "Yes"), Choice("pick", FieldType.Dropdown));
        var messages = Messages(form);
        Assert.Contains("'yes_no' needs at least 2 options.", messages);
        Assert.Contains("'pick' needs at least 1 option.", messages);
    }

    [Fact]
    public void A_table_needs_columns()
    {
        Assert.Contains("'visits' needs at least 1 column.", Messages(Form(Field("visits", FieldType.Table))));
    }

    [Fact]
    public void A_fixed_table_needs_rows()
    {
        var table = Field("visits", FieldType.Table);
        table.Columns = [new TableColumn { Id = "date", Label = "Date", Type = ColumnType.Date }];
        Assert.Contains("'visits' is a fixed table and needs at least 1 row.", Messages(Form(table)));
    }

    [Fact]
    public void A_dropdown_column_needs_options()
    {
        var table = Field("meds", FieldType.RepeatingTable);
        table.Columns = [new TableColumn { Id = "route", Label = "Route", Type = ColumnType.Dropdown }];
        Assert.Contains("Column 'Route' needs options.", Messages(Form(table)));
    }

    [Fact]
    public void Static_text_needs_content_and_a_form_needs_one_input()
    {
        var messages = Messages(Form(Field("note", FieldType.StaticText)));
        Assert.Contains("Static text has no content.", messages);
        Assert.Contains("The form has no input fields, only static text.", messages);
    }

    [Fact]
    public void Min_above_max_is_reported()
    {
        var form = Form(Field("age", FieldType.Number, validation: new FieldValidation { Min = 10, Max = 5 }));
        Assert.Contains("'age': min is greater than max.", Messages(form));
    }

    [Fact]
    public void A_broken_regular_expression_is_reported()
    {
        var form = Form(Field("code", FieldType.Text, validation: new FieldValidation { Pattern = "([a-z" }));
        Assert.Contains("'code': the pattern is not a valid regular expression.", Messages(form));
    }

    [Fact]
    public void A_checklist_rule_only_fits_a_checklist()
    {
        var form = Form(Field("name", FieldType.Text, validation: new FieldValidation { ChecklistRule = ChecklistRule.All }));
        Assert.Contains("'name': a checklist rule only applies to checklists.", Messages(form));
    }

    [Theory]
    [InlineData("today", true)]
    [InlineData("2026-02-28", true)]
    [InlineData("28/02/2026", false)]
    [InlineData("tomorrow", false)]
    public void Date_limits_are_a_date_or_today(string limit, bool valid)
    {
        var form = Form(Field("dob", FieldType.Date, validation: new FieldValidation { MaxDate = limit }));
        var reported = Messages(form).Contains("'dob': the latest date must be a date or \"today\".");
        Assert.Equal(valid, !reported);
    }

    [Fact]
    public void Earliest_date_after_latest_date_is_reported()
    {
        var form = Form(Field("visit", FieldType.Date, validation: new FieldValidation { MinDate = "2026-12-31", MaxDate = "2026-01-01" }));
        Assert.Contains("'visit': the earliest date is after the latest date.", Messages(form));
    }

    [Fact]
    public void A_checkbox_group_cannot_ask_for_more_ticks_than_options()
    {
        var group = Choice("conditions", FieldType.CheckboxGroup, "Diabetes", "Asthma");
        group.Validation = new FieldValidation { MinSelected = 3 };
        Assert.Contains("'conditions' asks for more ticks than it has options.", Messages(Form(group)));
    }
}
