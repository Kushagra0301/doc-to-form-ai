using DocToForm.Api.Ai;
using DocToForm.Api.Domain;
using static DocToForm.Api.Tests.Build;

namespace DocToForm.Api.Tests;

public class DateLimitsTests
{
    private static readonly DateOnly Run = new(2026, 12, 7);

    [Theory]
    [InlineData("2026-12-07", "today")]
    [InlineData("2026-12-06", "today")]
    [InlineData("2026-12-08", "today")]
    [InlineData("2026-12-31", "2026-12-31")]
    [InlineData("today", "today")]
    public void A_limit_on_the_run_date_means_today(string limit, string expected)
    {
        var field = Field("signed_on", FieldType.Date, validation: new FieldValidation { MaxDate = limit });
        DateLimits.Fix(Form(field), Run);
        Assert.Equal(expected, field.Validation!.MaxDate);
    }

    [Fact]
    public void Only_dates_keep_date_limits()
    {
        var field = Field("sign", FieldType.Signature, validation: new FieldValidation { MaxDate = "2026-12-07" });
        DateLimits.Fix(Form(field), Run);
        Assert.Null(field.Validation!.MaxDate);
    }
}
