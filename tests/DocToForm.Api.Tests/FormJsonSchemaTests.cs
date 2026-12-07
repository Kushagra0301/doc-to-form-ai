using System.Text.Json.Nodes;
using DocToForm.Api.Ai;
using DocToForm.Api.Domain;

namespace DocToForm.Api.Tests;

// OpenAI's strict mode rejects the whole request, with no detail, if the schema breaks one of its rules.
// These tests walk the schema and check those rules, so a bad change fails here instead of at analysis time.
public class FormJsonSchemaTests
{
    public static TheoryData<string> Schemas => new() { "form", "section" };

    private static JsonObject Get(string name) => name == "form" ? FormJsonSchema.Form() : FormJsonSchema.Section();

    private static IEnumerable<JsonObject> AllObjects(JsonNode? node)
    {
        if (node is JsonObject o)
        {
            yield return o;
            foreach (var (_, child) in o)
                foreach (var inner in AllObjects(child)) yield return inner;
        }
        else if (node is JsonArray a)
        {
            foreach (var item in a)
                foreach (var inner in AllObjects(item)) yield return inner;
        }
    }

    // Objects that describe a JSON object in the schema (not the "properties" maps themselves).
    private static IEnumerable<JsonObject> ObjectTypes(JsonObject schema) =>
        AllObjects(schema).Where(o => o["type"] is JsonValue t && t.GetValue<string>() == "object");

    [Theory]
    [MemberData(nameof(Schemas))]
    public void Every_object_lists_all_its_properties_as_required(string name)
    {
        foreach (var obj in ObjectTypes(Get(name)))
        {
            var props = obj["properties"]!.AsObject().Select(p => p.Key).OrderBy(k => k);
            var required = obj["required"]!.AsArray().Select(r => r!.GetValue<string>()).OrderBy(k => k);
            Assert.Equal(props, required);
        }
    }

    [Theory]
    [MemberData(nameof(Schemas))]
    public void Every_object_forbids_extra_properties(string name)
    {
        foreach (var obj in ObjectTypes(Get(name)))
            Assert.False(obj["additionalProperties"]!.GetValue<bool>());
    }

    [Theory]
    [MemberData(nameof(Schemas))]
    public void Nullable_arrays_use_anyOf(string name)
    {
        // OpenAI rejected type ["array", "null"] inside another such array (table columns -> options).
        foreach (var obj in AllObjects(Get(name)))
            if (obj["type"] is JsonArray types)
                Assert.DoesNotContain("array", types.Select(t => t!.GetValue<string>()));
    }

    [Theory]
    [MemberData(nameof(Schemas))]
    public void Every_reference_points_to_a_definition(string name)
    {
        var schema = Get(name);
        var defs = schema["$defs"]!.AsObject();
        foreach (var obj in AllObjects(schema))
            if (obj["$ref"] is JsonValue r)
                Assert.True(defs.ContainsKey(r.GetValue<string>().Replace("#/$defs/", "")), r.GetValue<string>());
    }

    [Fact]
    public void Field_and_column_types_match_the_enums()
    {
        var fieldNames = Enum.GetValues<FieldType>().Select(t => System.Text.Json.JsonSerializer.Serialize(t).Trim('"'));
        var columnNames = Enum.GetValues<ColumnType>().Select(t => System.Text.Json.JsonSerializer.Serialize(t).Trim('"'));
        Assert.Equal(fieldNames.Order(), FormJsonSchema.FieldTypes.Order());
        Assert.Equal(columnNames.Order(), FormJsonSchema.ColumnTypes.Order());
    }

    [Fact]
    public void Validation_properties_match_the_csharp_class()
    {
        // The AI can only suggest rules the schema lists; the C# class must be able to hold all of them.
        var validation = FormJsonSchema.Form()["$defs"]!["validation"]!["anyOf"]![0]!["properties"]!.AsObject();
        var csharp = typeof(FieldValidation).GetProperties().Select(p => char.ToLowerInvariant(p.Name[0]) + p.Name[1..]);
        Assert.Equal(csharp.Order(), validation.Select(p => p.Key).Order());
    }
}
