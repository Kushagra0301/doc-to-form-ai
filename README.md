# Doc-to-Form AI

Upload a Word or PDF document and get an editable, validated web form built from it. The AI reads the document, finds its sections, questions, tables and criteria, picks a control for each one and suggests validation rules. A person then reviews the form next to the original document, changes what they want, and publishes it. Published forms can be filled in and submitted.

It was built for the Valsparx take-home assignment and tested on the client's sample, a Phase III clinical trial protocol (`Filled_Drug_Study_Protocol_DAPA_HFpEF.docx`), and on a two-page PDF questionnaire.

Live: https://doctoform-eight.vercel.app (the API is at https://doc-to-form-api.onrender.com and sleeps when idle on the free plan, so the first request can take up to a minute).

## What it does

| Step in the brief | How it works here |
|---|---|
| Upload and preview | Drop a `.docx` or `.pdf` (up to 20 MB). Files that can't be read are refused with a clear message. A scanned PDF (pictures of pages, almost no text) of up to 30 pages is sent to the model, which writes its pages out as the same blocks the extractors produce; from there it works like any document. The file type is checked by its first bytes, not its name. The document page shows the extracted content and lets you open the original file before anything is sent to the AI. |
| AI analysis | The server turns the file into numbered blocks (`b1`, `b2` ...): headings, paragraphs, list items and tables. Those blocks go to OpenAI with a JSON schema in strict mode, so the reply always parses into a form definition. |
| Form structure | One section per main heading. Each field keeps `sourceRef`, the block it came from. Prose and instructions become read-only text, not input fields. |
| Control mapping | Long free text becomes a text area, or rich text (bold, italic, bulleted and numbered lists) where formatting matters; the API keeps only those tags. Names become text boxes, dates of birth date pickers limited to today, ages whole numbers, gender a dropdown, yes/no a radio, eligibility criteria a checklist ("all must be met" or "none may apply"), visit schedules a table with fixed rows, medicine lists a table you add rows to, sign-offs a signature with a date. |
| Review and edit | The editor shows the document and the form side by side. Selecting a field highlights its source in the document. You can add, edit, delete and reorder sections and fields, change any setting, add ready-made questions (full name, email, Indian mobile, PIN code, age, date of birth, gender, height, weight and more), pick answer formats such as PAN or a 6-digit PIN without writing a regular expression and ask the AI to redo one section, with an optional instruction. Changes save automatically, with undo and redo. A form can be duplicated, downloaded or copied as its JSON definition, and a JSON file can be imported as a new draft from the Forms page. |
| Calculated fields | A number field or table column can have a formula instead of being typed in: `years(date_of_birth, today())`, `round((actual - target) / target * 100, 1)`, `sum(order_lines.amount)`. The AI sets them, a rule-based pass after it catches the common ones it misses (variance, line totals, order totals, age), and the server works them out again on submit. In the editor, Calculated is its own answer type: pick a ready-made calculation (add up, subtract, multiply, divide, average, change in %, percentage of, column total, age, years or days between dates), pick the answers it uses from lists and choose the rounding, or write your own formula, which is checked as you type. |
| Confidentiality and access | People sign in with email and password (confirmed by a 6-digit emailed code) or with Google. Every document and form has an owner, and nobody else can see it unless the owner shares the form by email as an Editor or a Viewer. Asking for someone else's item gets "not found", so ids can't be probed. The owner chooses who may fill in a published form: anyone with the link, anyone signed in, or only the people it is shared with. Original files open only through signed links that expire after 10 minutes. Uploads, analyses, publishing, sharing and deletes go into an activity log. |
| The form designer | The brief assumes an existing form designer. This app has none to plug into, so the review screen is the designer: the same editor opens an AI draft, a published form for its next version, or an empty form from "Build a form". |
| Generate and publish | Preview opens the draft in a new tab the way people will fill it in; answers are checked but not saved. Every save is checked on the server (`FormValidator.ValidateDefinition`): a draft may be saved half-finished, with its problems listed next to the fields, but it can't be published until there are none, so a broken form never reaches the people filling it in. Editing a published form makes a new draft version. Submissions are checked again on the server against the same rules the browser uses. |

Tables are copied from the document, not retyped by the model. When the model maps a table field to a table block, the server fills the rows and read-only cells from the extracted cells, so a visit matrix keeps every mark in the right place. This exists because the model, copying a 13 by 6 grid on its own, dropped rows and moved marks.

## Architecture

```mermaid
flowchart LR
    User((User)) --> Web["Next.js 16 app<br/>upload, editor, form renderer"]
    Web -- REST / JSON --> API["ASP.NET Core API (.NET 10)"]
    API --> Extract["Extractors<br/>OpenXml for .docx<br/>PdfPig for .pdf"]
    API -- "strict JSON schema" --> OpenAI["OpenAI<br/>gpt-6.1-terra"]
    API --> DB[("PostgreSQL<br/>documents, forms,<br/>submissions")]
    Extract --> Blocks["numbered blocks<br/>b1 ... bN"]
    Blocks --> OpenAI
    OpenAI --> Fill["normalise ids,<br/>copy table cells,<br/>validate"]
    Fill --> DB
```

A form is stored as one JSON document (`FormDefinition`): a title, sections, and fields of 16 types. The same contract exists twice, in `api/Domain/FormSchema.cs` and `web/src/lib/form-schema.ts`, and a third time as the JSON schema the AI must follow (`api/Ai/FormJsonSchema.cs`).

Validation rules live in three places on purpose. The browser builds a Zod schema from the form definition at runtime, so people see errors as they type. The API checks every submission again with the same rules, because the browser can't be trusted. The AI prompt and schema describe the same rules so the model can suggest them.

### Sign-in and access

```mermaid
flowchart LR
    Browser -- "sign up, sign in, Google" --> Next["Next.js server<br/>/api/auth/*"]
    Next --> NeonAuth["Neon Auth<br/>(managed Better Auth)"]
    Browser -- "GET /api/token" --> Next
    Next -- "5-minute HS256 token" --> Browser
    Browser -- "Authorization: Bearer" --> API["ASP.NET API<br/>JwtBearer + Access rules"]
```

Sign-in is Neon Auth, which is managed Better Auth: users and sessions live in the `neon_auth` schema of the same Neon database, and Neon runs the sign-in flows (password hashing, email codes, Google). The Next.js app passes those requests through `/api/auth/*` and keeps the session in an httpOnly cookie. `web/src/proxy.ts` sends anyone without a session to `/auth/sign-in`, except on the landing page and the page for filling in a form.

The browser calls the .NET API directly, so the API needs to know who is calling. `/api/token` checks the Neon session on the Next server and, only for a confirmed email address, signs a 5-minute token with a secret the API shares (`API_TOKEN_SECRET` on Vercel, `Auth__SigningKey` on Render). The API checks the signature, issuer, audience and expiry with ASP.NET's JwtBearer handler. Every endpoint requires that token unless it is marked `[AllowAnonymous]`, so forgetting the attribute locks an endpoint rather than opening one. Only two are open: reading a published form and sending answers (rate-limited to 20 a minute per address).

What the open endpoints give away is kept to what the fill page needs: someone who may only fill a form in gets it without the owner's email, the AI model, the source document's id, links into it, or questions turned off in the editor. Answers sent to the public endpoint are checked as if the browser had been skipped: each must be the right kind for its question (a number, a tick, a list of options, a date, text), ticked options can't repeat, unknown keys and table columns are dropped, an empty table row doesn't count, phone numbers need 7 to 15 digits, a signature must be a PNG drawing or a typed name, an answer is at most 20,000 characters, a table at most 200 rows and a request at most 2 MB. AI calls are limited to 15 per account per 10 minutes and uploads to 30. The API sends `nosniff`, `no-referrer` and a CSP that forbids scripts and framing (the original file may be framed only by the web app); the web app forbids framing by other sites.

The permission rules are in one file, `api/Auth/Access.cs`. Email addresses must be confirmed before a token is issued, because sharing goes by email: nobody can sign up as someone else's address and inherit what was shared with it.

Documents and forms made before sign-in existed have no owner. The first time the address in `Auth__ExistingDataOwner` signs in, they become that account's.

Long documents are split at headings into parts of about 60,000 characters, sent in parallel, and merged.

### Repository layout

```
api/                 ASP.NET Core Web API
  Ai/                OpenAI client, prompts, JSON schema, table filling
  Auth/              Who is calling, permission rules, signed file links
  Controllers/       Documents, Forms and Me endpoints
  Domain/            Form schema, normaliser, validator, entities
  Extraction/        Word and PDF extractors, file type detection
  Data/              EF Core DbContext (PostgreSQL)
web/                 Next.js 16 App Router, TypeScript, Tailwind 4
  src/app/           Pages: dashboard, documents, forms, editor
  src/components/    Editor, form renderer, document view, UI parts
  src/lib/           Schema types, API client, Zod builder, presets
  src/lib/auth/      Neon Auth client and server
  src/proxy.ts       Sends signed-out people to the sign-in page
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
| `OPENAI_MODEL` | root `.env` | `gpt-6.1-terra` | Any OpenAI model that supports structured outputs. |
| `OpenAI__ReasoningEffort` | API config | `low` | Leave empty for models without reasoning. |
| `OpenAI__MaxCharsPerCall` | API config | `60000` | Size of each part of a long document. |
| `ConnectionStrings__Default` | API config | local compose database | PostgreSQL connection string. |
| `Cors__Origins__0` | API config | `http://localhost:3000` | The web app's address. |
| `AUTH_SIGNING_KEY` | root `.env` | none | Random, at least 32 characters. The API checks tokens with it (`Auth__SigningKey`). |
| `AUTH_EXISTING_DATA_OWNER` | root `.env` | `dev@example.com` | The email that takes over documents and forms made before sign-in existed (`Auth__ExistingDataOwner`). |
| `NEXT_PUBLIC_API_URL` | `web/.env.local` | `http://localhost:8080` | Where the web app finds the API. |
| `API_TOKEN_SECRET` | `web/.env.local` | none | The same value as `AUTH_SIGNING_KEY`. The web app signs API tokens with it. |
| `NEON_AUTH_BASE_URL` | `web/.env.local` | none | The branch's Neon Auth address. `neon deploy` or `neon env pull` writes it. |
| `NEON_AUTH_COOKIE_SECRET` | `web/.env.local` | none | Random, at least 32 characters, for the session cookie. |

## Deploy

The database runs on Neon, the API on Render (Docker, from `render.yaml`) and the web app on Vercel. Each one needs the address of another, so set them up in this order.

1. **Neon.** Create a project (region: Asia Pacific, Singapore, next to the Render region). Copy the connection string with connection pooling turned off. It looks like `postgresql://user:password@ep-....neon.tech/neondb?sslmode=require`, and the API accepts it as it is.
2. **Render.** New > Blueprint, pick this repository. Render reads `render.yaml` and asks for three values: `ConnectionStrings__Default` (the Neon string), `OpenAI__ApiKey`, and `Cors__Origins__0` (the Vercel address; put `https://example.com` for now). When it's live, `https://<service>.onrender.com/health` says `Healthy`. The tables are created on the first start.
3. **Vercel.** Add New > Project, import this repository, set Root Directory to `web`. Add two environment variables: `NEXT_PUBLIC_API_URL` (the Render address, no trailing slash) and `CRON_SECRET` (any long random string). Deploy.
4. **Back in Render**, set `Cors__Origins__0` to the Vercel address (for example `https://doc-to-form.vercel.app`, no trailing slash). Render redeploys by itself.
5. **Sign-in.** `web/neon.ts` declares Neon Auth. From `web/`, run `neon link` once, then `neon deploy`, which turns Auth on for the branch and writes `NEON_AUTH_BASE_URL` to `.env.local`. Require confirmed emails with `neon neon-auth config email-password update --require-email-verification --send-verification-email-on-sign-up --send-verification-email-on-sign-in --email-verification-method otp`, and trust the site with `neon neon-auth domain add https://<your-app>.vercel.app`. Make one random value of 32 or more characters and set it as `Auth__SigningKey` on Render and `API_TOKEN_SECRET` on Vercel. On Vercel also set `NEON_AUTH_BASE_URL` and `NEON_AUTH_COOKIE_SECRET` (another random value). On Render set `Auth__ExistingDataOwner` to the email that should own the existing data.
6. **Google sign-in** works at once with Neon's shared development keys, which show Neon's name on Google's screen. For your own name, create an OAuth client (Web application) in Google Cloud, add `<NEON_AUTH_BASE_URL>/callback/google` as its redirect URI, and enter its ID and secret in the Neon console under Auth.

Render's free plan sleeps after 15 minutes without traffic. `web/vercel.json` runs a cron job every 10 minutes that calls `/api/keep-alive` on the web app, which calls the API's `/health`. Vercel sends `CRON_SECRET` with the request; other callers get 401.

## API

Every endpoint needs `Authorization: Bearer <token>` unless it says open. Someone without access to an item gets 404.

| Method and path | What it does |
|---|---|
| `GET /api/me` | Who the token belongs to. |
| `POST /api/documents` | Upload a file (multipart field `file`). |
| `GET /api/documents` | List your documents. |
| `GET /api/documents/{id}` | One document with its extracted blocks. |
| `GET /api/documents/{id}/file-link` | A signed link to the original file, valid for 10 minutes (`?download=true` to download). |
| `GET /api/documents/{id}/file` | The original file. Open with a signed link, or with a token. |
| `POST /api/documents/{id}/analyze` | Run the AI and create a draft form. |
| `DELETE /api/documents/{id}` | Delete a document (owner). Its forms stay. |
| `GET /api/forms` | Forms you own or that are shared with you, with your role. |
| `GET /api/forms/{id}` | One form with its current problems. Open for a published form whose fill access allows it; 401 means sign in first, 403 means it is shared with specific people. |
| `POST /api/forms` | Create a form. |
| `PUT /api/forms/{id}` | Save a form. Saving a published form starts a new draft version. |
| `POST /api/forms/validate` | Check a form definition without saving it. |
| `POST /api/forms/{id}/sections/{sectionId}/regenerate` | Ask the AI to redo one section. Returns it without saving, so the editor can keep or discard it. |
| `POST /api/forms/{id}/publish` | Publish. Returns 400 with the problems if the form isn't valid. |
| `POST /api/forms/{id}/submissions` | Submit answers, as the form's fill access allows. Returns 400 with errors per field, or 409 if the form isn't published. Records who answered when they are signed in. Answers only with the new submission's id. |
| `GET /api/forms/{id}/submissions` | List submissions, for the owner, editors and viewers. The web app shows them on the Responses page, with a CSV download. |
| `GET /api/forms/{id}/access` | Owner, fill access and the people it is shared with. |
| `PUT /api/forms/{id}/access` | Set who may fill it in: `Anyone`, `SignedIn` or `Shared` (owner). |
| `POST /api/forms/{id}/shares` | Share with an email as `Editor` or `Viewer`, or change their role (owner). |
| `DELETE /api/forms/{id}/shares/{email}` | Stop sharing (owner, or the person removing themselves). |
| `GET /api/forms/{id}/activity` | The form's activity log, newest first. |
| `DELETE /api/forms/{id}` | Delete a form (owner). |
| `GET /health` | Health check. |

## Design decisions

- **Strict structured outputs.** The model can only answer with JSON that matches the schema, so there is no repair or retry loop for broken JSON. The catch: OpenAI's strict mode accepts a smaller part of JSON Schema. For example, a list that can be null has to be written as `anyOf: [array, null]` when it sits inside another such list.
- **Source references everywhere.** Every section and field points to the blocks it came from. This drives the document highlight in the editor, limits what is sent when one section is regenerated, and lets the server copy tables from the real cells.
- **The AI suggests, a person decides.** Analysis always creates a draft. Nothing is published until a person reviews it, and a published form can't be changed in place.
- **One JSON column per form.** The form changes shape often while it is edited, and it is always read whole. PostgreSQL `jsonb` fits that better than a table per field.
- **Managed sign-in, own permissions.** Sign-in is a hosted service (Neon Auth), because password storage, email codes and OAuth are easy to get subtly wrong and add nothing specific to this product. Permissions are this app's own code (`api/Auth/Access.cs`), because they depend on its data: owners, shares by email, and who may fill in a form. The API accepts only short tokens signed by the web app, so it doesn't depend on Neon's token format, and changing the sign-in provider later touches one route.
- **.NET 10, EF Core and PostgreSQL.** .NET 10 is the current long-term support release. PostgreSQL runs in Docker locally and on Neon in production.

## Limitations

- Access is per person, not per organisation: there are no teams yet, and sharing is one form at a time.
- Document text is sent to OpenAI for analysis. OpenAI doesn't train on API data by default, but the text does leave this system.
- Neon's shared email sender is rate-limited and meant for getting started. A busy deployment needs its own SMTP settings in Neon.
- Signing out ends the session at once; an API token already issued stays valid for up to 5 minutes.
- Scanned PDFs are read by the model, not by OCR software, so check the transcription against the original before analysing. Scans are limited to 30 pages. The PDF extractor for text PDFs reads text positions and, where a table's grid is drawn, its lines. Tables without drawn lines and unusual layouts can still split or merge lines.
- Files are stored in the database as bytes, which is fine for a demo but not for large volumes.
- Analysis takes about 20 to 90 seconds per document. It ran on `gpt-5-mini` until OpenAI retired that model on 11 Dec 2026, and now runs on its replacement, `gpt-6.1-terra`. With `gpt-5-mini` the Word sample used about 11,600 tokens, the PDF about 4,800.

## Next steps

1. **Organisations.** Teams that share everything in them, with EF Core query filters so one organisation can never read another's data, and single sign-on (Microsoft Entra ID) for company accounts.
2. **Confidentiality.** Move files to blob storage, encrypt them at rest with per-organisation keys, log reads and exports as well as changes, and set retention rules. Make it possible to choose a model provider with a no-training, zero-retention agreement.
3. Mark a scanned document as "read by AI" on its page, and show the scan beside the transcription.
4. Run analysis in a background job with progress updates, so a long document doesn't hold an HTTP request open.
5. Export responses to Excel, filter them, and see one response on its own page (CSV download is done).

## How it was built

`docs/BUILD_LOG.md` lists each step in order, with the problems found and how each was fixed and checked.
