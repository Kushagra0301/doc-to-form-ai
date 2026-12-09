using System.Text.Json.Nodes;

namespace DocToForm.Api.Ai;

// The JSON Schema sent to OpenAI with "strict": true. In strict mode the model can only
// return JSON that matches this schema exactly, so we never have to repair broken output.
// Strict mode rules: every property is listed in "required", optional values are written
// as a type that also allows null, and "additionalProperties" is always false.
public static class FormJsonSchema
{
    public static readonly string[] FieldTypes =
    [
        "text", "textarea", "rich_text", "number", "date", "email", "phone",
        "dropdown", "radio", "checkbox", "checkbox_group", "checklist",
        "table", "repeating_table", "signature", "static_text"
    ];

    public static readonly string[] ColumnTypes = ["text", "textarea", "number", "date", "dropdown", "checkbox", "static"];

    private static JsonObject Str() => new() { ["type"] = "string" };
    private static JsonObject NullableStr() => new() { ["type"] = new JsonArray("string", "null") };
    private static JsonObject NullableNum() => new() { ["type"] = new JsonArray("number", "null") };
    private static JsonObject NullableInt() => new() { ["type"] = new JsonArray("integer", "null") };

    private static JsonObject Obj(JsonObject props) => new()
    {
        ["type"] = "object",
        ["additionalProperties"] = false,
        ["properties"] = props,
        ["required"] = new JsonArray(props.Select(p => (JsonNode)p.Key).ToArray())
    };

    // Written as anyOf rather than type ["array", "null"]: OpenAI rejects the second form
    // when one nullable array sits inside another (table columns inside a field).
    private static JsonObject NullableArray(JsonNode items) => new()
    {
        ["anyOf"] = new JsonArray(
            new JsonObject { ["type"] = "array", ["items"] = items },
            new JsonObject { ["type"] = "null" })
    };

    private static JsonObject Defs() => new()
    {
        ["option"] = Obj(new JsonObject
        {
            ["value"] = Str(),
            ["label"] = Str()
        }),
        ["column"] = Obj(new JsonObject
        {
            ["id"] = Str(),
            ["label"] = Str(),
            ["type"] = new JsonObject { ["type"] = "string", ["enum"] = new JsonArray(ColumnTypes.Select(t => (JsonNode)t).ToArray()) },
            ["required"] = new JsonObject { ["type"] = "boolean" },
            ["options"] = NullableArray(new JsonObject { ["$ref"] = "#/$defs/option" }),
            ["values"] = NullableArray(Str()),
            ["formula"] = NullableStr()
        }),
        ["validation"] = new JsonObject
        {
            ["anyOf"] = new JsonArray(
                Obj(new JsonObject
                {
                    ["min"] = NullableNum(),
                    ["max"] = NullableNum(),
                    ["minLength"] = NullableInt(),
                    ["maxLength"] = NullableInt(),
                    ["pattern"] = NullableStr(),
                    ["unit"] = NullableStr(),
                    ["checklistRule"] = new JsonObject { ["type"] = new JsonArray("string", "null"), ["enum"] = new JsonArray("all", "none", "any", null) },
                    ["message"] = NullableStr(),
                    ["minDate"] = NullableStr(),
                    ["maxDate"] = NullableStr(),
                    ["wholeNumber"] = new JsonObject { ["type"] = new JsonArray("boolean", "null") },
                    ["minSelected"] = NullableInt(),
                    ["maxSelected"] = NullableInt()
                }),
                new JsonObject { ["type"] = "null" })
        },
        ["field"] = Obj(new JsonObject
        {
            ["id"] = Str(),
            ["type"] = new JsonObject { ["type"] = "string", ["enum"] = new JsonArray(FieldTypes.Select(t => (JsonNode)t).ToArray()) },
            ["label"] = Str(),
            ["description"] = NullableStr(),
            ["required"] = new JsonObject { ["type"] = "boolean" },
            ["placeholder"] = NullableStr(),
            ["defaultValue"] = NullableStr(),
            ["options"] = NullableArray(new JsonObject { ["$ref"] = "#/$defs/option" }),
            ["validation"] = new JsonObject { ["$ref"] = "#/$defs/validation" },
            ["columns"] = NullableArray(new JsonObject { ["$ref"] = "#/$defs/column" }),
            ["fixedRows"] = NullableArray(Str()),
            ["content"] = NullableStr(),
            ["sourceRef"] = NullableStr(),
            ["formula"] = NullableStr()
        }),
        ["section"] = Obj(new JsonObject
        {
            ["id"] = Str(),
            ["title"] = Str(),
            ["description"] = NullableStr(),
            ["fields"] = new JsonObject { ["type"] = "array", ["items"] = new JsonObject { ["$ref"] = "#/$defs/field" } },
            ["sourceRefs"] = NullableArray(Str())
        })
    };

    // Schema for a whole form.
    // A scanned document written out as blocks: the shape the extractors produce.
    public static JsonObject Blocks() => Obj(new JsonObject
    {
        ["blocks"] = new JsonObject
        {
            ["type"] = "array",
            ["items"] = Obj(new JsonObject
            {
                ["kind"] = new JsonObject { ["type"] = "string", ["enum"] = new JsonArray("heading", "paragraph", "list_item", "table") },
                ["level"] = new JsonObject { ["type"] = "integer" },
                ["text"] = Str(),
                ["page"] = new JsonObject { ["type"] = "integer" },
                ["rows"] = NullableArray(new JsonObject { ["type"] = "array", ["items"] = Str() })
            })
        }
    });

    public static JsonObject Form()
    {
        var schema = Obj(new JsonObject
        {
            ["title"] = Str(),
            ["description"] = NullableStr(),
            ["sections"] = new JsonObject { ["type"] = "array", ["items"] = new JsonObject { ["$ref"] = "#/$defs/section" } }
        });
        schema["$defs"] = Defs();
        return schema;
    }

    // Schema for one section, used by "regenerate this section".
    public static JsonObject Section()
    {
        var defs = Defs();
        var section = (JsonObject)defs["section"]!.DeepClone();
        section["$defs"] = defs;
        return section;
    }
}
