using System.Text.Json;
using DocToForm.Api.Domain;

namespace DocToForm.Api.Tests;

// Small builders so each test shows only the parts of a form it cares about.
internal static class Build
{
    public static FormDefinition Form(params FormField[] fields) => new()
    {
        Title = "Test form",
        Sections = [new FormSection { Id = "main", Title = "Main", Fields = [.. fields] }]
    };

    public static FormField Field(string id, FieldType type, bool required = false, FieldValidation? validation = null) => new()
    {
        Id = id,
        Type = type,
        Label = id,
        Required = required,
        Validation = validation
    };

    public static FormField Choice(string id, FieldType type, params string[] options)
    {
        var f = Field(id, type);
        f.Options = options.Select(o => new FieldOption { Value = o, Label = o }).ToList();
        return f;
    }

    // Answers as the API receives them: a JSON object keyed by field id.
    public static Dictionary<string, JsonElement> Answers(object answers) =>
        JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(JsonSerializer.Serialize(answers))!;

    public static string Today(int addDays = 0) =>
        DateOnly.FromDateTime(DateTime.UtcNow).AddDays(addDays).ToString("yyyy-MM-dd");
}
