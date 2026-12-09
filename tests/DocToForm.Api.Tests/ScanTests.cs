using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using DocToForm.Api.Ai;
using DocToForm.Api.Extraction;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace DocToForm.Api.Tests;

public class ScanTests
{
    private sealed class FakeOpenAi(string reply) : HttpMessageHandler
    {
        public JsonObject? Request { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Request = JsonNode.Parse(await request.Content!.ReadAsStringAsync(ct))!.AsObject();
            var body = new JsonObject
            {
                ["choices"] = new JsonArray(new JsonObject { ["message"] = new JsonObject { ["content"] = reply, ["refusal"] = null } }),
                ["usage"] = new JsonObject { ["total_tokens"] = 10 }
            };
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body.ToJsonString()) };
        }
    }

    [Fact]
    public async Task Sends_the_pdf_and_numbers_the_blocks_it_gets_back()
    {
        var reply = JsonSerializer.Serialize(new
        {
            blocks = new object[]
            {
                new { kind = "heading", level = 9, text = " Patient form ", page = 1, rows = (string[][]?)null },
                new { kind = "paragraph", level = 0, text = "   ", page = 1, rows = (string[][]?)null },
                new { kind = "paragraph", level = 3, text = "Name: ____", page = 1, rows = (string[][]?)null },
                new { kind = "table", level = 0, text = "ignored", page = 2, rows = new[] { new[] { "Visit", "Date" }, new[] { "", "" } } }
            }
        });
        var fake = new FakeOpenAi(reply);
        var http = new HttpClient(fake) { BaseAddress = new Uri("https://api.openai.test/v1/") };
        var generator = new OpenAiFormGenerator(http, Options.Create(new OpenAiOptions { ApiKey = "k" }), NullLogger<OpenAiFormGenerator>.Instance);

        var blocks = await generator.ReadScanAsync("scan.pdf", [0x25, 0x50, 0x44, 0x46], CancellationToken.None);

        var file = fake.Request!["messages"]![1]!["content"]![0]!["file"]!;
        Assert.Equal("scan.pdf", file["filename"]!.GetValue<string>());
        Assert.StartsWith("data:application/pdf;base64,", file["file_data"]!.GetValue<string>());
        Assert.Equal("document_blocks", fake.Request["response_format"]!["json_schema"]!["name"]!.GetValue<string>());

        Assert.Equal(["b1", "b2", "b3"], blocks.Select(b => b.Id));
        Assert.Equal(("Patient form", 4), (blocks[0].Text, blocks[0].Level));
        Assert.Equal(0, blocks[1].Level);
        Assert.Equal("", blocks[2].Text);
        Assert.Single(blocks[2].Rows!);
    }

    [Fact]
    public void A_pdf_with_text_is_not_scanned_and_one_without_is()
    {
        var text = new ExtractionResult { PageCount = 1, Blocks = [new() { Kind = BlockKind.Paragraph, Text = new string('a', 200) }] };
        var pictures = new ExtractionResult { PageCount = 3, Blocks = [new() { Kind = BlockKind.Paragraph, Text = "1" }] };
        Assert.False(ScanBlocks.LooksScanned(text));
        Assert.True(ScanBlocks.LooksScanned(pictures));
    }
}
