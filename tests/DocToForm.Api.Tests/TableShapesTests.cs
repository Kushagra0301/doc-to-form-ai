using DocToForm.Api.Ai;
using DocToForm.Api.Domain;

namespace DocToForm.Api.Tests;

public class TableShapesTests
{
    private static FormSection Section(params FormField[] fields) => new() { Id = "s", Title = "S", Fields = [.. fields] };

    private static TableColumn Col(string label, ColumnType type = ColumnType.Text, bool required = false) =>
        new() { Id = FormNormalizer.Slug(label, "c"), Label = label, Type = type, Required = required };

    [Fact]
    public void Numbered_rows_become_a_repeating_table()
    {
        var field = new FormField
        {
            Id = "lines", Type = FieldType.Table, Label = "Order lines", FixedRows = ["1", "2", "Line 3"],
            Columns = [Col("Item"), Col("Qty", ColumnType.Number), new TableColumn { Id = "n", Label = "Note", Type = ColumnType.Static, Values = ["", "", ""] }]
        };
        var section = TableShapes.Fix(Section(field));
        var f = Assert.Single(section.Fields);
        Assert.Equal(FieldType.RepeatingTable, f.Type);
        Assert.Null(f.FixedRows);
        Assert.Equal(["Item", "Qty"], f.Columns!.Select(c => c.Label));
    }

    [Fact]
    public void Named_rows_stay_a_fixed_table()
    {
        var field = new FormField { Id = "kpi", Type = FieldType.Table, Label = "KPIs", FixedRows = ["Revenue", "Margin"], Columns = [Col("Target", ColumnType.Number)] };
        Assert.Equal(FieldType.Table, Assert.Single(TableShapes.Fix(Section(field)).Fields).Type);
    }

    [Fact]
    public void Sign_off_table_becomes_fields_per_row()
    {
        var field = new FormField
        {
            Id = "approvals", Type = FieldType.Table, Label = "Approvals", Required = true, SourceRef = "b13",
            FixedRows = ["Requester", "Second approver (if over 5,000)"],
            Columns = [Col("Name", required: true), Col("Signature", ColumnType.Static), Col("Date", ColumnType.Text)]
        };
        var fields = TableShapes.Fix(Section(field)).Fields;

        Assert.Equal(
            [("Requester: name", FieldType.Text), ("Requester: signature", FieldType.Signature), ("Requester: date", FieldType.Date),
             ("Second approver (if over 5,000): name", FieldType.Text), ("Second approver (if over 5,000): signature", FieldType.Signature),
             ("Second approver (if over 5,000): date", FieldType.Date)],
            fields.Select(f => (f.Label, f.Type)));
        Assert.All(fields.Take(3), f => Assert.True(f.Required));
        Assert.All(fields.Skip(3), f => Assert.False(f.Required));
        Assert.Equal("today", fields[2].Validation!.MaxDate);
        Assert.All(fields, f => Assert.Equal("b13", f.SourceRef));
    }
}
