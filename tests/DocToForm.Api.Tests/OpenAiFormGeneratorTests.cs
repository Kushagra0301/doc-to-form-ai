using System.Net;
using System.Text.Json.Nodes;
using DocToForm.Api.Ai;
using DocToForm.Api.Domain;
using DocToForm.Api.Extraction;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace DocToForm.Api.Tests;

// The OpenAI client, with the network replaced by a fake that records requests and returns canned answers.
public class OpenAiFormGeneratorTests
{
    private sealed class FakeOpenAi(Func<JsonObject, (HttpStatusCode, string)> answer) : HttpMessageHandler
    {
        public List<JsonObject> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var body = JsonNode.Parse(await request.Content!.ReadAsStringAsync(ct))!.AsObject();
            lock (Requests) Requests.Add(body);
            var (status, text) = answer(body);
            return new HttpResponseMessage(status) { Content = new StringContent(text) };
        }
    }

    private static string Reply(object content) => new JsonObject
    {
        ["choices"] = new JsonArray(new JsonObject
        {
            ["message"] = new JsonObject { ["content"] = System.Text.Json.JsonSerializer.Serialize(content), ["refusal"] = null }
        }),
        ["usage"] = new JsonObject { ["total_tokens"] = 100 }
    }.ToJsonString();

    private static readonly object OneSectionForm = new
    {
        title = "Patient form",
        description = (string?)null,
        sections = new[]
        {
            new
            {
                id = "Personal Details",
                title = "Personal details",
                description = (string?)null,
                sourceRefs = new[] { "b1" },
                fields = new object[]
                {
                    new { id = "full name", type = "text", label = "Full name", required = true, sourceRef = "b2" },
                    new { id = "gender", type = "dropdown", label = "Gender", required = false,
                          options = new[] { new { value = "", label = "Female" }, new { value = "", label = "Male" } } }
                }
            }
        }
    };

    private static (OpenAiFormGenerator Generator, FakeOpenAi Fake) Create(Func<JsonObject, (HttpStatusCode, string)> answer, Action<OpenAiOptions>? configure = null)
    {
        var fake = new FakeOpenAi(answer);
        var options = new OpenAiOptions { ApiKey = "test-key", MaxCharsPerCall = 60_000 };
        configure?.Invoke(options);
        var http = new HttpClient(fake) { BaseAddress = new Uri("https://api.openai.test/v1/") };
        return (new OpenAiFormGenerator(http, Options.Create(options), NullLogger<OpenAiFormGenerator>.Instance), fake);
    }

    private static List<DocumentBlock> Blocks(params string[] texts) =>
        texts.Select((t, i) => new DocumentBlock { Id = $"b{i + 1}", Kind = BlockKind.Paragraph, Text = t }).ToList();

    [Fact]
    public async Task Sends_a_strict_json_schema_and_normalises_the_answer()
    {
        var (generator, fake) = Create(_ => (HttpStatusCode.OK, Reply(OneSectionForm)));

        var form = await generator.GenerateFormAsync("patient.pdf", Blocks("Personal details", "Name: ____"), CancellationToken.None);

        var format = fake.Requests.Single()["response_format"]!["json_schema"]!;
        Assert.True(format["strict"]!.GetValue<bool>());
        Assert.Equal("form_definition", format["name"]!.GetValue<string>());
        Assert.Equal("personal_details", form.Sections[0].Id);
        Assert.Equal("full_name", form.Sections[0].Fields[0].Id);
        Assert.Equal(["female", "male"], form.Sections[0].Fields[1].Options!.Select(o => o.Value));
    }

    [Fact]
    public async Task Long_documents_are_sent_in_parts_and_merged()
    {
        var (generator, fake) = Create(_ => (HttpStatusCode.OK, Reply(OneSectionForm)), o => o.MaxCharsPerCall = 200);
        var blocks = Enumerable.Range(0, 6).Select(i => new DocumentBlock
        {
            Id = $"b{i + 1}",
            Kind = i % 2 == 0 ? BlockKind.Heading : BlockKind.Paragraph,
            Text = new string('x', 90)
        }).ToList();

        var form = await generator.GenerateFormAsync("long.docx", blocks, CancellationToken.None);

        Assert.True(fake.Requests.Count > 1);
        Assert.Equal(fake.Requests.Count, form.Sections.Count);
        Assert.Equal(form.Sections.Count, form.Sections.Select(s => s.Id).Distinct().Count());
    }

    [Fact]
    public async Task An_openai_error_becomes_a_readable_exception()
    {
        var error = """{"error":{"message":"Invalid schema for response_format"}}""";
        var (generator, _) = Create(_ => (HttpStatusCode.BadRequest, error));

        var ex = await Assert.ThrowsAsync<AiException>(() => generator.GenerateFormAsync("a.pdf", Blocks("x"), CancellationToken.None));
        Assert.Equal("OpenAI error (400): Invalid schema for response_format", ex.Message);
    }

    [Fact]
    public async Task A_refusal_is_reported()
    {
        var refusal = """{"choices":[{"message":{"content":null,"refusal":"I can't help with that."}}]}""";
        var (generator, _) = Create(_ => (HttpStatusCode.OK, refusal));

        var ex = await Assert.ThrowsAsync<AiException>(() => generator.GenerateFormAsync("a.pdf", Blocks("x"), CancellationToken.None));
        Assert.Contains("refused", ex.Message);
    }

    [Fact]
    public async Task No_request_is_made_without_an_api_key()
    {
        var (generator, fake) = Create(_ => (HttpStatusCode.OK, Reply(OneSectionForm)), o => o.ApiKey = "");

        await Assert.ThrowsAsync<AiException>(() => generator.GenerateFormAsync("a.pdf", Blocks("x"), CancellationToken.None));
        Assert.Empty(fake.Requests);
    }

    [Fact]
    public async Task Regenerating_a_section_keeps_its_id_and_sends_only_nearby_blocks()
    {
        var section = new
        {
            id = "new_id_from_model",
            title = "Contact",
            description = (string?)null,
            sourceRefs = new[] { "b10" },
            fields = new object[] { new { id = "email", type = "email", label = "Email", required = true } }
        };
        var (generator, fake) = Create(_ => (HttpStatusCode.OK, Reply(section)));
        var blocks = Enumerable.Range(1, 20).Select(i => new DocumentBlock { Id = $"b{i}", Kind = BlockKind.Paragraph, Text = $"block number {i}" }).ToList();
        var current = new FormSection { Id = "contact", Title = "Contact", SourceRefs = ["b10"] };

        var result = await generator.RegenerateSectionAsync(current, blocks, "Make email required", CancellationToken.None);

        Assert.Equal("contact", result.Id);
        Assert.True(result.Fields.Single().Required);
        var prompt = fake.Requests.Single()["messages"]![1]!["content"]!.GetValue<string>();
        Assert.Contains("Make email required", prompt);
        // The section's block, b10, with two blocks either side.
        Assert.Contains("[b8] block number 8", prompt);
        Assert.Contains("[b12] block number 12", prompt);
        Assert.DoesNotContain("[b7] ", prompt);
        Assert.DoesNotContain("[b13] ", prompt);
    }
}
