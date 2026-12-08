using System.Text.RegularExpressions;
using DocToForm.Api.Domain;

namespace DocToForm.Api.Ai;

// The model often leaves a field typed-in when it could be worked out. After the AI step this
// fills in formulas for the common cases it can recognise from labels, and only where the model
// left the formula empty:
//   variance / difference next to target and actual   -> actual - target (as % of target when the label says %)
//   line total / amount next to quantity and price    -> quantity * price
//   order total next to a table with line totals      -> sum of them, less a discount %, plus VAT % when those fields exist
//   age next to a date of birth                       -> years(date_of_birth, today())
public static partial class Calculations
{
    [GeneratedRegex(@"\b(variance|difference|deviation|gap)\b", RegexOptions.IgnoreCase)] private static partial Regex Variance();
    [GeneratedRegex(@"\b(target|plan(ned)?|budget(ed)?|expected|goal)\b", RegexOptions.IgnoreCase)] private static partial Regex Target();
    [GeneratedRegex(@"\b(actual|achieved|result|outturn)\b", RegexOptions.IgnoreCase)] private static partial Regex Actual();
    [GeneratedRegex(@"\b(line total|amount|subtotal|line value|total)\b", RegexOptions.IgnoreCase)] private static partial Regex LineTotal();
    [GeneratedRegex(@"\b(qty|quantity|units|no\. of)\b", RegexOptions.IgnoreCase)] private static partial Regex Quantity();
    [GeneratedRegex(@"\b(unit price|price|rate|unit cost|cost each)\b", RegexOptions.IgnoreCase)] private static partial Regex Price();
    [GeneratedRegex(@"\b(order|grand|invoice|overall)?\s*total\b", RegexOptions.IgnoreCase)] private static partial Regex Total();
    [GeneratedRegex(@"\bdiscount\b", RegexOptions.IgnoreCase)] private static partial Regex Discount();
    [GeneratedRegex(@"\b(vat|tax|gst)\b", RegexOptions.IgnoreCase)] private static partial Regex Tax();
    [GeneratedRegex(@"^\s*age\b", RegexOptions.IgnoreCase)] private static partial Regex Age();
    [GeneratedRegex(@"\b(date of birth|birth ?date|dob|born)\b", RegexOptions.IgnoreCase)] private static partial Regex Birth();

    public static FormDefinition Fill(FormDefinition form)
    {
        var fields = form.Sections.SelectMany(s => s.Fields).ToList();

        foreach (var table in fields.Where(f => f.Columns != null))
        {
            var cols = table.Columns!;
            var number = cols.Where(c => c.Type == ColumnType.Number).ToList();
            foreach (var col in cols.Where(c => string.IsNullOrWhiteSpace(c.Formula) && CanCalculate(c, table)))
            {
                var others = number.Where(c => c != col).ToList();
                string? formula = null;
                if (Variance().IsMatch(col.Label) && others.FirstOrDefault(c => Target().IsMatch(c.Label)) is { } t && others.FirstOrDefault(c => Actual().IsMatch(c.Label)) is { } a)
                    formula = col.Label.Contains('%') || col.Label.Contains("percent", StringComparison.OrdinalIgnoreCase)
                        ? $"round(({a.Id} - {t.Id}) / {t.Id} * 100, 1)"
                        : $"{a.Id} - {t.Id}";
                else if (LineTotal().IsMatch(col.Label) && others.FirstOrDefault(c => Quantity().IsMatch(c.Label)) is { } q && others.FirstOrDefault(c => Price().IsMatch(c.Label)) is { } p)
                    formula = $"{q.Id} * {p.Id}";
                if (formula == null) continue;
                col.Type = ColumnType.Number;
                col.Values = null;
                col.Formula = formula;
                col.Required = false;
            }
        }

        var lineTotals = fields.Where(f => f.Type == FieldType.RepeatingTable)
            .SelectMany(f => f.Columns!.Where(c => c.Formula != null && LineTotal().IsMatch(c.Label)).Select(c => $"{f.Id}.{c.Id}"))
            .ToList();
        var numbers = fields.Where(f => f.Type == FieldType.Number).ToList();
        var dates = fields.Where(f => f.Type == FieldType.Date).ToList();

        foreach (var f in numbers.Where(f => string.IsNullOrWhiteSpace(f.Formula)))
        {
            if (lineTotals.Count == 1 && Total().IsMatch(f.Label) && !Discount().IsMatch(f.Label) && !Tax().IsMatch(f.Label))
            {
                var formula = $"sum({lineTotals[0]})";
                if (numbers.FirstOrDefault(n => n != f && Discount().IsMatch(n.Label) && IsPercent(n)) is { } d) formula = $"{formula} * (1 - {d.Id} / 100)";
                if (numbers.FirstOrDefault(n => n != f && Tax().IsMatch(n.Label) && IsPercent(n)) is { } v) formula = $"{formula} * (1 + {v.Id} / 100)";
                Set(f, Wrap(formula));
            }
            else if (Age().IsMatch(f.Label) && dates.FirstOrDefault(d => Birth().IsMatch(d.Label)) is { } dob)
                Set(f, $"years({dob.Id}, today())");
        }
        return form;
    }

    // Either an empty number column or an empty read-only column (the model's usual guess for a
    // column it can't fill in) can become a calculated column.
    private static bool CanCalculate(TableColumn c, FormField table) =>
        c.Type == ColumnType.Number || (c.Type == ColumnType.Static && (c.Values == null || c.Values.All(string.IsNullOrWhiteSpace)));

    private static bool IsPercent(FormField f) =>
        f.Label.Contains('%') || f.Label.Contains("percent", StringComparison.OrdinalIgnoreCase) || f.Label.Contains("rate", StringComparison.OrdinalIgnoreCase) || f.Validation?.Unit == "%";

    private static string Wrap(string formula) => formula.Contains('*') ? $"round({formula}, 2)" : formula;

    private static void Set(FormField f, string formula)
    {
        f.Formula = formula;
        f.Required = false;
        f.DefaultValue = null;
    }

    public static FormSection Fill(FormSection section)
    {
        Fill(new FormDefinition { Sections = [section] });
        return section;
    }
}
