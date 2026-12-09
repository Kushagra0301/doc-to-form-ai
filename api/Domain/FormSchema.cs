using System.Text.Json;
using System.Text.Json.Serialization;

namespace DocToForm.Api.Domain;

// The form schema is the contract shared by the AI, the review editor and the form renderer.
// The AI must return exactly this shape, the editor changes it, and the renderer draws it.

[JsonConverter(typeof(JsonStringEnumConverter<FieldType>))]
public enum FieldType
{
    [JsonStringEnumMemberName("text")] Text,
    [JsonStringEnumMemberName("textarea")] Textarea,
    [JsonStringEnumMemberName("rich_text")] RichText,
    [JsonStringEnumMemberName("number")] Number,
    [JsonStringEnumMemberName("date")] Date,
    [JsonStringEnumMemberName("email")] Email,
    [JsonStringEnumMemberName("phone")] Phone,
    [JsonStringEnumMemberName("dropdown")] Dropdown,
    [JsonStringEnumMemberName("radio")] Radio,
    [JsonStringEnumMemberName("checkbox")] Checkbox,
    [JsonStringEnumMemberName("checkbox_group")] CheckboxGroup,
    [JsonStringEnumMemberName("checklist")] Checklist,
    [JsonStringEnumMemberName("table")] Table,
    [JsonStringEnumMemberName("repeating_table")] RepeatingTable,
    [JsonStringEnumMemberName("signature")] Signature,
    [JsonStringEnumMemberName("static_text")] StaticText
}

// Column types allowed inside a table. Tables don't nest.
[JsonConverter(typeof(JsonStringEnumConverter<ColumnType>))]
public enum ColumnType
{
    [JsonStringEnumMemberName("text")] Text,
    [JsonStringEnumMemberName("textarea")] Textarea,
    [JsonStringEnumMemberName("number")] Number,
    [JsonStringEnumMemberName("date")] Date,
    [JsonStringEnumMemberName("dropdown")] Dropdown,
    [JsonStringEnumMemberName("checkbox")] Checkbox,
    [JsonStringEnumMemberName("static")] Static
}

// How a checklist is judged when the form is submitted.
// all  = every item must be ticked (inclusion criteria)
// none = no item may be ticked (exclusion criteria)
// any  = at least one item must be ticked
[JsonConverter(typeof(JsonStringEnumConverter<ChecklistRule>))]
public enum ChecklistRule
{
    [JsonStringEnumMemberName("all")] All,
    [JsonStringEnumMemberName("none")] None,
    [JsonStringEnumMemberName("any")] Any
}

public sealed class FormDefinition
{
    public string Title { get; set; } = "";
    public string? Description { get; set; }
    public List<FormSection> Sections { get; set; } = [];

    // The form as people fill it in: questions turned off in the editor are left out, and so is a
    // section with nothing left in it. Submissions are checked and worked out against this.
    public FormDefinition WithoutDisabled() => new()
    {
        Title = Title,
        Description = Description,
        Sections = Sections
            .Select(s => new FormSection
            {
                Id = s.Id,
                Title = s.Title,
                Description = s.Description,
                SourceRefs = s.SourceRefs,
                Fields = s.Fields.Where(f => !f.Disabled).ToList()
            })
            .Where(s => s.Fields.Count > 0)
            .ToList()
    };

    // What someone who may only fill the form in is sent: no turned-off questions, and nothing that
    // points back into the source document they can't see.
    public FormDefinition ForFilling()
    {
        var def = WithoutDisabled();
        foreach (var s in def.Sections)
        {
            s.SourceRefs = null;
            s.Fields = s.Fields.Select(f => JsonSerializer.Deserialize<FormField>(JsonSerializer.Serialize(f, Json.Options), Json.Options)!).ToList();
            foreach (var f in s.Fields) f.SourceRef = null;
        }
        return def;
    }
}

public sealed class FormSection
{
    public string Id { get; set; } = "";
    public string Title { get; set; } = "";
    public string? Description { get; set; }
    public List<FormField> Fields { get; set; } = [];
    // Ids of the document blocks this section came from, e.g. ["b12", "b13"].
    public List<string>? SourceRefs { get; set; }
}

public sealed class FormField
{
    public string Id { get; set; } = "";
    public FieldType Type { get; set; }
    public string Label { get; set; } = "";
    public string? Description { get; set; }
    public bool Required { get; set; }
    public string? Placeholder { get; set; }
    public string? DefaultValue { get; set; }
    // dropdown, radio, checkbox_group, checklist
    public List<FieldOption>? Options { get; set; }
    public FieldValidation? Validation { get; set; }
    // table, repeating_table
    public List<TableColumn>? Columns { get; set; }
    // table only: the fixed row labels, e.g. ["Primary", "Key Secondary 1"]
    public List<string>? FixedRows { get; set; }
    // static_text only: the text shown to the user
    public string? Content { get; set; }
    public string? SourceRef { get; set; }
    // number only: worked out from other answers instead of typed in, e.g. "years(date_of_birth, today())".
    // See Formula.cs for the language.
    public string? Formula { get; set; }
    // Turned off in the editor: kept in the form, but not shown or asked when it is filled in.
    // Set only by people; the AI never sees or sets it.
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool Disabled { get; set; }
    // Shown in the form with its default answer, which nobody filling it in can change; the API
    // stores the default whatever is sent. Calculated fields are always read-only. Set in the editor.
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool ReadOnly { get; set; }
    // Shown instead of "X is required." when a required question is left empty. Set in the editor.
    public string? RequiredMessage { get; set; }
}

public sealed class FieldOption
{
    public string Value { get; set; } = "";
    public string Label { get; set; } = "";
}

public sealed class FieldValidation
{
    public double? Min { get; set; }
    public double? Max { get; set; }
    public int? MinLength { get; set; }
    public int? MaxLength { get; set; }
    public string? Pattern { get; set; }
    public string? Unit { get; set; }
    public ChecklistRule? ChecklistRule { get; set; }
    public string? Message { get; set; }

    // Dates: "YYYY-MM-DD" or "today". A date of birth uses MaxDate = "today".
    public string? MinDate { get; set; }
    public string? MaxDate { get; set; }

    // Numbers: no decimals allowed, for ages and counts.
    public bool? WholeNumber { get; set; }

    // Checkboxes: how few and how many boxes may be ticked.
    public int? MinSelected { get; set; }
    public int? MaxSelected { get; set; }
}

public sealed class TableColumn
{
    public string Id { get; set; } = "";
    public string Label { get; set; } = "";
    public ColumnType Type { get; set; }
    public bool Required { get; set; }
    public List<FieldOption>? Options { get; set; }
    // Read-only ("static") columns in a fixed table: the text shown in each row, in row order.
    public List<string>? Values { get; set; }
    // number columns only: worked out from the other cells in the row, e.g. "actual - target".
    public string? Formula { get; set; }
}
