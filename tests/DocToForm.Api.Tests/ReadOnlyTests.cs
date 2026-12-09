using System.Text.Json;
using DocToForm.Api.Domain;
using static DocToForm.Api.Tests.Build;

namespace DocToForm.Api.Tests;

public class ReadOnlyTests
{
    private static FormField Locked(string id, FieldType type, string? value)
    {
        var f = Field(id, type);
        f.ReadOnly = true;
        f.DefaultValue = value;
        return f;
    }

    [Fact]
    public void The_default_is_kept_whatever_is_sent()
    {
        var form = Form(Locked("site", FieldType.Text, "Apex Heart Hospital"));
        var data = FormValidator.ReadOnlyAnswers(form, Answers(new { site = "Somewhere else" }));
        Assert.Equal("Apex Heart Hospital", data["site"].GetString());
    }

    [Fact]
    public void Defaults_take_the_shape_of_the_answer()
    {
        var items = Choice("items", FieldType.Checklist, "a", "b");
        items.ReadOnly = true;
        items.DefaultValue = "a, b";
        var form = Form(Locked("dose", FieldType.Number, "10"), Locked("agreed", FieldType.Checkbox, "true"), items);
        var data = FormValidator.ReadOnlyAnswers(form, Answers(new { dose = 99, agreed = false, items = Array.Empty<string>() }));
        Assert.Equal(10, data["dose"].GetDouble());
        Assert.True(data["agreed"].GetBoolean());
        Assert.Equal(["a", "b"], data["items"].EnumerateArray().Select(x => x.GetString()));
    }

    [Fact]
    public void Without_a_default_nothing_is_kept()
    {
        var form = Form(Locked("note", FieldType.Text, null));
        Assert.False(FormValidator.ReadOnlyAnswers(form, Answers(new { note = "typed anyway" })).ContainsKey("note"));
    }

    [Fact]
    public void Read_only_questions_are_not_required()
    {
        var f = Locked("site", FieldType.Text, "Apex");
        f.Required = true;
        Assert.False(FormNormalizer.Normalize(Form(f)).Sections[0].Fields[0].Required);
    }

    [Theory]
    [InlineData(FieldType.Table)]
    [InlineData(FieldType.RepeatingTable)]
    [InlineData(FieldType.Signature)]
    public void Kinds_without_one_fixed_answer_cannot_be_read_only(FieldType type)
    {
        var f = Locked("x", type, null);
        Assert.False(FormNormalizer.Normalize(Form(f)).Sections[0].Fields[0].ReadOnly);
    }

    [Fact]
    public void A_read_only_answer_reaches_the_person_filling_in()
    {
        var json = JsonSerializer.Serialize(Form(Locked("site", FieldType.Text, "Apex")).ForFilling(), Json.Options);
        Assert.Contains("\"readOnly\":true", json);
    }
}
