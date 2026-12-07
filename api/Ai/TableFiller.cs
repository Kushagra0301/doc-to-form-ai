using System.Text.RegularExpressions;
using DocToForm.Api.Domain;
using DocToForm.Api.Extraction;

namespace DocToForm.Api.Ai;

// The model decides a table's structure; the cells come from the document itself.
// Models drop rows and shift marks when they copy a grid, so for a fixed table whose
// sourceRef is a table block, the rows and the read-only cells are copied from that block.
// A checklist the model left without options gets them from its table the same way.
public static partial class TableFiller
{
    public static FormDefinition Fill(FormDefinition form, IReadOnlyList<DocumentBlock> blocks)
    {
        foreach (var section in form.Sections) Fill(section, blocks);
        return form;
    }

    public static FormSection Fill(FormSection section, IReadOnlyList<DocumentBlock> blocks)
    {
        var tables = blocks.Where(b => b.Kind == BlockKind.Table && b.Rows is { Count: >= 2 }).ToDictionary(b => b.Id);
        foreach (var field in section.Fields)
        {
            if (field.SourceRef == null || !tables.TryGetValue(field.SourceRef, out var block)) continue;
            if (field.Type == FieldType.Table && field.Columns is { Count: > 0 } && field.Columns.Any(c => c.Type == ColumnType.Static))
                FillField(field, block.Rows!);
            else if (field.Type is FieldType.Checklist or FieldType.CheckboxGroup && field.Options is not { Count: > 0 })
                FillOptions(field, block.Rows!);
        }
        return section;
    }

    // A checklist the model left empty, from a table of criteria: the options are the cells
    // of the column whose header matches the field's label (e.g. "Inclusion criteria").
    private static void FillOptions(FormField field, List<List<string>> rows)
    {
        var header = rows[0];
        var best = Enumerable.Range(0, header.Count)
            .Select(j => (j, score: Similarity(field.Label, header[j])))
            .OrderByDescending(x => x.score)
            .FirstOrDefault();
        if (header.Count > 1 && best.score < 0.2) return;

        field.Options = rows.Skip(1)
            .Select(r => best.j < r.Count ? ListNumber().Replace(r[best.j] ?? "", "").Trim() : "")
            .Where(t => t.Length > 0)
            .Select(t => new FieldOption { Label = t, Value = "" })
            .ToList();
    }

    private static void FillField(FormField field, List<List<string>> rows)
    {
        var header = rows[0];
        var body = rows.Skip(1).Where(r => r.Count > 0 && !string.IsNullOrWhiteSpace(r[0])).ToList();
        if (body.Count == 0) return;

        // Only take over when the model's rows are the table's first column.
        var labels = body.Select(r => r[0]).ToList();
        var modelRows = field.FixedRows ?? [];
        var matched = modelRows.Count(m => labels.Any(l => Similarity(m, l) >= 0.5));
        if (modelRows.Count > 0 && matched * 2 < modelRows.Count) return;

        // A first column that only repeats the row labels (the rows already show them):
        // no name, a name like the header's first cell, cells that copy the row labels,
        // or the one input column in front of a full set of read-only columns.
        var cols = field.Columns!;
        var first = cols[0];
        var repeatsRows = first.Values is { Count: > 0 } v &&
            v.Zip(modelRows).Count(p => Similarity(p.First, p.Second) >= 0.5) * 2 >= v.Count;
        var labelColumn = cols.Count > 1 &&
            (string.IsNullOrWhiteSpace(first.Label) ||
             Similarity(first.Label, header[0]) >= 0.3 ||
             repeatsRows ||
             (first.Type != ColumnType.Static && cols.Count == header.Count && cols.Skip(1).All(c => c.Type == ColumnType.Static)));
        if (labelColumn) cols = cols.Skip(1).ToList();

        var map = MapColumns(cols, header);
        if (map == null) return;
        field.Columns = cols;

        field.FixedRows = labels.Select(l => l.Trim()).ToList();
        for (var c = 0; c < field.Columns!.Count; c++)
        {
            var col = field.Columns[c];
            if (col.Type != ColumnType.Static || map[c] is not { } j) continue;
            col.Values = body.Select(r => j < r.Count ? (r[j] ?? "").Trim() : "").ToList();
        }
    }

    // Column k of the field -> header index. By position when the field has one column per
    // header cell after the row label; otherwise by label, and only when every read-only column matches.
    private static int?[]? MapColumns(List<TableColumn> columns, List<string> header)
    {
        var map = new int?[columns.Count];
        if (columns.Count == header.Count - 1)
        {
            for (var k = 0; k < columns.Count; k++) map[k] = k + 1;
            return map;
        }

        var used = new HashSet<int>();
        for (var k = 0; k < columns.Count; k++)
        {
            var best = Enumerable.Range(1, header.Count - 1)
                .Where(j => !used.Contains(j))
                .Select(j => (j, score: Similarity(columns[k].Label, header[j])))
                .OrderByDescending(x => x.score)
                .FirstOrDefault();
            if (best.score >= 0.34) { map[k] = best.j; used.Add(best.j); }
            else if (columns[k].Type == ColumnType.Static) return null;
        }
        return map;
    }

    // Share of words two labels have in common (Jaccard), ignoring case and punctuation.
    private static double Similarity(string a, string b)
    {
        var x = Words(a);
        var y = Words(b);
        if (x.Count == 0 || y.Count == 0) return 0;
        return (double)x.Intersect(y).Count() / x.Union(y).Count();
    }

    private static HashSet<string> Words(string s) =>
        WordPattern().Matches(s.ToLowerInvariant()).Select(m => m.Value).ToHashSet();

    [GeneratedRegex(@"^\s*(\d+|[a-z]|[ivx]+)[.)]\s+", RegexOptions.IgnoreCase)]
    private static partial Regex ListNumber();

    [GeneratedRegex("[a-z0-9]+")]
    private static partial Regex WordPattern();
}
