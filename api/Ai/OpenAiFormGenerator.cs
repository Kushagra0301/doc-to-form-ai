using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using DocToForm.Api.Domain;
using DocToForm.Api.Extraction;
using Microsoft.Extensions.Options;

namespace DocToForm.Api.Ai;

public sealed class OpenAiOptions
{
    public string ApiKey { get; set; } = "";
    public string Model { get; set; } = "gpt-6.1-terra";
    // Only sent for reasoning models. Leave empty for models that don't support it.
    public string? ReasoningEffort { get; set; } = "low";
    public string BaseUrl { get; set; } = "https://api.openai.com/v1/";
    // Documents larger than this many characters are analysed in parts.
    public int MaxCharsPerCall { get; set; } = 60_000;
}

public sealed class AiException(string message) : Exception(message);

public interface IFormGenerator
{
    string Model { get; }
    Task<FormDefinition> GenerateFormAsync(string fileName, IReadOnlyList<DocumentBlock> blocks, CancellationToken ct);
    Task<FormSection> RegenerateSectionAsync(FormSection current, IReadOnlyList<DocumentBlock> blocks, string? instruction, CancellationToken ct);
    Task<List<DocumentBlock>> ReadScanAsync(string fileName, byte[] pdf, CancellationToken ct);
}

public sealed class OpenAiFormGenerator(HttpClient http, IOptions<OpenAiOptions> options, ILogger<OpenAiFormGenerator> log)
    : IFormGenerator
{
    private readonly OpenAiOptions _opt = options.Value;
    public string Model => _opt.Model;

    public async Task<FormDefinition> GenerateFormAsync(string fileName, IReadOnlyList<DocumentBlock> blocks, CancellationToken ct)
    {
        var parts = SplitIntoParts(blocks, _opt.MaxCharsPerCall);
        log.LogInformation("Analysing {File}: {Blocks} blocks in {Parts} part(s) with {Model}", fileName, blocks.Count, parts.Count, _opt.Model);

        // Parts run in parallel; each returns sections for its own blocks.
        var tasks = parts.Select((part, i) => CallAsync<FormDefinition>(
            Prompts.Analyze(fileName, BlockText.ToPrompt(part), i, parts.Count),
            "form_definition", FormJsonSchema.Form(), ct));
        var results = await Task.WhenAll(tasks);

        var form = new FormDefinition
        {
            Title = results[0].Title,
            Description = results[0].Description,
            Sections = results.SelectMany(r => r.Sections).ToList()
        };
        return FormNormalizer.Normalize(PersonalDefaults.Clear(DateLimits.Fix(Calculations.Fill(TableShapes.Fix(Calculations.Fill(TableFiller.Fill(form, blocks)))))));
    }

    public async Task<FormSection> RegenerateSectionAsync(FormSection current, IReadOnlyList<DocumentBlock> blocks, string? instruction, CancellationToken ct)
    {
        // Send only the blocks this section came from (plus a little context around them).
        var refs = new HashSet<string>(current.SourceRefs ?? []);
        foreach (var f in current.Fields) if (f.SourceRef != null) refs.Add(f.SourceRef);

        var relevant = blocks;
        if (refs.Count > 0)
        {
            var idx = blocks.Select((b, i) => (b, i)).Where(x => refs.Contains(x.b.Id)).Select(x => x.i).ToList();
            if (idx.Count > 0)
            {
                var from = Math.Max(0, idx.Min() - 2);
                var to = Math.Min(blocks.Count - 1, idx.Max() + 2);
                relevant = blocks.Skip(from).Take(to - from + 1).ToList();
            }
        }

        var currentJson = JsonSerializer.Serialize(current, Json.Options);
        var section = await CallAsync<FormSection>(
            Prompts.RegenerateSection(currentJson, BlockText.ToPrompt(relevant), instruction),
            "form_section", FormJsonSchema.Section(), ct);

        section.Id = current.Id;
        PersonalDefaults.Clear(DateLimits.Fix(Calculations.Fill(TableShapes.Fix(Calculations.Fill(TableFiller.Fill(section, blocks))))));
        var wrapper = FormNormalizer.Normalize(new FormDefinition { Title = "x", Sections = [section] });
        return wrapper.Sections[0];
    }

    // A scanned PDF has no text to extract, so the model reads the page images and writes them out
    // as the same blocks the extractors make. The rest of the app then works as for any document.
    public async Task<List<DocumentBlock>> ReadScanAsync(string fileName, byte[] pdf, CancellationToken ct)
    {
        log.LogInformation("Reading scanned {File} ({Bytes} bytes) with {Model}", fileName, pdf.Length, _opt.Model);
        var content = new JsonArray(
            new JsonObject
            {
                ["type"] = "file",
                ["file"] = new JsonObject
                {
                    ["filename"] = Path.GetFileName(fileName),
                    ["file_data"] = "data:application/pdf;base64," + Convert.ToBase64String(pdf)
                }
            },
            new JsonObject { ["type"] = "text", ["text"] = Prompts.ReadScan });
        var read = await CallAsync<ScanResult>(content, "document_blocks", FormJsonSchema.Blocks(), ct, Prompts.ScanSystem);
        return ScanBlocks.From(read.Blocks);
    }

    private Task<T> CallAsync<T>(string userPrompt, string schemaName, JsonObject schema, CancellationToken ct) =>
        CallAsync<T>(JsonValue.Create(userPrompt)!, schemaName, schema, ct, Prompts.System);

    private async Task<T> CallAsync<T>(JsonNode userContent, string schemaName, JsonObject schema, CancellationToken ct, string system)
    {
        if (string.IsNullOrWhiteSpace(_opt.ApiKey))
            throw new AiException("OpenAI API key is not configured. Set OpenAI__ApiKey.");

        var body = new JsonObject
        {
            ["model"] = _opt.Model,
            ["messages"] = new JsonArray(
                new JsonObject { ["role"] = "system", ["content"] = system },
                new JsonObject { ["role"] = "user", ["content"] = userContent }),
            ["response_format"] = new JsonObject
            {
                ["type"] = "json_schema",
                ["json_schema"] = new JsonObject
                {
                    ["name"] = schemaName,
                    ["strict"] = true,
                    ["schema"] = schema
                }
            }
        };
        if (!string.IsNullOrWhiteSpace(_opt.ReasoningEffort))
            body["reasoning_effort"] = _opt.ReasoningEffort;

        using var req = new HttpRequestMessage(HttpMethod.Post, "chat/completions")
        {
            Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json")
        };
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _opt.ApiKey);

        var started = DateTime.UtcNow;
        using var res = await http.SendAsync(req, ct);
        var text = await res.Content.ReadAsStringAsync(ct);

        if (!res.IsSuccessStatusCode)
        {
            log.LogWarning("OpenAI returned {Status}: {Body}", (int)res.StatusCode, text);
            var msg = JsonNode.Parse(text)?["error"]?["message"]?.GetValue<string>() ?? res.ReasonPhrase;
            throw new AiException($"OpenAI error ({(int)res.StatusCode}): {msg}");
        }

        var json = JsonNode.Parse(text)!;
        var message = json["choices"]?[0]?["message"];
        var refusal = message?["refusal"]?.GetValue<string>();
        if (!string.IsNullOrEmpty(refusal)) throw new AiException($"The model refused: {refusal}");

        var content = message?["content"]?.GetValue<string>();
        if (string.IsNullOrWhiteSpace(content)) throw new AiException("The model returned an empty response.");

        log.LogInformation("OpenAI {Schema} done in {Ms} ms, tokens: {Usage}",
            schemaName, (int)(DateTime.UtcNow - started).TotalMilliseconds, json["usage"]?["total_tokens"]);

        return JsonSerializer.Deserialize<T>(content, Json.Options)
               ?? throw new AiException("Could not read the model's response.");
    }

    // Split blocks into parts under the size limit, cutting only before a heading when possible
    // so a section is never split in the middle.
    private static List<List<DocumentBlock>> SplitIntoParts(IReadOnlyList<DocumentBlock> blocks, int maxChars)
    {
        var parts = new List<List<DocumentBlock>> { new() };
        var size = 0;
        foreach (var b in blocks)
        {
            var len = b.Text.Length + (b.Rows?.Sum(r => r.Sum(c => c.Length + 3)) ?? 0) + 10;
            var current = parts[^1];
            var tooBig = size + len > maxChars && current.Count > 0;
            var softCut = size > maxChars * 0.8 && b.Kind == BlockKind.Heading;
            if (tooBig || softCut)
            {
                parts.Add([]);
                size = 0;
            }
            parts[^1].Add(b);
            size += len;
        }
        return parts.Where(p => p.Count > 0).ToList();
    }
}
