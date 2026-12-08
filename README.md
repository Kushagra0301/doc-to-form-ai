# Doc-to-Form AI

Upload a Word or PDF document and get an editable, validated web form built from it. The AI reads the document, finds its sections, questions, tables and criteria, picks a control for each one and suggests validation rules. A person then reviews the form next to the original document, changes what they want, and publishes it. Published forms can be filled in and submitted.

It was built for the Valsparx take-home assignment and tested on the client's sample, a Phase III clinical trial protocol (`Filled_Drug_Study_Protocol_DAPA_HFpEF.docx`), and on a two-page PDF questionnaire.

Live: https://doctoform-eight.vercel.app (the API is at https://doc-to-form-api.onrender.com and sleeps when idle on the free plan, so the first request can take up to a minute).

## What it does

| Step in the brief | How it works here |
|---|---|
| Upload and preview | Drop a `.docx` or `.pdf` (up to 20 MB). Files that can't be read, or have no text, are refused with a clear message. The file type is checked by its first bytes, not its name. The document page shows the extracted content and lets you open the original file before anything is sent to the AI. |
| AI analysis | The server turns the file into numbered blocks (`b1`, `b2` ...): headings, paragraphs, list items and tables. Those blocks go to OpenAI with a JSON schema in strict mode, so the reply always parses into a form definition. |
| Form structure | One section per main heading. Each field keeps `sourceRef`, the block it came from. Prose and instructions become read-only text, not input fields. |
| Control mapping | Names become text boxes, dates of birth date pickers limited to today, ages whole numbers, gender a dropdown, yes/no a radio, eligibility criteria a checklist ("all must be met" or "none may apply"), visit schedules a table with fixed rows, medicine lists a table you add rows to, sign-offs a signature with a date. |
| Review and edit | The editor shows the document and the form side by side. Selecting a field highlights its source in the document. You can add, edit, delete and reorder sections and fields, change any setting, add ready-made questions (full name, email, Indian mobile, PIN code, age, date of birth, gender, height, weight and more), pick answer formats such as PAN or a 6-digit PIN without writing a regular expression and ask the AI to redo one section, with an optional instruction. Changes save automatically, with undo and redo. A form can be duplicated, downloaded or copied as its JSON definition, and a JSON file can be imported as a new draft from the Forms page. |
| Calculated fields | A number field or table column can have a formula instead of being typed in: `years(date_of_birth, today())`, `round((actual - target) / target * 100, 1)`, `sum(order_lines.amount)`. The AI sets them, a rule-based pass after it catches the common ones it misses (variance, line totals, order totals, age), and the server works them out again on submit. In the editor, Calculated is its own answer type: pick a ready-made calculation (add up, subtract, multiply, divide, average, change in %, percentage of, column total, age, years or days between dates), pick the answers it uses from lists and choose the rounding, or write your own formula, which is checked as you type. |
| Generate and publish | Preview opens the draft in a new tab the way people will fill it in; answers are checked but not saved. The form is checked on the server before it can be published. Editing a published form makes a new draft version. Submissions are checked again on the server against the same rules the browser uses. |

Tables are copied from the document, not retyped by the model. When the model maps a table field to a table block, the server fills the rows and read-only cells from the extracted cells, so a visit matrix keeps every mark in the right place. This exists because the model, copying a 13 by 6 grid on its own, dropped rows and moved marks.

## Architecture

```mermaid
flowchart LR
    User((User)) --> Web["Next.js 16 app<br/>upload, editor, form renderer"]
    Web -- REST / JSON --> API["ASP.NET Core API (.NET 10)"]
    API --> Extract["Extractors<br/>OpenXml for .docx<br/>PdfPig for .pdf"]
    API -- "strict JSON schema" --> OpenAI["OpenAI<br/>gpt-5-mini"]
    API --> DB[("PostgreSQL<br/>documents, forms,<br/>submissions")]
    Extract --> Blocks["numbered blocks<br/>b1 ... bN"]
    Blocks --> OpenAI
    OpenAI --> Fill["normalise ids,<br/>copy table cells,<br/>validate"]
    Fill --> DB
```

A form is stored as one JSON document (`FormDefinition`): a title, sections, and fields of 16 types. The same contract exists twice, in `api/Domain/FormSchema.cs` and `web/src/lib/form-schema.ts`, and a third time as the JSON schema the AI must follow (`api/Ai/FormJsonSchema.cs`).

Validation rules live in three places on purpose. The browser builds a Zod schema from the form definition at runtime, so people see errors as they type. The API checks every submission again with the same rules, because the browser can't be trusted. The AI prompt and schema describe the same rules so the model can suggest them.

Long documents are split at headings into parts of about 60,000 characters, sent in parallel, and merged.

### Repository layout

```
api/                 ASP.NET Core Web API
  Ai/                OpenAI client, prompts, JSON schema, table filling
  Controllers/       Documents and Forms endpoints
  Domain/            Form schema, normaliser, validator, entities
  Extraction/        Word and PDF extractors, file type detection
  Data/              EF Core DbContext (PostgreSQL)
web/                 Next.js 16 App Router, TypeScript, Tailwind 4
  src/app/           Pages: dashboard, documents, forms, editor
  src/components/    Editor, form renderer, document view, UI parts
  src/lib/           Schema types, API client, Zod builder, presets
tests/               xUnit tests for the API
docs/BUILD_LOG.md    Every step, problem and fix, in order
DESIGN.md            Visual and interaction rules
```

## Run it locally

You need Docker and Node 20 or later, plus an OpenAI API key.

```bash
cp .env.example .env              # then put your key in OPENAI_API_KEY
docker compose up                 # PostgreSQL on 5432, API on 8080 with hot reload
```

In a second terminal:

```bash
cd web
cp .env.example .env.local
npm install
npm run dev                       # http://localhost:3000
```

Check the API with `http://localhost:8080/health`. The API applies database migrations when it starts.

After changing `.env`, run `docker compose up -d api` so the container reads it again. `docker compose restart` keeps the old values.

### Tests

```bash
docker compose run --rm tests
```

127 xUnit tests in `tests/DocToForm.Api.Tests` cover the definition and submission rules, the normaliser, table and checklist filling, the table-shape, date-limit and calculated-field fixes after the AI step, the formula language, turned-off questions and custom error messages, the strict-mode rules of the OpenAI schema, the OpenAI client (with a fake server, so no key or network is needed) and both extractors. The Word and PDF files the extractor tests read are built in memory by the tests.

`tests/live-check` runs the whole AI step on six made-up documents of different kinds (an onboarding form, a business review template and an incident report in Word; a survey, a purchase order and a long policy in PDF) plus three files that must be refused. It needs `pip install python-docx reportlab` and an API with an OpenAI key:

```bash
python tests/live-check/make_docs.py out/docs
API=http://localhost:8080 python tests/live-check/run_live.py out/docs out/results
python tests/live-check/outline.py out/results A_onboarding.docx.json
```

### Database changes

The schema is managed with EF Core migrations in `api/Data/Migrations`, applied when the API starts. To add one after changing an entity or `AppDbContext`:

```bash
docker compose run --rm -w /repo/api tests sh -c "dotnet tool restore && dotnet ef migrations add <Name> -o Data/Migrations"
```

On Git Bash for Windows, put `MSYS_NO_PATHCONV=1` in front so `/repo/api` isn't turned into a Windows path. A database made before migrations existed (its tables are there but nothing is recorded) gets the first migration marked as applied, so its data is kept.

### Settings

| Variable | Where | Default | Purpose |
|---|---|---|---|
| `OPENAI_API_KEY` | root `.env` | none | Your OpenAI key. Stays on the server. |
| `OPENAI_MODEL` | root `.env` | `gpt-5-mini` | Any OpenAI model that supports structured outputs. |
| `OpenAI__ReasoningEffort` | API config | `low` | Leave empty for models without reasoning. |
| `OpenAI__MaxCharsPerCall` | API config | `60000` | Size of each part of a long document. |
| `ConnectionStrings__Default` | API config | local compose database | PostgreSQL connection string. |
| `Cors__Origins__0` | API config | `http://localhost:3000` | The web app's address. |
| `NEXT_PUBLIC_API_URL` | `web/.env.local` | `http://localhost:8080` | Where the web app finds the API. |

## Deploy

The database runs on Neon, the API on Render (Docker, from `render.yaml`) and the web app on Vercel. Each one needs the address of another, so set them up in this order.

1. **Neon.** Create a project (region: Asia Pacific, Singapore, next to the Render region). Copy the connection string with connection pooling turned off. It looks like `postgresql://user:password@ep-....neon.tech/neondb?sslmode=require`, and the API accepts it as it is.
2. **Render.** New > Blueprint, pick this repository. Render reads `render.yaml` and asks for three values: `ConnectionStrings__Default` (the Neon string), `OpenAI__ApiKey`, and `Cors__Origins__0` (the Vercel address; put `https://example.com` for now). When it's live, `https://<service>.onrender.com/health` says `Healthy`. The tables are created on the first start.
3. **Vercel.** Add New > Project, import this repository, set Root Directory to `web`. Add two environment variables: `NEXT_PUBLIC_API_URL` (the Render address, no trailing slash) and `CRON_SECRET` (any long random string). Deploy.
4. **Back in Render**, set `Cors__Origins__0` to the Vercel address (for example `https://doc-to-form.vercel.app`, no trailing slash). Render redeploys by itself.

Render's free plan sleeps after 15 minutes without traffic. `web/vercel.json` runs a cron job every 10 minutes that calls `/api/keep-alive` on the web app, which calls the API's `/health`. Vercel sends `CRON_SECRET` with the request; other callers get 401.

## API

| Method and path | What it does |
|---|---|
| `POST /api/documents` | Upload a file (multipart field `file`). |
| `GET /api/documents` | List documents. |
| `GET /api/documents/{id}` | One document with its extracted blocks. |
| `GET /api/documents/{id}/file` | The original file (`?download=true` to download). |
| `POST /api/documents/{id}/analyze` | Run the AI and create a draft form. |
| `DELETE /api/documents/{id}` | Delete a document. Its forms stay. |
| `GET /api/forms` | List forms. |
| `GET /api/forms/{id}` | One form with its current problems. |
| `POST /api/forms` | Create a form. |
| `PUT /api/forms/{id}` | Save a form. Saving a published form starts a new draft version. |
| `POST /api/forms/validate` | Check a form definition without saving it. |
| `POST /api/forms/{id}/sections/{sectionId}/regenerate` | Ask the AI to redo one section. Returns it without saving, so the editor can keep or discard it. |
| `POST /api/forms/{id}/publish` | Publish. Returns 400 with the problems if the form isn't valid. |
| `POST /api/forms/{id}/submissions` | Submit answers. Returns 400 with errors per field, or 409 if the form isn't published. |
| `GET /api/forms/{id}/submissions` | List submissions. |
| `DELETE /api/forms/{id}` | Delete a form. |
| `GET /health` | Health check. |

## Design decisions

- **Strict structured outputs.** The model can only answer with JSON that matches the schema, so there is no repair or retry loop for broken JSON. The catch: OpenAI's strict mode accepts a smaller part of JSON Schema. For example, a list that can be null has to be written as `anyOf: [array, null]` when it sits inside another such list.
- **Source references everywhere.** Every section and field points to the blocks it came from. This drives the document highlight in the editor, limits what is sent when one section is regenerated, and lets the server copy tables from the real cells.
- **The AI suggests, a person decides.** Analysis always creates a draft. Nothing is published until a person reviews it, and a published form can't be changed in place.
- **One JSON column per form.** The form changes shape often while it is edited, and it is always read whole. PostgreSQL `jsonb` fits that better than a table per field.
- **.NET 10, EF Core and PostgreSQL.** .NET 10 is the current long-term support release. PostgreSQL runs in Docker locally and on Neon in production.

## Limitations

- **No sign-in or access control yet.** Anyone who can reach the app can see every document and form. See the next steps below.
- Scanned PDFs (images of text) are not supported, because there is no OCR. The PDF extractor reads text positions and, where a table's grid is drawn, its lines. Tables without drawn lines and unusual layouts can still split or merge lines.
- Files are stored in the database as bytes, which is fine for a demo but not for large volumes.
- Analysis takes about 20 to 50 seconds per document with `gpt-5-mini`. The Word sample used about 11,600 tokens, the PDF about 4,800.

## Next steps

1. **Access control.** Sign-in through an OpenID Connect provider (for example Microsoft Entra ID), with JWT bearer tokens on the API. Every document, form and submission gets an owner and an organisation, with EF Core query filters so one organisation can never read another's data. Roles for who can edit, publish and see submissions.
2. **Confidentiality.** Move files to blob storage with short-lived signed links, encrypt them at rest, add an audit log of who opened, edited, published or exported what, and set retention rules. Make it possible to choose a model provider with a no-training, zero-retention agreement.
3. OCR for scanned PDFs.
4. Run analysis in a background job with progress updates, so a long document doesn't hold an HTTP request open.
5. Export submissions to CSV or Excel.

## How it was built

`docs/BUILD_LOG.md` lists each step in order, with the problems found and how each was fixed and checked.
