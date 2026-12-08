using DocToForm.Api.Domain;
using static DocToForm.Api.Tests.Build;

namespace DocToForm.Api.Tests;

// Settings people set in the editor: turning a question off, and their own error messages.
public class FieldSettingsTests
{
    [Fact]
    public void Turned_off_questions_are_left_out_of_the_form_people_fill_in()
    {
        var name = Field("name", FieldType.Text, required: true);
        var phone = Field("phone", FieldType.Phone, required: true);
        phone.Disabled = true;
        var form = Form(name, phone);

        var live = form.WithoutDisabled();

        Assert.Equal(["name"], live.Sections.SelectMany(s => s.Fields).Select(f => f.Id));
        Assert.Equal(2, form.Sections[0].Fields.Count); // the original keeps it
    }

    [Fact]
    public void A_section_with_every_question_turned_off_is_left_out()
    {
        var name = Field("name", FieldType.Text);
        var notes = Field("notes", FieldType.Textarea);
        notes.Disabled = true;
        var form = new FormDefinition
        {
            Title = "T",
            Sections =
            [
                new FormSection { Id = "a", Title = "A", Fields = [name] },
                new FormSection { Id = "b", Title = "B", Fields = [notes] },
            ],
        };

        Assert.Equal(["a"], form.WithoutDisabled().Sections.Select(s => s.Id));
    }

    [Fact]
    public void A_required_question_that_is_turned_off_is_not_required()
    {
        var phone = Field("phone", FieldType.Phone, required: true);
        phone.Disabled = true;
        var form = Form(Field("name", FieldType.Text), phone);

        Assert.Empty(FormValidator.ValidateSubmission(form.WithoutDisabled(), Answers(new { name = "Asha" })));
    }

    [Fact]
    public void A_calculation_that_uses_a_turned_off_question_is_a_problem()
    {
        var qty = Field("qty", FieldType.Number);
        var price = Field("price", FieldType.Number);
        price.Disabled = true;
        var total = Field("total", FieldType.Number);
        total.Formula = "qty * price";

        var issue = Assert.Single(FormValidator.ValidateDefinition(Form(qty, price, total)), i => i.Path.EndsWith(".formula"));
        Assert.Contains("turned off", issue.Message);
    }

    [Fact]
    public void A_turned_off_calculation_may_use_anything()
    {
        var qty = Field("qty", FieldType.Number);
        var price = Field("price", FieldType.Number);
        price.Disabled = true;
        var total = Field("total", FieldType.Number);
        total.Formula = "qty * price";
        total.Disabled = true;

        Assert.DoesNotContain(FormValidator.ValidateDefinition(Form(qty, price, total)), i => i.Message.Contains("turned off"));
    }

    [Fact]
    public void A_custom_message_replaces_is_required()
    {
        var name = Field("name", FieldType.Text, required: true);
        name.RequiredMessage = "Tell us your name so we can reply.";
        var issue = Assert.Single(FormValidator.ValidateSubmission(Form(name), Answers(new { name = "" })));
        Assert.Equal("Tell us your name so we can reply.", issue.Message);
    }

    [Fact]
    public void A_custom_message_replaces_the_email_format_message()
    {
        var email = Field("email", FieldType.Email, validation: new FieldValidation { Message = "Use your work email." });
        var issue = Assert.Single(FormValidator.ValidateSubmission(Form(email), Answers(new { email = "not an email" })));
        Assert.Equal("Use your work email.", issue.Message);
    }
}
