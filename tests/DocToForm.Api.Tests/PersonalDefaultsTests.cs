using DocToForm.Api.Ai;
using DocToForm.Api.Domain;
using static DocToForm.Api.Tests.Build;

namespace DocToForm.Api.Tests;

public class PersonalDefaultsTests
{
    private static FormField WithDefault(string id, FieldType type, string value)
    {
        var f = Field(id, type);
        f.DefaultValue = value;
        return f;
    }

    [Fact]
    public void Study_facts_keep_their_default()
    {
        var protocol = WithDefault("protocol_id", FieldType.Text, "DAPA-HFpEF-2026-03");
        var title = WithDefault("title", FieldType.Textarea, "A 24-week study");
        var size = WithDefault("sample_size", FieldType.Number, "420");
        PersonalDefaults.Clear(Form(protocol, title, size));
        Assert.Equal("DAPA-HFpEF-2026-03", protocol.DefaultValue);
        Assert.Equal("A 24-week study", title.DefaultValue);
        Assert.Equal("420", size.DefaultValue);
    }

    [Theory]
    [InlineData(FieldType.Date, "2026-12-02")]
    [InlineData(FieldType.Email, "someone@example.com")]
    [InlineData(FieldType.Phone, "+91 98765 43210")]
    [InlineData(FieldType.Radio, "yes")]
    [InlineData(FieldType.Dropdown, "male")]
    [InlineData(FieldType.Checkbox, "true")]
    [InlineData(FieldType.Signature, "typed:R. Sharma")]
    public void One_persons_answers_lose_their_default(FieldType type, string value)
    {
        var field = WithDefault("answer", type, value);
        PersonalDefaults.Clear(Form(field));
        Assert.Null(field.DefaultValue);
    }

    [Fact]
    public void A_sign_off_section_has_no_defaults()
    {
        var name = WithDefault("pi_name", FieldType.Text, "Dr. R. Sharma, Apex Heart Hospital");
        var section = new FormSection { Id = "sign_off", Title = "Sign-off", Fields = [name, Field("pi_signature", FieldType.Signature)] };
        PersonalDefaults.Clear(section);
        Assert.Null(name.DefaultValue);
    }
}
