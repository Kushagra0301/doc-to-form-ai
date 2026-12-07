using DocToForm.Api.Ai;
using DocToForm.Api.Domain;
using DocToForm.Api.Extraction;
using static DocToForm.Api.Tests.Build;

namespace DocToForm.Api.Tests;

// After the model answers, tables and empty checklists are filled from the document's real cells.
public class TableFillerTests
{
    // The visit matrix from the sample protocol, cut down to four procedures and three visits.
    private static readonly DocumentBlock Matrix = new()
    {
        Id = "b26",
        Kind = BlockKind.Table,
        Rows =
        [
            ["Study Procedure / Assessment", "Screen(D -14 to -1)", "Baseline(Day 0)", "EoT(Wk 24)"],
            ["Written Informed Consent", "X", "", ""],
            ["12-Lead Electrocardiogram (ECG)", "X", "X", "X"],
            ["IWRS Stratification & Randomization", "", "X", ""],
            ["IMP Dispensing & Pill Count Compliance", "", "X", "X (Count)"]
        ]
    };

    private static FormField MatrixField(params TableColumn[] columns)
    {
        var f = Field("visit_matrix", FieldType.Table);
        f.SourceRef = "b26";
        f.Columns = [.. columns];
        return f;
    }

    private static TableColumn Static(string label, params string[] values) =>
        new() { Id = FormNormalizer.Slug(label, "c"), Label = label, Type = ColumnType.Static, Values = values.Length > 0 ? [.. values] : null };

    [Fact]
    public void Copies_every_row_and_mark_when_the_model_drops_and_moves_them()
    {
        // What the model did on its own: a row missing and marks in the wrong visits.
        var field = MatrixField(
            Static("Screening", "X", "", "X"),
            Static("Baseline", "", "X", ""),
            Static("End of Treatment (Week 24)", "X", "", ""));
        field.FixedRows = ["Written Informed Consent", "12-Lead Electrocardiogram (ECG)", "IWRS Stratification & Randomization"];

        TableFiller.Fill(Form(field), [Matrix]);

        Assert.Equal(4, field.FixedRows!.Count);
        Assert.Equal(["X", "X", "", ""], field.Columns![0].Values);
        Assert.Equal(["", "X", "X", "X"], field.Columns[1].Values);
        Assert.Equal(["", "X", "", "X (Count)"], field.Columns[2].Values);
    }

    [Fact]
    public void Drops_a_first_column_that_only_repeats_the_row_labels()
    {
        var field = MatrixField(
            new TableColumn { Id = "procedure", Label = "Procedure", Type = ColumnType.Text },
            Static("Screen"), Static("Baseline"), Static("EoT"));
        field.FixedRows = ["Written Informed Consent"];

        TableFiller.Fill(Form(field), [Matrix]);

        Assert.Equal(3, field.Columns!.Count);
        Assert.Equal(["X", "X", "", ""], field.Columns[0].Values);
    }

    [Fact]
    public void Drops_an_unnamed_read_only_label_column()
    {
        var field = MatrixField(Static(""), Static("Screen"), Static("Baseline"), Static("EoT"));
        field.FixedRows = ["Written Informed Consent"];

        TableFiller.Fill(Form(field), [Matrix]);

        Assert.Equal(["Screen", "Baseline", "EoT"], field.Columns!.Select(c => c.Label));
    }

    [Fact]
    public void Keeps_the_model_version_when_its_rows_are_not_the_first_column()
    {
        var field = MatrixField(Static("Screen", "a"), Static("Baseline", "b"), Static("EoT", "c"));
        field.FixedRows = ["Something else entirely"];

        TableFiller.Fill(Form(field), [Matrix]);

        Assert.Equal(["Something else entirely"], field.FixedRows);
        Assert.Equal(["a"], field.Columns![0].Values);
    }

    [Fact]
    public void Leaves_tables_with_only_input_columns_alone()
    {
        var field = MatrixField(new TableColumn { Id = "done", Label = "Done", Type = ColumnType.Checkbox });
        field.FixedRows = ["Written Informed Consent"];

        TableFiller.Fill(Form(field), [Matrix]);

        Assert.Equal(["Written Informed Consent"], field.FixedRows);
    }

    [Fact]
    public void Fills_an_empty_checklist_from_the_matching_column()
    {
        var criteria = new DocumentBlock
        {
            Id = "b18",
            Kind = BlockKind.Table,
            Rows =
            [
                ["Inclusion Criteria (All Must Be Met)", "Exclusion Criteria (Any Single Criterion Excludes)"],
                ["1. Adults aged 40 to 85 years.", "1. Prior LVEF < 40%."],
                ["2. NYHA class II or III.", "2. Type 1 diabetes."],
                ["3. Signed consent.", ""]
            ]
        };
        var inclusion = Field("inclusion", FieldType.Checklist);
        inclusion.Label = "Inclusion criteria (all must be met)";
        inclusion.SourceRef = "b18";
        var exclusion = Field("exclusion", FieldType.Checklist);
        exclusion.Label = "Exclusion criteria";
        exclusion.SourceRef = "b18";

        TableFiller.Fill(Form(inclusion, exclusion), [criteria]);

        Assert.Equal(["Adults aged 40 to 85 years.", "NYHA class II or III.", "Signed consent."], inclusion.Options!.Select(o => o.Label));
        Assert.Equal(["Prior LVEF < 40%.", "Type 1 diabetes."], exclusion.Options!.Select(o => o.Label));
    }

    [Fact]
    public void Does_not_touch_a_checklist_the_model_filled()
    {
        var checklist = Choice("inclusion", FieldType.Checklist, "From the model");
        checklist.SourceRef = "b26";

        TableFiller.Fill(Form(checklist), [Matrix]);

        Assert.Equal(["From the model"], checklist.Options!.Select(o => o.Label));
    }
}
