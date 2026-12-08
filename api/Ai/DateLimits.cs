using DocToForm.Api.Domain;

namespace DocToForm.Api.Ai;

// The model sometimes writes the day it ran ("2026-12-07") where it means "today", which
// would turn the form into one that refuses every later date. A limit within a day of the
// run date is taken to mean "today". Runs after the AI step only; dates a person types in
// the editor are kept as they are.
public static class DateLimits
{
    public static FormDefinition Fix(FormDefinition form, DateOnly? runDate = null) =>
        Fix(form.Sections, runDate, form);

    public static FormSection Fix(FormSection section, DateOnly? runDate = null) =>
        Fix([section], runDate, section);

    private static T Fix<T>(IEnumerable<FormSection> sections, DateOnly? runDate, T result)
    {
        var today = runDate ?? DateOnly.FromDateTime(DateTime.UtcNow);
        foreach (var field in sections.SelectMany(s => s.Fields))
        {
            if (field.Validation is not { } v) continue;
            // Only dates have date limits.
            if (field.Type != FieldType.Date)
            {
                v.MinDate = null;
                v.MaxDate = null;
                continue;
            }
            v.MinDate = Normalise(v.MinDate, today);
            v.MaxDate = Normalise(v.MaxDate, today);
        }
        return result;
    }

    private static string? Normalise(string? limit, DateOnly today) =>
        DateOnly.TryParseExact(limit?.Trim(), "yyyy-MM-dd", out var d) && Math.Abs(d.DayNumber - today.DayNumber) <= 1 ? "today" : limit;
}
