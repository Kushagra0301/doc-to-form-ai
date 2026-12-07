using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace DocToForm.Api.Data;

// Brings the database up to date on startup with EF Core migrations.
public static class DatabaseSetup
{
    public static async Task MigrateAsync(AppDbContext db, ILogger log, CancellationToken ct = default)
    {
        // Retries because the database container can take a few seconds to accept
        // connections after `docker compose up`, and Neon wakes up from sleep.
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await BaselineAsync(db, log, ct);
                await db.Database.MigrateAsync(ct);
                return;
            }
            catch (Exception ex) when (attempt < 10 && ex is not InvalidOperationException)
            {
                log.LogWarning("Database not ready (attempt {Attempt}): {Message}", attempt, ex.Message);
                await Task.Delay(TimeSpan.FromSeconds(3), ct);
            }
        }
    }

    // Databases created before migrations were added (with EnsureCreated) already have the
    // tables of the first migration but no migration history, so Migrate would try to create
    // them again and fail. For those, record the first migration as applied and keep the data.
    // (Npgsql's IHistoryRepository.Exists always returns true, so we ask for the applied
    // migrations instead: none applied plus existing tables means a pre-migrations database.)
    private static async Task BaselineAsync(AppDbContext db, ILogger log, CancellationToken ct)
    {
        var history = db.GetService<IHistoryRepository>();
        if ((await history.GetAppliedMigrationsAsync(ct)).Count > 0) return;

        var conn = db.Database.GetDbConnection();
        await db.Database.OpenConnectionAsync(ct);
        try
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT to_regclass('public.documents') IS NOT NULL";
            if (await cmd.ExecuteScalarAsync(ct) is not true) return; // a new, empty database
        }
        finally
        {
            await db.Database.CloseConnectionAsync();
        }

        var first = db.Database.GetMigrations().First();
        log.LogInformation("Existing tables without migration history: marking {Migration} as applied", first);
        await db.Database.ExecuteSqlRawAsync(history.GetCreateIfNotExistsScript(), ct);
        await db.Database.ExecuteSqlRawAsync(history.GetInsertScript(new HistoryRow(first, ProductInfo.GetVersion())), ct);
    }
}
