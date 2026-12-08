using System.Text.Json;
using DocToForm.Api.Domain;
using static DocToForm.Api.Tests.Build;

namespace DocToForm.Api.Tests;

public class FormulaTests
{
    private static readonly DateOnly Day = new(2026, 12, 8);

    private static FormField Calc(string id, string formula)
    {
        var f = Field(id, FieldType.Number);
        f.Formula = formula;
        return f;
    }

    [Fact]
    public void Age_is_whole_years_from_date_of_birth()
    {
        var form = Form(Field("dob", FieldType.Date), Calc("age", "years(dob, today())"));
        var data = Formula.Apply(form, Answers(new { dob = "1980-12-09" }), Day);
        Assert.Equal(45, data["age"].GetDouble());
    }

    [Fact]
    public void Variance_in_a_table_row_is_worked_out_and_rounded()
    {
        var t = Field("kpis", FieldType.Table);
        t.FixedRows = ["Revenue", "Margin"];
        t.Columns =
        [
            new TableColumn { Id = "target", Label = "Target", Type = ColumnType.Number },
            new TableColumn { Id = "actual", Label = "Actual", Type = ColumnType.Number },
            new TableColumn { Id = "variance", Label = "Variance", Type = ColumnType.Number, Formula = "round((actual - target) / target * 100, 1)" }
        ];
        var data = Formula.Apply(Form(t), Answers(new { kpis = new object[] { new { target = "100", actual = "24", variance = "999" }, new { target = "", actual = "5" } } }), Day);
        var rows = data["kpis"].EnumerateArray().ToList();
        Assert.Equal(-76, rows[0].GetProperty("variance").GetDouble());
        Assert.Equal(JsonValueKind.Null, rows[1].GetProperty("variance").ValueKind);
    }

    [Fact]
    public void A_total_adds_up_a_column_including_calculated_cells()
    {
        var t = Field("lines", FieldType.RepeatingTable);
        t.Columns =
        [
            new TableColumn { Id = "qty", Label = "Qty", Type = ColumnType.Number },
            new TableColumn { Id = "price", Label = "Price", Type = ColumnType.Number },
            new TableColumn { Id = "amount", Label = "Amount", Type = ColumnType.Number, Formula = "qty * price" }
        ];
        var form = Form(t, Calc("total", "sum(lines.amount)"));
        var data = Formula.Apply(form, Answers(new { lines = new object[] { new { qty = 2, price = "2.5" }, new { qty = "3", price = 10 } }, total = 1 }), Day);
        Assert.Equal(35, data["total"].GetDouble());
    }

    [Fact]
    public void Division_by_zero_or_a_missing_answer_leaves_it_blank()
    {
        var form = Form(Field("a", FieldType.Number), Field("b", FieldType.Number), Calc("ratio", "a / b"));
        Assert.False(Formula.Apply(form, Answers(new { a = 1, b = 0, ratio = 5 }), Day).ContainsKey("ratio"));
        Assert.False(Formula.Apply(form, Answers(new { a = 1 }), Day).ContainsKey("ratio"));
    }

    [Theory]
    [InlineData("a +", "ends too early")]
    [InlineData("(a + 1", "not closed")]
    [InlineData("foo(a)", "not a function")]
    [InlineData("a + nope", "no field or column called 'nope'")]
    [InlineData("sum(a)", "table column")]
    public void Bad_formulas_are_reported(string formula, string expected)
    {
        var form = Form(Field("a", FieldType.Number), Calc("c", formula));
        var issue = Assert.Single(FormValidator.ValidateDefinition(form), i => i.Path.EndsWith(".formula"));
        Assert.Contains(expected, issue.Message);
    }

    [Fact]
    public void A_formula_that_depends_on_itself_is_reported()
    {
        var form = Form(Calc("a", "b + 1"), Calc("b", "a * 2"));
        Assert.Contains(FormValidator.ValidateDefinition(form), i => i.Message.Contains("depends on its own answer"));
    }

    [Fact]
    public void Formulas_only_stay_on_numbers_and_make_the_field_optional()
    {
        var text = Field("name", FieldType.Text);
        text.Formula = "1 + 1";
        var age = Calc("age", " years(dob, today()) ");
        age.Required = true;
        var form = FormNormalizer.Normalize(Form(text, Field("dob", FieldType.Date), age));
        Assert.Null(form.Sections[0].Fields[0].Formula);
        Assert.Equal("years(dob, today())", form.Sections[0].Fields[2].Formula);
        Assert.False(form.Sections[0].Fields[2].Required);
    }
}

public class CalculationsTests
{
    [Fact]
    public void Recognises_variance_line_totals_order_total_and_age()
    {
        var kpi = Field("kpis", FieldType.Table);
        kpi.FixedRows = ["Revenue"];
        kpi.Columns =
        [
            new TableColumn { Id = "target", Label = "Target", Type = ColumnType.Number },
            new TableColumn { Id = "actual", Label = "Actual", Type = ColumnType.Number },
            new TableColumn { Id = "variance_pct", Label = "Variance (%)", Type = ColumnType.Number }
        ];
        var lines = Field("lines", FieldType.RepeatingTable);
        lines.Columns =
        [
            new TableColumn { Id = "quantity", Label = "Quantity", Type = ColumnType.Number },
            new TableColumn { Id = "unit_price", Label = "Unit price", Type = ColumnType.Number },
            new TableColumn { Id = "line_total", Label = "Line total", Type = ColumnType.Static }
        ];
        var discount = Field("discount", FieldType.Number); discount.Label = "Discount (%)";
        var vat = Field("vat_rate", FieldType.Number); vat.Label = "VAT rate (%)";
        var total = Field("order_total", FieldType.Number); total.Label = "Order total";
        var dob = Field("dob", FieldType.Date); dob.Label = "Date of birth";
        var age = Field("age", FieldType.Number); age.Label = "Age";

        var form = DocToForm.Api.Ai.Calculations.Fill(Form(kpi, lines, discount, vat, total, dob, age));

        Assert.Equal("round((actual - target) / target * 100, 1)", kpi.Columns[2].Formula);
        Assert.Equal(ColumnType.Number, lines.Columns[2].Type);
        Assert.Equal("quantity * unit_price", lines.Columns[2].Formula);
        Assert.Equal("round(sum(lines.line_total) * (1 - discount / 100) * (1 + vat_rate / 100), 2)", total.Formula);
        Assert.Equal("years(dob, today())", age.Formula);
        Assert.Null(discount.Formula);
        Assert.Empty(FormValidator.ValidateDefinition(form).Where(i => i.Path.EndsWith("formula")));
    }
}
