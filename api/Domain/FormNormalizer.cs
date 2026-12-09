using System.Text.RegularExpressions;

namespace DocToForm.Api.Domain;

// Cleans up a form before it is saved: makes ids safe and unique, removes options or
// columns from field types that don't use them, and fills in obvious gaps. The AI output
// and the editor's output both pass through here, so the stored form is always tidy.
public static partial class FormNormalizer
{
    [GeneratedRegex(@"[^a-z0-9]+")]
    private static partial Regex NonSlug();

    private static readonly HashSet<FieldType> OptionTypes =
        [FieldType.Dropdown, FieldType.Radio, FieldType.CheckboxGroup, FieldType.Checklist];

    private static readonly HashSet<FieldType> TableTypes = [FieldType.Table, FieldType.RepeatingTable];

    // A read-only field holds one fixed answer, so it has to be a kind of answer a default can give.
    private static readonly HashSet<FieldType> NoReadOnly =
        [FieldType.Table, FieldType.RepeatingTable, FieldType.Signature, FieldType.StaticText];

    public static string Slug(string s, string fallback)
    {
        var slug = NonSlug().Replace(s.ToLowerInvariant(), "_").Trim('_');
        if (slug.Length > 60) slug = slug[..60].Trim('_');
        return slug.Length == 0 ? fallback : slug;
    }

    public static FormDefinition Normalize(FormDefinition form)
    {
        form.Title = string.IsNullOrWhiteSpace(form.Title) ? "Untitled form" : form.Title.Trim();
        var usedSectionIds = new HashSet<string>();
        var usedFieldIds = new HashSet<string>();

        for (var s = 0; s < form.Sections.Count; s++)
        {
            var section = form.Sections[s];
            section.Id = Unique(Slug(string.IsNullOrWhiteSpace(section.Id) ? section.Title : section.Id, $"section_{s + 1}"), usedSectionIds);
            section.Title = string.IsNullOrWhiteSpace(section.Title) ? $"Section {s + 1}" : section.Title.Trim();

            for (var f = 0; f < section.Fields.Count; f++)
            {
                var field = section.Fields[f];
                field.Id = Unique(Slug(string.IsNullOrWhiteSpace(field.Id) ? field.Label : field.Id, $"field_{s + 1}_{f + 1}"), usedFieldIds);
                field.Label = field.Label?.Trim() ?? "";

                if (!OptionTypes.Contains(field.Type)) field.Options = null;
                else field.Options = CleanOptions(field.Options);

                if (!TableTypes.Contains(field.Type)) field.Columns = null;
                else
                {
                    var usedCols = new HashSet<string>();
                    field.Columns = (field.Columns ?? []).Select((c, i) =>
                    {
                        c.Id = Unique(Slug(string.IsNullOrWhiteSpace(c.Id) ? c.Label : c.Id, $"col_{i + 1}"), usedCols);
                        c.Options = c.Type == ColumnType.Dropdown ? CleanOptions(c.Options) : null;
                        c.Formula = c.Type == ColumnType.Number ? Clean(c.Formula) : null;
                        if (c.Formula != null) c.Required = false;
                        c.Values = c.Type == ColumnType.Static && field.Type == FieldType.Table
                            ? FitValues(c.Values, field.FixedRows?.Count ?? 0)
                            : null;
                        return c;
                    }).ToList();
                    // Every column copied from the document: nothing to fill in, so nothing to require.
                    if (field.Columns.All(c => c.Type == ColumnType.Static || c.Formula != null)) field.Required = false;
                }

                field.Formula = field.Type == FieldType.Number ? Clean(field.Formula) : null;
                if (field.Formula != null) { field.Placeholder = null; field.Required = false; field.DefaultValue = null; }
                if (field.Type != FieldType.Table) field.FixedRows = null;
                if (field.Type != FieldType.StaticText) field.Content = null;
                if (field.Type == FieldType.StaticText) field.Required = false;
                if (NoReadOnly.Contains(field.Type) || field.Formula != null) field.ReadOnly = false;
                if (field.ReadOnly) field.Required = false;
                if (field.Validation != null && IsEmpty(field.Validation)) field.Validation = null;
            }
        }
        return form;
    }

    private static string? Clean(string? formula) => string.IsNullOrWhiteSpace(formula) ? null : formula.Trim();

    // One value per fixed row: trimmed, padded with "" or cut to the row count.
    private static List<string>? FitValues(List<string>? values, int rows)
    {
        if (values == null || values.All(string.IsNullOrWhiteSpace)) return null;
        return Enumerable.Range(0, rows).Select(i => i < values.Count ? (values[i] ?? "").Trim() : "").ToList();
    }

    private static List<FieldOption> CleanOptions(List<FieldOption>? options)
    {
        var used = new HashSet<string>();
        return (options ?? [])
            .Where(o => !string.IsNullOrWhiteSpace(o.Label) || !string.IsNullOrWhiteSpace(o.Value))
            .Select((o, i) =>
            {
                var label = string.IsNullOrWhiteSpace(o.Label) ? o.Value : o.Label.Trim();
                return new FieldOption { Label = label, Value = Unique(Slug(string.IsNullOrWhiteSpace(o.Value) ? label : o.Value, $"option_{i + 1}"), used) };
            })
            .ToList();
    }

    private static bool IsEmpty(FieldValidation v) =>
        v.Min == null && v.Max == null && v.MinLength == null && v.MaxLength == null &&
        string.IsNullOrWhiteSpace(v.Pattern) && string.IsNullOrWhiteSpace(v.Unit) &&
        v.ChecklistRule == null && string.IsNullOrWhiteSpace(v.Message) &&
        string.IsNullOrWhiteSpace(v.MinDate) && string.IsNullOrWhiteSpace(v.MaxDate) &&
        v.WholeNumber != true && v.MinSelected == null && v.MaxSelected == null;

    private static string Unique(string id, HashSet<string> used)
    {
        var candidate = id;
        var n = 2;
        while (!used.Add(candidate)) candidate = $"{id}_{n++}";
        return candidate;
    }
}
