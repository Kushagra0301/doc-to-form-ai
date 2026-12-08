using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace DocToForm.Api.Domain;

// Calculated fields. A number field or a number column in a table can have a formula instead of
// being typed in, for example:
//   age        years(date_of_birth, today())
//   variance   round((actual - target) / target * 100, 1)
//   total      sum(order_lines.amount)
// Names are field ids; inside a table they are the ids of the other columns in the same row
// (a column id wins over a field id). The browser computes the value as people type
// (web/src/lib/formula.ts is the same language); the server computes it again on submit and
// keeps its own result, so a calculated answer can't be typed over.
//
// Values are numbers or dates. Arithmetic is on numbers, except date - date (days). Anything
// missing, or a division by zero, makes the result blank. Results are rounded to 2 decimals.
public static class Formula
{
    public static readonly string[] Functions = ["today", "years", "months", "days", "round", "min", "max", "abs", "sum"];

    public abstract record Node;
    public sealed record Num(double Value) : Node;
    public sealed record Ref(string Name, string? Column) : Node;
    public sealed record Unary(char Op, Node Arg) : Node;
    public sealed record Binary(char Op, Node Left, Node Right) : Node;
    public sealed record Call(string Name, List<Node> Args) : Node;

    public sealed class FormulaException(string message) : Exception(message);

    // ---- parsing ----

    public static Node Parse(string text)
    {
        var p = new Parser(text);
        var node = p.Expr();
        p.SkipSpace();
        if (!p.End) throw new FormulaException($"Unexpected '{p.Rest}'.");
        return node;
    }

    public static string? Check(string text, ISet<string> names, ISet<string>? tableColumns = null)
    {
        try
        {
            var node = Parse(text);
            foreach (var r in Refs(node))
            {
                if (r.Column != null)
                {
                    if (tableColumns == null || !tableColumns.Contains($"{r.Name}.{r.Column}"))
                        return $"There's no table column '{r.Name}.{r.Column}'.";
                }
                else if (!names.Contains(r.Name)) return $"There's no field or column called '{r.Name}'.";
            }
            return null;
        }
        catch (FormulaException e) { return e.Message; }
    }

    public static IEnumerable<Ref> Refs(Node n) => n switch
    {
        Ref r => [r],
        Unary u => Refs(u.Arg),
        Binary b => Refs(b.Left).Concat(Refs(b.Right)),
        Call c => c.Args.SelectMany(Refs),
        _ => []
    };

    private sealed class Parser(string s)
    {
        private int i;
        public bool End => i >= s.Length;
        public string Rest => s[i..];

        public void SkipSpace() { while (i < s.Length && char.IsWhiteSpace(s[i])) i++; }

        private bool Eat(char c)
        {
            SkipSpace();
            if (i < s.Length && s[i] == c) { i++; return true; }
            return false;
        }

        public Node Expr()
        {
            var left = Term();
            while (true)
            {
                if (Eat('+')) left = new Binary('+', left, Term());
                else if (Eat('-')) left = new Binary('-', left, Term());
                else return left;
            }
        }

        private Node Term()
        {
            var left = Factor();
            while (true)
            {
                if (Eat('*')) left = new Binary('*', left, Factor());
                else if (Eat('/')) left = new Binary('/', left, Factor());
                else return left;
            }
        }

        private Node Factor()
        {
            if (Eat('-')) return new Unary('-', Factor());
            if (Eat('+')) return Factor();
            if (Eat('('))
            {
                var inner = Expr();
                if (!Eat(')')) throw new FormulaException("A bracket is not closed.");
                return inner;
            }
            SkipSpace();
            if (End) throw new FormulaException("The formula ends too early.");
            var c = s[i];
            if (char.IsDigit(c) || c == '.')
            {
                var start = i;
                while (i < s.Length && (char.IsDigit(s[i]) || s[i] == '.')) i++;
                if (!double.TryParse(s[start..i], NumberStyles.Float, CultureInfo.InvariantCulture, out var n))
                    throw new FormulaException($"'{s[start..i]}' is not a number.");
                return new Num(n);
            }
            if (char.IsLetter(c) || c == '_')
            {
                var name = Name();
                if (Eat('('))
                {
                    var fn = name.ToLowerInvariant();
                    if (!Functions.Contains(fn)) throw new FormulaException($"'{name}' is not a function. Use {string.Join(", ", Functions)}.");
                    var args = new List<Node>();
                    if (!Eat(')'))
                    {
                        do args.Add(Expr()); while (Eat(','));
                        if (!Eat(')')) throw new FormulaException($"{fn}( is not closed.");
                    }
                    CheckArity(fn, args);
                    return new Call(fn, args);
                }
                if (Eat('.')) { SkipSpace(); return new Ref(name, Name()); }
                return new Ref(name, null);
            }
            throw new FormulaException($"Unexpected '{c}'.");
        }

        private string Name()
        {
            var start = i;
            while (i < s.Length && (char.IsLetterOrDigit(s[i]) || s[i] == '_')) i++;
            if (start == i) throw new FormulaException("A name is missing.");
            return s[start..i];
        }

        private static void CheckArity(string fn, List<Node> args)
        {
            var (min, max) = fn switch
            {
                "today" => (0, 0),
                "years" or "months" or "days" => (2, 2),
                "round" => (1, 2),
                "abs" => (1, 1),
                "sum" => (1, 1),
                _ => (1, 20)
            };
            if (args.Count < min || args.Count > max)
                throw new FormulaException(min == max ? $"{fn}() takes {min} value{(min == 1 ? "" : "s")}." : $"{fn}() takes {min} to {max} values.");
            if (fn == "sum" && args[0] is not Ref { Column: not null })
                throw new FormulaException("sum() takes a table column, like sum(order_lines.amount).");
        }
    }

    // ---- evaluating ----

    // A value is a double, a DateOnly or null (blank).
    public static object? Evaluate(Node n, Func<string, object?> lookup, Func<string, string, IEnumerable<object?>> column, DateOnly today) => n switch
    {
        Num x => x.Value,
        Ref r => lookup(r.Name),
        Unary u => Evaluate(u.Arg, lookup, column, today) is double d ? -d : null,
        Binary b => Apply(b.Op, Evaluate(b.Left, lookup, column, today), Evaluate(b.Right, lookup, column, today)),
        Call c => CallFn(c, lookup, column, today),
        _ => null
    };

    private static object? Apply(char op, object? a, object? b) => (op, a, b) switch
    {
        ('-', DateOnly x, DateOnly y) => (double)(x.DayNumber - y.DayNumber),
        ('+', double x, double y) => x + y,
        ('-', double x, double y) => x - y,
        ('*', double x, double y) => x * y,
        ('/', double x, double y) => y == 0 ? null : x / y,
        _ => null
    };

    private static object? CallFn(Call c, Func<string, object?> lookup, Func<string, string, IEnumerable<object?>> column, DateOnly today)
    {
        if (c.Name == "today") return today;
        if (c.Name == "sum")
        {
            var r = (Ref)c.Args[0];
            return column(r.Name, r.Column!).OfType<double>().Sum();
        }
        var args = c.Args.Select(a => Evaluate(a, lookup, column, today)).ToList();
        switch (c.Name)
        {
            case "years" or "months" or "days":
                if (args[0] is not DateOnly from || args[1] is not DateOnly to) return null;
                if (c.Name == "days") return (double)(to.DayNumber - from.DayNumber);
                var months = (to.Year - from.Year) * 12 + to.Month - from.Month - (to.Day < from.Day ? 1 : 0);
                return c.Name == "months" ? months : Math.Floor(months / 12.0);
            case "round":
                if (args[0] is not double x) return null;
                var places = args.Count > 1 && args[1] is double p ? (int)Math.Clamp(p, 0, 6) : 0;
                return Math.Round(x, places, MidpointRounding.AwayFromZero);
            case "abs":
                return args[0] is double a ? Math.Abs(a) : null;
            case "min" or "max":
                var nums = args.OfType<double>().ToList();
                if (nums.Count != args.Count) return null;
                return c.Name == "min" ? nums.Min() : nums.Max();
        }
        return null;
    }

    // A form answer as a formula value: numbers stay numbers, "YYYY-MM-DD" becomes a date,
    // a numeric string becomes a number, anything else is blank.
    public static object? FromJson(JsonElement e)
    {
        if (e.ValueKind == JsonValueKind.Number) return e.GetDouble();
        if (e.ValueKind != JsonValueKind.String) return null;
        var s = e.GetString()!.Trim();
        if (DateOnly.TryParseExact(s, "yyyy-MM-dd", out var d)) return d;
        return double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out var n) ? n : null;
    }

    private static double? AsNumber(object? v) => v is double d && double.IsFinite(d) ? Math.Round(d, 2, MidpointRounding.AwayFromZero) : null;

    // ---- a whole submission ----

    // Works out every calculated field and table cell and writes the results into the answers,
    // replacing whatever was sent for them. Formulas that can't be read are left out (the editor
    // reports them before the form can be published).
    public static Dictionary<string, JsonElement> Apply(FormDefinition form, Dictionary<string, JsonElement> data, DateOnly? today = null)
    {
        var day = today ?? DateOnly.FromDateTime(DateTime.UtcNow);
        var fields = form.Sections.SelectMany(s => s.Fields).ToList();
        var byId = fields.ToDictionary(f => f.Id);
        var result = new Dictionary<string, JsonElement>(data);
        var computed = new Dictionary<string, object?>();
        var visiting = new HashSet<string>();

        // Table cells first, so totals over a column see the computed cells.
        foreach (var table in fields.Where(f => f.Type is FieldType.Table or FieldType.RepeatingTable && f.Columns!.Any(c => !string.IsNullOrWhiteSpace(c.Formula))))
        {
            if (!result.TryGetValue(table.Id, out var rowsEl) || rowsEl.ValueKind != JsonValueKind.Array) continue;
            var rows = new JsonArray();
            foreach (var rowEl in rowsEl.EnumerateArray())
            {
                if (rowEl.ValueKind != JsonValueKind.Object) { rows.Add(JsonNode.Parse(rowEl.GetRawText())); continue; }
                var row = JsonNode.Parse(rowEl.GetRawText())!.AsObject();
                var cells = new Dictionary<string, object?>();
                var busy = new HashSet<string>();
                object? Cell(string id)
                {
                    if (cells.TryGetValue(id, out var known)) return known;
                    var col = table.Columns!.FirstOrDefault(c => c.Id == id);
                    if (col == null) return FieldValue(id);
                    object? v;
                    if (string.IsNullOrWhiteSpace(col.Formula)) v = row.TryGetPropertyValue(id, out var n) && n != null ? FromJson(JsonSerializer.Deserialize<JsonElement>(n.ToJsonString())) : null;
                    else if (!busy.Add(id)) v = null;
                    else v = AsNumber(TryEval(col.Formula, Cell, Column, day));
                    cells[id] = v;
                    return v;
                }
                foreach (var col in table.Columns!.Where(c => !string.IsNullOrWhiteSpace(c.Formula)))
                    row[col.Id] = Cell(col.Id) is double d ? JsonValue.Create(d) : null;
                rows.Add(row);
            }
            result[table.Id] = JsonSerializer.Deserialize<JsonElement>(rows.ToJsonString());
        }

        object? FieldValue(string id)
        {
            if (computed.TryGetValue(id, out var known)) return known;
            if (!byId.TryGetValue(id, out var f)) return null;
            object? v;
            if (string.IsNullOrWhiteSpace(f.Formula)) v = result.TryGetValue(id, out var e) ? FromJson(e) : null;
            else if (!visiting.Add(id)) v = null;
            else v = AsNumber(TryEval(f.Formula, FieldValue, Column, day));
            computed[id] = v;
            return v;
        }
        IEnumerable<object?> Column(string tableId, string colId) =>
            result.TryGetValue(tableId, out var t) && t.ValueKind == JsonValueKind.Array
                ? t.EnumerateArray().Select(r => r.ValueKind == JsonValueKind.Object && r.TryGetProperty(colId, out var c) ? FromJson(c) : null)
                : [];

        foreach (var f in fields.Where(f => !string.IsNullOrWhiteSpace(f.Formula)))
        {
            if (FieldValue(f.Id) is double d) result[f.Id] = JsonSerializer.SerializeToElement(d);
            else result.Remove(f.Id);
        }
        return result;
    }

    private static object? TryEval(string formula, Func<string, object?> lookup, Func<string, string, IEnumerable<object?>> column, DateOnly today)
    {
        try { return Evaluate(Parse(formula), lookup, column, today); }
        catch (FormulaException) { return null; }
    }
}
