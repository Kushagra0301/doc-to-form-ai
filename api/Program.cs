using System.Text.Json.Serialization;
using DocToForm.Api.Ai;
using DocToForm.Api.Controllers;
using DocToForm.Api.Data;
using DocToForm.Api.Extraction;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

// Hosting platforms like Render tell the app which port to use through PORT.
if (Environment.GetEnvironmentVariable("PORT") is { Length: > 0 } port)
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");

// ---------- Services ----------

builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull);
builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();
builder.Services.AddHealthChecks();

// Database: PostgreSQL through EF Core. The connection string comes from
// ConnectionStrings__Default (env var) or appsettings.
var connectionString = builder.Configuration.GetConnectionString("Default")
    ?? throw new InvalidOperationException("ConnectionStrings:Default is not set.");
builder.Services.AddDbContext<AppDbContext>(o => o.UseNpgsql(connectionString));

// Document extraction
builder.Services.AddSingleton<DocxExtractor>();
builder.Services.AddSingleton<PdfExtractor>();
builder.Services.AddSingleton<ExtractionService>();

// AI: a typed HttpClient for OpenAI. IHttpClientFactory reuses connections.
builder.Services.Configure<OpenAiOptions>(builder.Configuration.GetSection("OpenAI"));
builder.Services.AddHttpClient<IFormGenerator, OpenAiFormGenerator>((sp, http) =>
{
    var opt = builder.Configuration.GetSection("OpenAI").Get<OpenAiOptions>() ?? new OpenAiOptions();
    http.BaseAddress = new Uri(opt.BaseUrl);
    http.Timeout = TimeSpan.FromMinutes(4); // long documents can take a while
});

// Uploads up to 20 MB
builder.Services.Configure<FormOptions>(o => o.MultipartBodyLengthLimit = DocumentsController.MaxFileBytes + 1024 * 1024);

// CORS: only the frontend origins listed in config may call the API from a browser.
var origins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? ["http://localhost:3000"];
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p
    .WithOrigins(origins)
    .AllowAnyHeader()
    .AllowAnyMethod()));

var app = builder.Build();

// ---------- Pipeline ----------

app.UseExceptionHandler();   // unhandled errors -> ProblemDetails JSON, no stack traces
app.UseStatusCodePages();

if (app.Environment.IsDevelopment())
    app.MapOpenApi();        // /openapi/v1.json

app.UseCors();
app.MapControllers();
app.MapHealthChecks("/health");
app.MapGet("/", () => Results.Ok(new { name = "DocToForm API", health = "/health" }));

// Create the tables on startup. Retries because the database container can take a few
// seconds to accept connections after `docker compose up`.
await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    for (var attempt = 1; ; attempt++)
    {
        try
        {
            await db.Database.EnsureCreatedAsync();
            break;
        }
        catch (Exception ex) when (attempt < 10)
        {
            app.Logger.LogWarning("Database not ready (attempt {Attempt}): {Message}", attempt, ex.Message);
            await Task.Delay(TimeSpan.FromSeconds(3));
        }
    }
}

app.Run();
