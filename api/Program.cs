using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using DocToForm.Api.Ai;
using DocToForm.Api.Auth;
using DocToForm.Api.Controllers;
using DocToForm.Api.Data;
using DocToForm.Api.Extraction;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.RateLimiting;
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
var connectionString = ConnectionString.ToNpgsql(builder.Configuration.GetConnectionString("Default")
    ?? throw new InvalidOperationException("ConnectionStrings:Default is not set."));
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

// ---------- Sign-in (see Auth/AuthOptions.cs) ----------
// Every endpoint needs a signed-in user unless it says [AllowAnonymous]: forgetting the attribute
// locks an endpoint, it never opens one.
builder.Services.Configure<AuthOptions>(builder.Configuration.GetSection(AuthOptions.Section));
var auth = builder.Configuration.GetSection(AuthOptions.Section).Get<AuthOptions>() ?? new AuthOptions();
// Check the key now, so a missing or short Auth__SigningKey stops the API at startup with a clear
// message, instead of failing every request (and every health check) after a deploy.
if (!Microsoft.EntityFrameworkCore.EF.IsDesignTime) _ = auth.Key(); // "dotnet ef" runs this file too, without the key
builder.Services.AddAuthentication("Bearer").AddJwtBearer("Bearer", o =>
{
    o.MapInboundClaims = false; // keep "sub", "email" and "name" as they are
    o.TokenValidationParameters = auth.ValidationParameters();
});
builder.Services.AddAuthorization(o => o.FallbackPolicy = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());
builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<CurrentUser>();
builder.Services.AddScoped<Access>();
builder.Services.AddSingleton<FileLinks>();

// Filling in a public form needs no sign-in, so submissions are limited per address.
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.AddPolicy("submissions", http => RateLimitPartition.GetFixedWindowLimiter(
        http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1) }));
    // Each AI call costs money, so one account can make only so many in a while.
    o.AddPolicy("ai", http => RateLimitPartition.GetFixedWindowLimiter(
        http.User.FindFirst("sub")?.Value ?? http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 15, Window = TimeSpan.FromMinutes(10) }));
    o.AddPolicy("uploads", http => RateLimitPartition.GetFixedWindowLimiter(
        http.User.FindFirst("sub")?.Value ?? http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(10) }));
});

// Render sits behind a proxy: take the caller's address from X-Forwarded-For.
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.KnownIPNetworks.Clear();
    o.KnownProxies.Clear();
});

// CORS: only the frontend origins listed in config may call the API from a browser.
var origins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? ["http://localhost:3000"];
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p
    .WithOrigins(origins)
    .AllowAnyHeader()
    .AllowAnyMethod()));

var app = builder.Build();

// ---------- Pipeline ----------

app.UseForwardedHeaders();
// The API only answers with JSON and stored files: browsers may not guess types or send referrers,
// and nothing it sends may run scripts or be framed. The one exception is the original file, which
// the web app shows in a frame (Chrome won't show a PDF in a sandbox, so that one isn't sandboxed;
// it is only ever a PDF or a Word file, checked on upload).
var frameOrigins = string.Join(' ', origins);
app.Use((ctx, next) =>
{
    var h = ctx.Response.Headers;
    h.XContentTypeOptions = "nosniff";
    h["Referrer-Policy"] = "no-referrer";
    if (ctx.Request.Path.StartsWithSegments("/api/documents") && ctx.Request.Path.Value!.EndsWith("/file"))
        h.ContentSecurityPolicy = $"frame-ancestors {frameOrigins}";
    else
    {
        h.XFrameOptions = "DENY";
        h.ContentSecurityPolicy = "default-src 'none'; frame-ancestors 'none'; sandbox";
    }
    return next();
});
app.UseExceptionHandler();   // unhandled errors -> ProblemDetails JSON, no stack traces
app.UseStatusCodePages();

if (app.Environment.IsDevelopment())
    app.MapOpenApi().AllowAnonymous();   // /openapi/v1.json

app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.UseMiddleware<ExistingData>();
app.UseRateLimiter();
app.MapControllers();
app.MapHealthChecks("/health").AllowAnonymous();
app.MapGet("/", () => Results.Ok(new { name = "DocToForm API", health = "/health" })).AllowAnonymous();

// Apply EF Core migrations on startup (see Data/DatabaseSetup.cs).
await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await DatabaseSetup.MigrateAsync(db, app.Logger);
}

app.Run();
