using System.Text.Json;
using System.Text.Json.Serialization;

namespace DocToForm.Api.Domain;

public static class Json
{
    // camelCase property names, nulls left out when saving.
    // Enums use the [JsonConverter] on their own type (e.g. RichText -> "rich_text"),
    // so no global enum converter is added here: a global one would override those names.
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };
}
