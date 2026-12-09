using System.Text.Json;
using System.Text.RegularExpressions;

namespace DocToForm.Api.Domain;

public sealed record ValidationIssue(string Path, string Message);

public static class FormValidator
{
    // Checks that a form definition can actually be rendered and filled in.
    // Run before saving and required to pass before publishing.
    public static List<ValidationIssue> ValidateDefinition(FormDefinition form)
    {
        var issues = new List<ValidationIssue>();
        if (string.IsNullOrWhiteSpace(form.Title)) issues.Add(new("title", "The form needs a title."));
        if (form.Sections.Count == 0) issues.Add(new("sections", "The form needs at least one section."));

        var fieldIds = new HashSet<string>();
        var sectionIds = new HashSet<string>();
        var inputCount = 0;

        for (var s = 0; s < form.Sections.Count; s++)
        {
            var section = form.Sections[s];
            var sp = $"sections[{s}]";
            if (string.IsNullOrWhiteSpace(section.Id)) issues.Add(new($"{sp}.id", "Section id is missing."));
            else if (!sectionIds.Add(section.Id)) issues.Add(new($"{sp}.id", $"Section id '{section.Id}' is used twice."));
            if (string.IsNullOrWhiteSpace(section.Title)) issues.Add(new($"{sp}.title", "Section title is missing."));

            for (var f = 0; f < section.Fields.Count; f++)
            {
                var field = section.Fields[f];
                var fp = $"{sp}.fields[{f}]";
                if (field.Type != FieldType.StaticText) inputCount++;

                if (string.IsNullOrWhiteSpace(field.Id)) issues.Add(new($"{fp}.id", "Field id is missing."));
                else if (!fieldIds.Add(field.Id)) issues.Add(new($"{fp}.id", $"Field id '{field.Id}' is used twice."));

                if (field.Type != FieldType.StaticText && string.IsNullOrWhiteSpace(field.Label))
                    issues.Add(new($"{fp}.label", "Field label is missing."));

                switch (field.Type)
                {
                    case FieldType.Radio when (field.Options?.Count ?? 0) < 2:
                        issues.Add(new($"{fp}.options", $"'{field.Label}' needs at least 2 options."));
                        break;
                    case FieldType.Dropdown or FieldType.CheckboxGroup or FieldType.Checklist when (field.Options?.Count ?? 0) < 1:
                        issues.Add(new($"{fp}.options", $"'{field.Label}' needs at least 1 option."));
                        break;
                    case FieldType.Table or FieldType.RepeatingTable when (field.Columns?.Count ?? 0) < 1:
                        issues.Add(new($"{fp}.columns", $"'{field.Label}' needs at least 1 column."));
                        break;
                    case FieldType.Table when (field.FixedRows?.Count ?? 0) < 1:
                        issues.Add(new($"{fp}.fixedRows", $"'{field.Label}' is a fixed table and needs at least 1 row."));
                        break;
                    case FieldType.StaticText when string.IsNullOrWhiteSpace(field.Content):
                        issues.Add(new($"{fp}.content", "Static text has no content."));
                        break;
                }

                if (field.Columns != null)
                {
                    for (var c = 0; c < field.Columns.Count; c++)
                    {
                        var col = field.Columns[c];
                        if (string.IsNullOrWhiteSpace(col.Label)) issues.Add(new($"{fp}.columns[{c}].label", "Column label is missing."));
                        if (col.Type == ColumnType.Dropdown && (col.Options?.Count ?? 0) < 1)
                            issues.Add(new($"{fp}.columns[{c}].options", $"Column '{col.Label}' needs options."));
                    }
                }

                var v = field.Validation;
                if (v != null)
                {
                    if (v.Min > v.Max) issues.Add(new($"{fp}.validation", $"'{field.Label}': min is greater than max."));
                    if (v.MinLength > v.MaxLength) issues.Add(new($"{fp}.validation", $"'{field.Label}': min length is greater than max length."));
                    if (!string.IsNullOrWhiteSpace(v.Pattern) && !IsValidRegex(v.Pattern))
                        issues.Add(new($"{fp}.validation.pattern", $"'{field.Label}': the pattern is not a valid regular expression."));
                    if (v.ChecklistRule != null && field.Type != FieldType.Checklist)
                        issues.Add(new($"{fp}.validation.checklistRule", $"'{field.Label}': a checklist rule only applies to checklists."));
                    if (!string.IsNullOrWhiteSpace(v.MinDate) && ParseLimit(v.MinDate, 0) == null)
                        issues.Add(new($"{fp}.validation.minDate", $"'{field.Label}': the earliest date must be a date or \"today\"."));
                    if (!string.IsNullOrWhiteSpace(v.MaxDate) && ParseLimit(v.MaxDate, 0) == null)
                        issues.Add(new($"{fp}.validation.maxDate", $"'{field.Label}': the latest date must be a date or \"today\"."));
                    if (ParseLimit(v.MinDate, 0) is { } lo && ParseLimit(v.MaxDate, 0) is { } hi && lo > hi)
                        issues.Add(new($"{fp}.validation", $"'{field.Label}': the earliest date is after the latest date."));
                    if (v.MinSelected > v.MaxSelected)
                        issues.Add(new($"{fp}.validation", $"'{field.Label}': the fewest boxes to tick is more than the most."));
                    if (v.MinSelected > (field.Options?.Count ?? 0) && field.Type == FieldType.CheckboxGroup)
                        issues.Add(new($"{fp}.validation.minSelected", $"'{field.Label}' asks for more ticks than it has options."));
                }
            }
        }

        issues.AddRange(CheckFormulas(form));
        issues.AddRange(CheckTurnedOff(form));

        if (form.Sections.Count > 0 && inputCount == 0)
            issues.Add(new("sections", "The form has no input fields, only static text."));
        return issues;
    }

    // Formulas must parse and name fields (or, in a table, columns) that exist, and must not
    // depend on themselves.
    private static IEnumerable<ValidationIssue> CheckFormulas(FormDefinition form)
    {
        var fields = form.Sections.SelectMany((s, si) => s.Fields.Select((f, fi) => (f, path: $"sections[{si}].fields[{fi}]"))).ToList();
        var fieldIds = fields.Select(x => x.f.Id).ToHashSet();
        var tableCols = fields.Where(x => x.f.Columns != null)
            .SelectMany(x => x.f.Columns!.Select(c => $"{x.f.Id}.{c.Id}")).ToHashSet();

        foreach (var (f, path) in fields)
        {
            if (!string.IsNullOrWhiteSpace(f.Formula))
            {
                var problem = Formula.Check(f.Formula, fieldIds, tableCols);
                if (problem != null) yield return new($"{path}.formula", $"'{f.Label}': {problem}");
                else if (DependsOn(f.Id, f.Formula, fields.Select(x => x.f).ToList()))
                    yield return new($"{path}.formula", $"'{f.Label}': the formula depends on its own answer.");
            }
            for (var c = 0; c < (f.Columns?.Count ?? 0); c++)
            {
                var col = f.Columns![c];
                if (string.IsNullOrWhiteSpace(col.Formula)) continue;
                var names = new HashSet<string>(fieldIds);
                names.UnionWith(f.Columns.Select(x => x.Id));
                var problem = Formula.Check(col.Formula, names, tableCols);
                if (problem != null) yield return new($"{path}.columns[{c}].formula", $"'{f.Label}', column '{col.Label}': {problem}");
                else if (ColumnLoop(col.Id, f.Columns))
                    yield return new($"{path}.columns[{c}].formula", $"'{f.Label}', column '{col.Label}': the formula depends on its own cell.");
            }
        }
    }

    // A calculation that uses a question which is turned off would always come out blank.
    private static IEnumerable<ValidationIssue> CheckTurnedOff(FormDefinition form)
    {
        var off = form.Sections.SelectMany(s => s.Fields).Where(f => f.Disabled).ToDictionary(f => f.Id);
        if (off.Count == 0) yield break;
        for (var si = 0; si < form.Sections.Count; si++)
            for (var fi = 0; fi < form.Sections[si].Fields.Count; fi++)
            {
                var f = form.Sections[si].Fields[fi];
                if (f.Disabled) continue;
                var formulas = new List<(string path, string label, string? formula)> { ($"sections[{si}].fields[{fi}].formula", f.Label, f.Formula) };
                for (var c = 0; c < (f.Columns?.Count ?? 0); c++)
                    formulas.Add(($"sections[{si}].fields[{fi}].columns[{c}].formula", $"{f.Label}', column '{f.Columns![c].Label}", f.Columns[c].Formula));
                foreach (var (path, label, formula) in formulas)
                {
                    if (string.IsNullOrWhiteSpace(formula)) continue;
                    IEnumerable<Formula.Ref> refs;
                    try { refs = Formula.Refs(Formula.Parse(formula)).ToList(); }
                    catch (Formula.FormulaException) { continue; }
                    var used = refs.Select(r => r.Name).FirstOrDefault(off.ContainsKey);
                    if (used != null)
                        yield return new(path, $"'{label}' uses '{off[used].Label}', which is turned off. Turn it back on or change the calculation.");
                }
            }
    }

    private static bool DependsOn(string start, string formula, List<FormField> fields)
    {
        var byId = fields.ToDictionary(f => f.Id);
        var seen = new HashSet<string>();
        var stack = new Stack<string>(Names(formula));
        while (stack.Count > 0)
        {
            var id = stack.Pop();
            if (id == start) return true;
            if (!seen.Add(id) || !byId.TryGetValue(id, out var f) || string.IsNullOrWhiteSpace(f.Formula)) continue;
            foreach (var n in Names(f.Formula)) stack.Push(n);
        }
        return false;
    }

    private static bool ColumnLoop(string start, List<TableColumn> cols)
    {
        var byId = cols.ToDictionary(c => c.Id);
        var seen = new HashSet<string>();
        var stack = new Stack<string>(Names(byId[start].Formula!));
        while (stack.Count > 0)
        {
            var id = stack.Pop();
            if (id == start) return true;
            if (!seen.Add(id) || !byId.TryGetValue(id, out var c) || string.IsNullOrWhiteSpace(c.Formula)) continue;
            foreach (var n in Names(c.Formula)) stack.Push(n);
        }
        return false;
    }

    private static IEnumerable<string> Names(string formula)
    {
        try { return Formula.Refs(Formula.Parse(formula)).Where(r => r.Column == null).Select(r => r.Name).ToList(); }
        catch (Formula.FormulaException) { return []; }
    }

    // Limits on one answer, so a public form can't be used to store anything large.
    public const int MaxAnswerChars = 20_000;
    public const int MaxSignatureChars = 400_000; // a drawn signature as a PNG data URL
    public const int MaxRows = 200;

    // Keeps only answers to the form's own questions (and, in tables, its own columns), so nothing
    // else sent to the public submit endpoint is stored.
    public static Dictionary<string, JsonElement> KnownAnswersOnly(FormDefinition form, Dictionary<string, JsonElement> data)
    {
        var kept = new Dictionary<string, JsonElement>();
        foreach (var field in form.Sections.SelectMany(s => s.Fields))
        {
            if (field.Type == FieldType.StaticText || !data.TryGetValue(field.Id, out var value)) continue;
            if (field.Type is FieldType.Table or FieldType.RepeatingTable && value.ValueKind == JsonValueKind.Array)
            {
                var cols = (field.Columns ?? []).Where(c => c.Type != ColumnType.Static).Select(c => c.Id).ToHashSet();
                var typed = (field.Columns ?? []).Where(c => c.Type != ColumnType.Static && c.Formula == null).Select(c => c.Id).ToHashSet();
                var rows = value.EnumerateArray().Select(r => r.ValueKind == JsonValueKind.Object
                    ? JsonSerializer.SerializeToElement(r.EnumerateObject().Where(p => cols.Contains(p.Name)).ToDictionary(p => p.Name, p => p.Value))
                    : r);
                // In a repeating table, a row with nothing typed in isn't an answer: "add at least one row"
                // must not be met by an empty one.
                if (field.Type == FieldType.RepeatingTable)
                    rows = rows.Where(r => r.ValueKind != JsonValueKind.Object ||
                        r.EnumerateObject().Any(p => typed.Contains(p.Name) && !IsEmpty(p.Value)));
                value = JsonSerializer.SerializeToElement(rows.ToList());
            }
            kept[field.Id] = value;
        }
        return kept;
    }

    // Rich text answers keep only paragraphs, line breaks, bold, italic and lists, with no attributes,
    // so a stored answer can't carry a script or a link wherever it is shown later.
    public static Dictionary<string, JsonElement> CleanRichText(FormDefinition form, Dictionary<string, JsonElement> data)
    {
        var result = new Dictionary<string, JsonElement>(data);
        foreach (var f in form.Sections.SelectMany(s => s.Fields).Where(f => f.Type == FieldType.RichText))
            if (result.TryGetValue(f.Id, out var v) && v.ValueKind == JsonValueKind.String)
                result[f.Id] = JsonSerializer.SerializeToElement(CleanHtml(v.GetString()!));
        return result;
    }

    private static readonly Regex AllowedTag = new(@"^<(/?)(p|br|strong|em|ul|ol|li)\b[^>]*>$", RegexOptions.IgnoreCase);

    public static string CleanHtml(string html)
    {
        // Every tag is either reduced to its bare allowed form or removed; text between tags stays.
        var cleaned = Regex.Replace(html, @"<[^>]*>?", m =>
        {
            var t = AllowedTag.Match(m.Value);
            return t.Success ? $"<{t.Groups[1].Value}{t.Groups[2].Value.ToLowerInvariant()}>" : "";
        });
        return RichText(cleaned).Length == 0 ? "" : cleaned;
    }

    // The words of a rich text answer, for "required" and length checks (mirrors richToText in rich-text.ts).
    public static string RichText(string html)
    {
        var s = Regex.Replace(html, @"<li[^>]*>", "• ", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, @"<br\s*/?>|</(p|li|ul|ol)>", "\n", RegexOptions.IgnoreCase);
        s = Regex.Replace(s, "<[^>]*>", "");
        return System.Net.WebUtility.HtmlDecode(s).Trim();
    }

    // A read-only question always holds its default answer, whatever the browser sent.
    public static Dictionary<string, JsonElement> ReadOnlyAnswers(FormDefinition form, Dictionary<string, JsonElement> data)
    {
        var result = new Dictionary<string, JsonElement>(data);
        foreach (var f in form.Sections.SelectMany(s => s.Fields).Where(f => f.ReadOnly))
        {
            var answer = DefaultAnswer(f);
            if (answer is { } a) result[f.Id] = a;
            else result.Remove(f.Id);
        }
        return result;
    }

    // The default answer in the shape a submission holds it (mirrors defaultValues() in build-zod.ts).
    private static JsonElement? DefaultAnswer(FormField f)
    {
        var d = f.DefaultValue?.Trim() ?? "";
        switch (f.Type)
        {
            case FieldType.Checkbox:
                return JsonSerializer.SerializeToElement(d == "true");
            case FieldType.CheckboxGroup:
            case FieldType.Checklist:
                return JsonSerializer.SerializeToElement(d.Split(',').Select(x => x.Trim()).Where(x => x.Length > 0).ToList());
            case FieldType.Number:
                return double.TryParse(d, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var n)
                    ? JsonSerializer.SerializeToElement(n)
                    : null;
            default:
                return d.Length > 0 ? JsonSerializer.SerializeToElement(d) : null;
        }
    }

    // Checks a submission against the published form: required fields, ranges, checklist rules.
    public static List<ValidationIssue> ValidateSubmission(FormDefinition form, Dictionary<string, JsonElement> data)
    {
        var issues = new List<ValidationIssue>();
        foreach (var field in form.Sections.SelectMany(s => s.Fields))
        {
            if (field.Type == FieldType.StaticText) continue;
            data.TryGetValue(field.Id, out var value);
            var empty = IsEmpty(value);

            // A "none" checklist (exclusion criteria) is answered correctly by ticking nothing,
            // so an empty value can't count as "missing" for it.
            var noneChecklist = field.Type == FieldType.Checklist && field.Validation?.ChecklistRule == ChecklistRule.None;
            if (field.Required && empty && !noneChecklist)
            {
                issues.Add(new(field.Id, string.IsNullOrWhiteSpace(field.RequiredMessage) ? $"{field.Label} is required." : field.RequiredMessage));
                continue;
            }
            if (empty) continue;
            // The browser always sends the right kind of answer; anything else came from somewhere else.
            if (WrongAnswer(field, value) is { } wrong)
            {
                issues.Add(new(field.Id, wrong));
                continue;
            }

            var v = field.Validation;
            if (field.Type == FieldType.Number && value.ValueKind == JsonValueKind.Number)
            {
                var n = value.GetDouble();
                if (v?.Min != null && n < v.Min) issues.Add(new(field.Id, v.Message ?? $"{field.Label} must be at least {v.Min}."));
                if (v?.Max != null && n > v.Max) issues.Add(new(field.Id, v.Message ?? $"{field.Label} must be at most {v.Max}."));
                if (v?.WholeNumber == true && n != Math.Floor(n)) issues.Add(new(field.Id, v.Message ?? $"{field.Label} must be a whole number."));
            }

            if (field.Type == FieldType.Email && value.ValueKind == JsonValueKind.String &&
                !Regex.IsMatch(value.GetString() ?? "", @"^[^\s@]+@[^\s@]+\.[^\s@]+$"))
                issues.Add(new(field.Id, v?.Message ?? $"{field.Label} is not a valid email address."));

            // A phone number without its own format still needs to look like one (as in the browser).
            if (field.Type == FieldType.Phone && string.IsNullOrWhiteSpace(v?.Pattern) && !IsPhone(value.GetString() ?? ""))
                issues.Add(new(field.Id, v?.Message ?? $"{field.Label} is not a valid phone number."));

            if (field.Type == FieldType.Date && value.ValueKind == JsonValueKind.String)
            {
                if (!DateOnly.TryParseExact(value.GetString(), "yyyy-MM-dd", out var d))
                    issues.Add(new(field.Id, v?.Message ?? $"{field.Label} is not a valid date."));
                else
                {
                    // "today" gets a day of slack: the server runs on UTC, people fill forms in their own time zone.
                    if (ParseLimit(v?.MinDate, -1) is { } min && d < min)
                        issues.Add(new(field.Id, v!.Message ?? $"{field.Label} can't be before {Describe(v.MinDate!)}."));
                    if (ParseLimit(v?.MaxDate, 1) is { } max && d > max)
                        issues.Add(new(field.Id, v!.Message ?? $"{field.Label} can't be after {Describe(v.MaxDate!)}."));
                }
            }

            if (field.Type == FieldType.CheckboxGroup && value.ValueKind == JsonValueKind.Array)
            {
                var ticked = value.GetArrayLength();
                if (v?.MinSelected != null && ticked < v.MinSelected) issues.Add(new(field.Id, v.Message ?? $"Tick at least {v.MinSelected} in '{field.Label}'."));
                if (v?.MaxSelected != null && ticked > v.MaxSelected) issues.Add(new(field.Id, v.Message ?? $"Tick at most {v.MaxSelected} in '{field.Label}'."));
            }

            if (value.ValueKind == JsonValueKind.String && v != null)
            {
                var s = field.Type == FieldType.RichText ? RichText(value.GetString() ?? "") : value.GetString() ?? "";
                if (v.MinLength != null && s.Length < v.MinLength) issues.Add(new(field.Id, v.Message ?? $"{field.Label} is too short."));
                if (v.MaxLength != null && s.Length > v.MaxLength) issues.Add(new(field.Id, v.Message ?? $"{field.Label} is too long."));
                if (!string.IsNullOrWhiteSpace(v.Pattern) && IsValidRegex(v.Pattern) &&
                    !Regex.IsMatch(s, v.Pattern, RegexOptions.None, TimeSpan.FromMilliseconds(200)))
                    issues.Add(new(field.Id, v.Message ?? $"{field.Label} has the wrong format."));
            }

            // A choice must be one of the field's options (the browser only offers those, but the API
            // can be called directly).
            var allowed = field.Options?.Select(o => o.Value).ToHashSet();
            if (allowed != null && field.Type is FieldType.Dropdown or FieldType.Radio &&
                (value.ValueKind != JsonValueKind.String || !allowed.Contains(value.GetString()!)))
                issues.Add(new(field.Id, $"Choose one of the options for {field.Label}."));
            if (allowed != null && field.Type is FieldType.CheckboxGroup or FieldType.Checklist && value.ValueKind == JsonValueKind.Array &&
                value.EnumerateArray().Any(x => x.ValueKind != JsonValueKind.String || !allowed.Contains(x.GetString()!)))
                issues.Add(new(field.Id, $"{field.Label} has an answer that isn't one of its options."));

            if (field.Type is FieldType.Table or FieldType.RepeatingTable)
                issues.AddRange(ValidateRows(field, value));

            if (field.Type == FieldType.Checklist && v?.ChecklistRule != null && value.ValueKind == JsonValueKind.Array)
            {
                var ticked = value.GetArrayLength();
                var total = field.Options?.Count ?? 0;
                var ok = v.ChecklistRule switch
                {
                    ChecklistRule.All => ticked == total,
                    ChecklistRule.None => ticked == 0,
                    _ => ticked > 0
                };
                if (!ok) issues.Add(new(field.Id, v.Message ?? v.ChecklistRule switch
                {
                    ChecklistRule.All => $"All items in '{field.Label}' must be met.",
                    ChecklistRule.None => $"No item in '{field.Label}' may apply.",
                    _ => $"Select at least one item in '{field.Label}'."
                }));
            }
        }
        return issues;
    }

    private static string? WrongAnswer(FormField field, JsonElement value)
    {
        var rightKind = field.Type switch
        {
            FieldType.Number => value.ValueKind == JsonValueKind.Number,
            FieldType.Checkbox => value.ValueKind == JsonValueKind.True,
            FieldType.CheckboxGroup or FieldType.Checklist =>
                value.ValueKind == JsonValueKind.Array && value.EnumerateArray().All(x => x.ValueKind == JsonValueKind.String),
            FieldType.Table or FieldType.RepeatingTable => true, // checked row by row in ValidateRows
            _ => value.ValueKind == JsonValueKind.String
        };
        if (!rightKind) return $"{field.Label} has the wrong kind of answer.";

        if (field.Type is FieldType.CheckboxGroup or FieldType.Checklist)
        {
            var ticked = value.EnumerateArray().Select(x => x.GetString()).ToList();
            if (ticked.Distinct().Count() != ticked.Count) return $"{field.Label} has the same answer ticked twice.";
        }
        if (value.ValueKind == JsonValueKind.String)
        {
            var s = value.GetString()!;
            if (field.Type == FieldType.Signature)
            {
                // A drawn signature is a PNG data URL; a typed one is "typed:" and the name.
                var ok = (s.StartsWith("data:image/png;base64,", StringComparison.Ordinal) && s.Length <= MaxSignatureChars) ||
                         (s.StartsWith("typed:", StringComparison.Ordinal) && s.Length <= 206);
                if (!ok) return $"{field.Label} isn't a valid signature.";
            }
            else if (s.Length > MaxAnswerChars) return $"{field.Label} is too long.";
        }
        return null;
    }

    // Table cells: required columns filled, numbers and dates readable, dropdowns from their options.
    private static IEnumerable<ValidationIssue> ValidateRows(FormField field, JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.Array)
        {
            yield return new(field.Id, $"{field.Label} must be a list of rows.");
            yield break;
        }
        var rows = value.EnumerateArray().ToList();
        if (field.Type == FieldType.Table && field.FixedRows != null && rows.Count > field.FixedRows.Count)
            yield return new(field.Id, $"{field.Label} has more rows than the table allows.");
        if (rows.Count > MaxRows)
        {
            yield return new(field.Id, $"{field.Label} has more than {MaxRows} rows.");
            yield break;
        }
        for (var i = 0; i < rows.Count; i++)
        {
            var rowName = field.FixedRows != null && i < field.FixedRows.Count ? $"'{field.FixedRows[i]}'" : $"row {i + 1}";
            if (rows[i].ValueKind != JsonValueKind.Object)
            {
                yield return new(field.Id, $"{field.Label}: {rowName} is not a row.");
                continue;
            }
            foreach (var col in field.Columns ?? [])
            {
                if (col.Type == ColumnType.Static) continue;
                rows[i].TryGetProperty(col.Id, out var cell);
                var kindOk = col.Type == ColumnType.Checkbox
                    ? cell.ValueKind is JsonValueKind.Undefined or JsonValueKind.Null or JsonValueKind.True or JsonValueKind.False
                    : cell.ValueKind is JsonValueKind.Undefined or JsonValueKind.Null or JsonValueKind.String or JsonValueKind.Number;
                if (!kindOk || (cell.ValueKind == JsonValueKind.String && cell.GetString()!.Length > MaxAnswerChars))
                {
                    yield return new(field.Id, $"{field.Label}: {col.Label} in {rowName} isn't valid.");
                    continue;
                }
                var text = cell.ValueKind switch
                {
                    JsonValueKind.String => cell.GetString()!.Trim(),
                    JsonValueKind.Number => cell.GetRawText(),
                    _ => ""
                };
                if (col.Type == ColumnType.Checkbox) continue;
                if (text.Length == 0)
                {
                    if (col.Required) yield return new(field.Id, $"{field.Label}: {col.Label} is required in {rowName}.");
                    continue;
                }
                var bad = col.Type switch
                {
                    ColumnType.Number => !double.TryParse(text, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out _),
                    ColumnType.Date => !DateOnly.TryParseExact(text, "yyyy-MM-dd", out _),
                    ColumnType.Dropdown => col.Options != null && col.Options.All(o => o.Value != text),
                    _ => false
                };
                if (bad) yield return new(field.Id, $"{field.Label}: {col.Label} in {rowName} isn't valid.");
            }
        }
    }

    internal static bool IsPhone(string s)
    {
        var digits = s.Count(char.IsAsciiDigit);
        return Regex.IsMatch(s.Trim(), @"^\+?[0-9 ().\-]+$") && digits is >= 7 and <= 15;
    }

    private static bool IsEmpty(JsonElement v) => v.ValueKind switch
    {
        JsonValueKind.Undefined or JsonValueKind.Null => true,
        JsonValueKind.String => string.IsNullOrWhiteSpace(v.GetString()),
        JsonValueKind.Array => v.GetArrayLength() == 0,
        JsonValueKind.False => true,
        _ => false
    };

    // A date limit is "today" or a "YYYY-MM-DD" date. slackDays widens "today" (see the date check).
    private static DateOnly? ParseLimit(string? limit, int slackDays)
    {
        if (string.IsNullOrWhiteSpace(limit)) return null;
        if (limit.Trim().Equals("today", StringComparison.OrdinalIgnoreCase))
            return DateOnly.FromDateTime(DateTime.UtcNow).AddDays(slackDays);
        return DateOnly.TryParseExact(limit.Trim(), "yyyy-MM-dd", out var d) ? d : null;
    }

    private static string Describe(string limit) =>
        limit.Trim().Equals("today", StringComparison.OrdinalIgnoreCase) ? "today" : limit.Trim();

    private static bool IsValidRegex(string pattern)
    {
        try { _ = new Regex(pattern, RegexOptions.None, TimeSpan.FromMilliseconds(200)); return true; }
        catch (ArgumentException) { return false; }
    }
}
