using System.Text.RegularExpressions;
using DocToForm.Api.Domain;

namespace DocToForm.Api.Ai;

// Two table shapes the model gets wrong often enough to fix in code, after the AI step only
// (a table a person builds in the editor is left as they made it):
// - A fixed table whose rows are only numbers ("1", "2", "Line 3") is blank lines for entries,
//   so it becomes a repeating table.
// - A table with a Signature column (a sign-off grid) can't be signed, because table cells have
//   no signature control. Each row becomes its own fields: name, signature, date and so on.
public static partial class TableShapes
{
    [GeneratedRegex(@"^\s*(row|line|item|no\.?|#)?\s*\d+\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex NumberedRow();

    [GeneratedRegex(@"\bsignature\b|\bsigned\b|\bsign\b", RegexOptions.IgnoreCase)]
    private static partial Regex SignatureLabel();

    [GeneratedRegex(@"\bdate\b", RegexOptions.IgnoreCase)]
    private static partial Regex DateLabel();

    // Rows that only apply sometimes ("Second approver (if over 5,000)") aren't required.
    [GeneratedRegex(@"\b(if|optional|where applicable|when needed)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Conditional();

    public static FormDefinition Fix(FormDefinition form)
    {
        foreach (var section in form.Sections) Fix(section);
        return form;
    }

    public static FormSection Fix(FormSection section)
    {
        var fields = new List<FormField>();
        foreach (var field in section.Fields)
        {
            if (field.Type == FieldType.Table && field.FixedRows is { Count: >= 2 } rows && rows.All(r => NumberedRow().IsMatch(r)))
                ToRepeating(field);

            if (field.Type == FieldType.Table && field.FixedRows is { Count: > 0 } && field.Columns != null &&
                field.Columns.Any(c => SignatureLabel().IsMatch(c.Label)))
                fields.AddRange(SplitSignOff(field));
            else
                fields.Add(field);
        }
        section.Fields = fields;
        return section;
    }

    private static void ToRepeating(FormField field)
    {
        field.Type = FieldType.RepeatingTable;
        field.FixedRows = null;
        // Read-only columns only mean something next to fixed rows; keep the ones with text as inputs.
        field.Columns = field.Columns?
            .Where(c => c.Type != ColumnType.Static || c.Values?.Any(v => v.Length > 0) == true)
            .Select(c =>
            {
                if (c.Type == ColumnType.Static) c.Type = ColumnType.Text;
                c.Values = null;
                return c;
            })
            .ToList();
    }

    private static IEnumerable<FormField> SplitSignOff(FormField table)
    {
        foreach (var row in table.FixedRows!)
        {
            var required = table.Required && !Conditional().IsMatch(row);
            var rowId = FormNormalizer.Slug(row, "row");
            foreach (var col in table.Columns!)
            {
                // A read-only column is reference text, not something to fill in.
                if (col.Type == ColumnType.Static && !SignatureLabel().IsMatch(col.Label)) continue;

                var field = new FormField
                {
                    Id = $"{table.Id}_{rowId}_{col.Id}",
                    Label = $"{row}: {col.Label.ToLowerInvariant()}",
                    Required = required,
                    SourceRef = table.SourceRef
                };
                if (SignatureLabel().IsMatch(col.Label))
                    field.Type = FieldType.Signature;
                else if (col.Type == ColumnType.Date || DateLabel().IsMatch(col.Label))
                {
                    field.Type = FieldType.Date;
                    field.Validation = new FieldValidation { MaxDate = "today" };
                }
                else
                {
                    field.Type = col.Type switch
                    {
                        ColumnType.Textarea => FieldType.Textarea,
                        ColumnType.Number => FieldType.Number,
                        ColumnType.Dropdown => FieldType.Dropdown,
                        ColumnType.Checkbox => FieldType.Checkbox,
                        _ => FieldType.Text
                    };
                    field.Options = col.Type == ColumnType.Dropdown ? col.Options : null;
                }
                yield return field;
            }
        }
    }
}
