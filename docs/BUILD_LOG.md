# Build log

Steps 1 to 10 were logged in the claude.ai doc "Doc-to-Form AI: Build Log". This file continues from there.

## Step 11: First real compile of the backend (7 Dec 2026)

The backend was written in a sandbox that could not reach NuGet, so it had never been built.

### Commands

```powershell
docker compose run --rm --no-deps api dotnet build
```

This starts the `api` service from docker-compose.yml once, without starting the database (`--no-deps`), runs `dotnet build` inside the .NET 10 SDK container and removes the container afterwards (`--rm`).

### Problems and fixes

1. If you see `NU1103: Unable to find a stable package UglyToad.PdfPig`, then the package id is wrong. The namespace is `UglyToad.PdfPig`, but the NuGet package is called `PdfPig`. Fixed in the csproj.
2. If you see `NETSDK1022: Duplicate 'Content' items`, then the csproj adds a file the SDK already adds by default (every `.json` in a Web project is Content). Changed `<Content Include=...>` to `<Content Update=...>`, which edits the existing item instead of adding a second one.
3. Floating versions (`10.0.*`, `3.*`) were pinned to what restored: Npgsql.EntityFrameworkCore.PostgreSQL 10.0.4, DocumentFormat.OpenXml 3.5.1, PdfPig 0.1.16.

Expected output after the fixes:

```
Build succeeded.
    0 Warning(s)
    0 Error(s)
```

The production image used for Render also builds: `docker build -t doctoform-api:test api`.

## Step 12: Smoke test of the running API

```powershell
docker compose up -d
curl http://localhost:8080/health                      # Healthy
curl http://localhost:8080/api/forms/sample            # 7 sections, 49 fields
curl -F "file=@samples/Filled_Drug_Study_Protocol_DAPA_HFpEF.docx" http://localhost:8080/api/documents
```

The upload returns 29 blocks, b1 to b29, the same layout listed in HANDOFF.md (headings at b2, b5, b8, b12, b16, b19, b24, b27; tables at b4, b11, b15, b18, b26, b29).

`POST /api/forms/validate` takes `{ "definition": { ... } }`, not the bare form. With the sample form it returns `[]`, meaning no issues.

`POST /api/documents/{id}/analyze` without a key returns 502 with "OpenAI API key is not configured". If you see that, then create `.env` from `.env.example` and put the real key in it, then run `docker compose up -d` again.

### Still to verify

The OpenAI call itself: whether the strict schema is accepted, and whether `gpt-5-mini` with `reasoning_effort: low` works.

## Step 13: New look, light and dark themes, dashboard (7 Dec 2026)

Kushagra picked a monochrome CRM dashboard as the visual reference. The app keeps its own content (documents and forms) and copies the look.

### What changed

- `web/src/app/globals.css`: new tokens. `:root` holds the light values, `.dark` holds the dark ones. `@custom-variant dark` lets Tailwind's `dark:` classes follow the `.dark` class instead of the OS setting.
- `web/src/lib/theme.ts`: if the user picked a theme before, use it; otherwise follow the OS. A tiny script in `<head>` (in `layout.tsx`) sets the class before the first paint, so there is no white flash in dark mode. `useTheme()` reads and changes it.
- Font: Inter (`@fontsource-variable/inter`) replaces IBM Plex Sans. Plex Mono stays for codes.
- `app-shell.tsx`: white sidebar with Dashboard, Upload document, Documents, Forms, then Recent forms and Recent documents (status dot: green analysed, red failed), and the theme switch at the bottom. Below 1024px the sidebar becomes a drawer opened from a top bar.
- `components/dashboard/`: the home page. The band has search, Sort by, Filters, Upload document, a "This week" chart (hatched bars are uploads, solid bars are saved forms), a gauge of forms published, and two numbers. Below it, a board with four columns: Uploaded, Analysing, In review, Published. The draft you touched last is shown as the dark featured card.
- `components/ui/menu.tsx`: styled Radix dropdown menu and a confirm dialog (used for Delete).
- `lib/queries.ts`: shared TanStack Query hooks, so the sidebar and dashboard use one cache.

### Responsive behaviour

- 1280px and up: sidebar, four board columns side by side.
- 1024 to 1279px: sidebar, two board columns, the band in two rows.
- 768 to 1023px: drawer menu instead of the sidebar, two board columns.
- Under 768px: the board scrolls sideways one column at a time (scroll snap), with the next column peeking in.

### Problems and fixes

1. If you see "Hydration failed because the server rendered HTML didn't match the client", then data from the API reached the browser cache before React finished hydrating, so the first client render differed from the server HTML. `lib/use-hydrated.ts` returns false until hydration ends, and data-driven parts render their skeletons until then.
2. ESLint `react-hooks/set-state-in-effect` on closing the drawer after navigation: replaced the effect with the "store the previous value in state" pattern.
3. On phones the first board column snapped flush to the screen edge: `scroll-px-4` makes scroll snap respect the padding.

### Check it

```powershell
docker compose up -d
npm --prefix web run dev
```

Open http://localhost:3000, switch the theme from the bottom of the sidebar, and resize the window.

## Step 14: The missing pages and a UX pass (7 Dec 2026)

Before this step only the dashboard existed. Now every screen in the flow is built.

- `docs/UX_CHECKLIST.md`: the rules applied, with sources (WCAG 2.2, WebAIM, NN/g, web.dev and others). Highlights: 24px minimum targets, focus never hidden behind the sticky header, labels above fields, errors shown inline after the field is left, a skip link, 4.5:1 text contrast.
- `/documents/new`: drag and drop or Choose file. Type, empty file and 20 MB limit are checked before upload. The progress bar is announced to screen readers, and a failed upload can be retried.
- `/documents/[id]`: the document as it was read, block by block, or the original PDF. A panel counts blocks, headings and tables and holds "Analyse with AI". While the analysis runs, its steps tick in one by one. On phones this panel comes before the document so the main action is in view.
- `/documents` and `/forms`: lists with search. A table from 768px up, cards below that. Delete asks first.
- `/forms/[id]`: the form as people fill it in. React Hook Form with a Zod schema built from the form definition (`lib/build-zod.ts`), so the browser checks the same rules as `FormValidator.cs`. All 16 field types, including tables and a signature field you can draw or type.
- `/forms/[id]/edit`: the review editor. Outline on the left, the source document in the middle, settings on the right (one panel at a time under 1280px). Selecting a field highlights the block it came from, and clicking a block selects its field. Fields drag to reorder, with move buttons as the keyboard and touch alternative. Undo and redo (Ctrl+Z, Ctrl+Y), autosave for drafts, a list of problems that blocks Publish, and Regenerate for one section with a side by side compare.
- Ctrl+K opens a command menu to jump to any page, form or document.

### Problems and fixes

1. If Next.js reports "usePathname() in a Client Component outside of Suspense" on `/forms/[id]`, a client component in the layout read the URL during prerender. The sidebar now sits inside its own `<Suspense>`.
2. ESLint "Cannot access refs during render" in the editor: which form is loaded now lives in the editor store instead of a ref.
3. Static table columns have no per-row text in the schema yet, so the renderer leaves them out. This needs a schema change in both `FormSchema.cs` and `form-schema.ts`.

## Step 15: Motion components (7 Dec 2026)

- Theme switch with a circular reveal (Skiper UI), the Scan Grid Button for "Analyse with AI" (Originkit), a once-per-session preloader, segmented tabs, rolling numbers in the band, a sliding sidebar highlight and a staggered board. Credits are in `DESIGN.md` and the file headers. All of it respects reduced motion.
- `lib/theme-script.ts`: the no-flash theme script moved out of `theme.ts`, because a server component can't reliably import a plain string from a `"use client"` file. The same script hides the preloader on later visits in the session.
- `next.config.ts`: the Next.js dev badge moved to the bottom right. At bottom left it covered the theme switch.

### Check it

Checked in the browser at 1440px, tablet and phone sizes, in light and dark: the preloader, Ctrl+K, the theme switch, the document page, the lists, the form and the editor with its settings sheet. No horizontal scroll at 375px, and fresh page loads log no console errors. `npx next build` passes, with the `[id]` routes partly prerendered.

Not yet checked: the OpenAI analysis and Regenerate, which need a key in `.env`.

## Step 16: Dashboard as a card grid (7 Dec 2026)

Kushagra sent two new references (the Datara finance dashboard and Plane's dashboards) and asked for that structure. The band and the four-column board are replaced by a grid of cards, still in the monochrome tokens.

- `components/dashboard/widgets.tsx`: `Widget` is the card shell. The cards are:
  - Fields drafted by AI: the big number, with Upload document and a drawing of a page turning into a form.
  - Recent activity: uploads, saved drafts and publishes, grouped by day.
  - This week and Forms published: the two charts from before, inside cards.
  - Waiting for you: drafts to review and documents not analysed yet, each with its button. This takes over the job of the board.
  - Pipeline: how many items are in each stage, from Uploaded to Published.
- Wide screens use 12 columns, with Recent activity two rows tall on the right. Tablets use 2 columns, phones 1. Recent activity comes last in the HTML so the narrow layouts keep a sensible order.
- `board.tsx` is deleted. The board's search, sort, filters and delete are still available from Ctrl+K and the Documents and Forms lists.

Checked at 1440px, tablet and phone, in light and dark. No horizontal scroll, no console errors, and `next build` passes.

## Step 17: Simpler app and form builder (7 Dec 2026)

Kushagra said the UI and the form builder felt complex. What made them complex, and what changed:

- The builder showed four columns at once (app sidebar, document, outline, settings), so every label was cut off. The editor now hides the app sidebar (`data-focus-mode` on the page, a `:has()` rule in `globals.css`) and shows two panels: the document and the form.
- The settings column is gone. Clicking a question opens it in place (`editor/field-editor.tsx`) with the question, answer type, help text and Required. Choices, columns and rows show when the type needs them. Example text, default answer and validation sit behind "More settings".
- Field rows showed a drag handle, type, block ID and four buttons. Now they show the type icon, the question and "Required". The handle and a menu (Move up, Move down, Duplicate, Delete) appear on hover or focus. Move up and Move down in the menu stay the non-drag way to reorder.
- Section titles and descriptions are edited in place. Regenerate is in the section menu as "Suggest again with AI".
- Words changed from builder terms to plain ones: "question" instead of "field", "answer type" instead of "control type", "choices" instead of "options".
- The sidebar lost Recent forms and Recent documents, which repeated the dashboard. Upload document is now its main button.
- The dashboard went from six cards to three. The week chart and pipeline card are removed, and the published meter is a small bar inside the first card.

Checked at 1280px and on a phone, in dark and light. No horizontal scroll, and `next build` passes.

## Step 18: Ready-made questions with their rules (7 Dec 2026)

Kushagra asked for "Add question" to offer common questions directly (text, number, age, date of birth, contact, email and so on), each with all its validation.

- `web/src/lib/presets.ts`: 29 ready-made questions in four groups (Basic, Personal details, Measurements, Layout). Each brings its rules: Age is a whole number from 0 to 120 years, Date of birth runs from 1 Jan 1900 to today, Mobile (India) and PIN code have formats with plain error messages, Email has a length limit, and so on.
- "Add question" opens a panel of these as buttons inside the section. A new, empty section opens it straight away.
- New rules in the schema, in both `FormSchema.cs` and `form-schema.ts`: `minDate` and `maxDate` (a date or "today"), `wholeNumber`, and `minSelected` and `maxSelected` for checkboxes. They are checked in `FormValidator.cs` (definition and submission), in `build-zod.ts` in the browser, and listed in the OpenAI JSON schema and prompt so the AI can suggest them. The server also checks email format and real dates now.
- The field editor shows every rule that applies to the answer type in a "Rules for the answer" box, with plain pickers: "No limit / Today / A set date" for dates, and a format list (digits only, Indian mobile, PIN code, PAN, web address, custom) instead of typing a regular expression.
- On the server "today" allows one day either side, because the server runs on UTC and people fill in forms in their own time zone. The browser checks the exact local date.

### Problems and fixes

1. If the API keeps running old code after a backend change, `dotnet watch` may be waiting at "Do you want to restart your app?" (changing a `const` needs a restart). Run `docker compose restart api`.

### Check it

Created and published a test form ("Rules test"). The API rejected age 34.5, a 2099 birth date, the email "nope" and one tick where two were needed, and accepted good answers. The browser form showed the same errors inline.

## Step 19: PDF tables and fill-in lines (7 Dec 2026)

Checked against the brief ("handle multi-page documents and tables") with a two-page PDF questionnaire printed from Edge: personal details with blanks, Yes/No boxes, a medication table with empty rows, a visit schedule table and a signature line.

### Problems and fixes

1. If a PDF line like "Age: ____ years" comes out as a one-row table plus a stray "____" line, words were grouped into lines by the centre of their boxes, and an underscore's box sits lower than a letter's. `PdfExtractor` now groups words by baseline.
2. If table rows with empty cells ("Screening", "Week 4") come out as loose paragraphs, a row needs two or more cells to count. Once a table starts, a short line close under it now becomes a row when its cells line up with the table's columns. Cells are matched to the column with the nearest centre, because headers are often centred while the cells under them are not.
3. A one-row, two-cell "table" where a cell ends with ":" or holds "__" is turned back into a paragraph: it is a form line such as "Name: ____    Date: ____".
4. Changing a C# file can crash `dotnet watch` hot reload ("An item with the same key has already been added"). The container stops. `docker compose up -d api` starts it again.

Result: 21 blocks over 2 pages. Headings, every question line, the visit table with 4 rows and the medication table header all come out as expected.

## Step 20: First real OpenAI run (7 Dec 2026)

Put the OpenAI key in `.env` at the root (gitignored) as `OPENAI_API_KEY`, then `docker compose up -d api` so the container reads it. `docker compose restart api` does not re-read `.env`.

### Problems and fixes

1. If analysis fails with "Invalid schema for response_format 'form_definition'", OpenAI gives no detail. Sending cut-down copies of the schema straight to the API narrowed it down: strict mode rejects `type: ["array", "null"]` when that array sits inside another one written the same way (a table's columns, then each column's dropdown options). `FormJsonSchema.NullableArray` now writes `anyOf: [array, null]`, which OpenAI accepts.
2. The model put a fixed calendar date (a few days before the run) as the latest allowed signature date. The prompt now says signature dates get "today" and a calendar date only when the document states that exact limit.

### Check it

- Word sample (1 page): 8 sections, 30 fields in about 39 s with gpt-5-mini. Inclusion and exclusion criteria became checklists with "all" and "none" rules, durations and sample size got units and whole numbers, the control choice became a radio, sign-off became signatures with dates limited to today. Every section points back to its source blocks.
- Test PDF (2 pages): 5 sections in about 18 s. Gender became a dropdown, date of birth is limited to today, age got min 0 with whole years, the medication list became a repeating table and the visit schedule a table with Screening, Week 4 and Week 12 as fixed rows.
- "Suggest again with AI" on the PDF's Personal Details section with the instruction "make email required" returned the section in 5 s with email required and nothing else lost.

The Word visit matrix (procedures by visits, marked with X) came out as a short summary in a text block, because a `static` table column had no place for the document's cell values. Step 21 fixes this.

## Step 21: Read-only table cells from the document (7 Dec 2026)

A table column of type `static` now has `values`: the text shown in each fixed row, in row order. It is in both schema files, the OpenAI schema and the prompt. The normaliser keeps it only for static columns in fixed tables and pads or cuts it to the number of rows. The form shows static columns as plain text in each row (before, they were hidden), and the field editor has a text box per row for each read-only column. Read-only columns no longer show a "Required" switch.

### Problems and fixes

1. When the model copied the visit matrix itself, it dropped two of the 13 rows and put marks in the wrong visits. A clinical form can't show the wrong schedule, so the server now copies the cells. `TableFiller` runs after the model: for a fixed table whose `sourceRef` is a table block, it takes the rows and the read-only cells from the extracted block. Columns are matched to the header by position when they line up, otherwise by label. A first column that only repeats the row labels is dropped. If the model's rows are not the table's first column, its version is kept.
2. In 2 of 5 runs the model returned the inclusion and exclusion checklists with no criteria. When a checklist points at a table and has no options, `TableFiller` takes them from the table column whose header matches the checklist's label, without the "1." numbering.

### Check it

- Word sample: the visit matrix comes out as a table with all 13 procedures and 6 visit columns, every mark matching the document (including "X (Count)"). Checked in the form preview and in the editor.
- "Suggest again with AI" on the eligibility section, told to leave the checklist options empty, came back with 6 inclusion and 6 exclusion criteria taken from the table.

## Step 22: Backend tests (7 Dec 2026)

Added `tests/DocToForm.Api.Tests` (xUnit) and a `tests` service in `docker-compose.yml`, because `dotnet` can't run on this laptop outside Docker. Run them with `docker compose run --rm tests`. The service has its own build folders, so it doesn't clash with the running API.

89 tests:

- Definition rules: unique ids, options for choices, columns and rows for tables, min above max, broken patterns, date limits, tick counts.
- Submission rules: required, whole-number ages, email, date of birth not in the future, one day of slack around "today", Indian mobile pattern, lengths, inclusion criteria all ticked, exclusion criteria none ticked (and allowed empty when required), tick counts, custom messages.
- Normaliser: slugs, duplicate ids, removing settings a type doesn't use, option values, fitting read-only cells to the rows.
- Table filling: the visit matrix with a dropped row and moved marks, label columns, keeping the model's version when its rows don't match, empty checklists filled from the criteria table.
- OpenAI schema: walks the whole schema and checks strict mode's rules (every property required, no extra properties, nullable arrays written with anyOf, every `$ref` resolves), and that the field types and validation properties match the C# classes.
- OpenAI client, with a fake server: strict schema sent, answer normalised, long documents sent in parts and merged, readable errors, refusals, no call without a key, regenerating a section keeps its id and sends only the nearby blocks.
- Word and PDF extractors, on files the tests build in memory: headings without styles, heading styles, tables, title boxes, list items, content controls, page breaks, fill-in lines, rows with empty cells, pages.

### Problems and fixes

1. The PDF test found a real bug: a table row with two or more filled cells was added twice. The first check called `TryAddRow`, which adds the row, and when that worked the next check called it again. The questionnaire PDF only had rows with one filled cell, so it never showed. Each line now goes to `TryAddRow` once. The questionnaire PDF still gives the same 21 blocks.

## Step 23: Landing page and navigation everywhere (7 Dec 2026)

Kushagra asked for navigation to every page from everywhere and a small landing page at home.

- `/` is now a landing page: what the tool does, Upload document and Open dashboard, a still picture of a protocol paragraph next to the form made from it with the highlighter between them, and three steps. It has its own top bar (links, theme switch, Upload document; a menu on phones) and a footer with every page.
- The dashboard moved to `/dashboard`. The not-found page and the upload page's back link point there.
- One list of pages in `web/src/lib/nav.ts`, read by the sidebar (which gains Home), the search menu (Ctrl K), the landing page and the editor.
- The form editor hides the sidebar, so it gets a "Go to" menu next to the back arrow with every page and Search. It saves the form before leaving.

### Problems and fixes

1. If the sidebar is missing after leaving the landing page or the editor, Next 16 with Cache Components keeps the page you left in the DOM, hidden with an inline `display: none !important`, so it can come back instantly. The CSS rule that hides the sidebar (`body:has([data-focus-mode])`) still matched the hidden page. It now ignores markers inside a hidden page. This was already wrong when leaving the editor before this step.
2. `npx prettier` with no config in the project rewrapped whole files at 80 columns. Those files were restored and only the real edits applied. New files are formatted at 140 columns to match the rest.

### Check it

Checked in the browser: the landing page in dark and light, at desktop and phone width with no sideways scroll; its phone menu; Open dashboard shows the sidebar with Dashboard active; Home in the sidebar hides it again; the editor's Go to menu lists every page and opening Documents brings the sidebar back with Documents active. `next build` passes, with `/` and `/dashboard` prerendered.

## Step 24: EF Core migrations (7 Dec 2026)

The API used `EnsureCreated`, which can make the tables once but never change them. It now uses EF Core migrations.

- Added `Microsoft.EntityFrameworkCore.Design` 10.0.15 (the same version as EF Core in the API) and `dotnet-ef` 10.0.15 as a local tool (`api/dotnet-tools.json`).
- Created `InitialCreate` in `api/Data/Migrations` from the current model. The `tests` compose service runs `dotnet ef`, because `dotnet` can't run on this laptop outside Docker and it keeps its own build folders.
- `Data/DatabaseSetup.cs` runs on startup: it brings older databases into line (below), then `MigrateAsync`, with the same retries as before.

### Problems and fixes

1. The local database was made by `EnsureCreated`: it has the tables but no migration history, so `Migrate` tries to create `documents` again and stops with "relation already exists". `DatabaseSetup` now checks: if no migration is recorded and the `documents` table exists, it creates the history table and records `InitialCreate` as applied, so the existing data stays. A new database (Neon in production) gets the normal migration.
2. The first version of that check asked `IHistoryRepository.ExistsAsync`, which always returns true on PostgreSQL (Npgsql says so in its docs), so the check did nothing and `Migrate` failed. Nothing was lost: the failed migration ran in a transaction, and a backup had been taken first. The check now asks for the applied migrations instead, which also handles the empty history table that failed run left behind.

### Check it

- Took a `pg_dump` backup first. After the change the local database has the `InitialCreate` row in its history and still has its 5 documents, 13 forms and 3 submissions. A second restart reports "No migrations were applied".
- Built a fresh database from the migration with `dotnet ef database update` and compared `pg_dump --schema-only` of both: identical apart from the random `
estrict` token pg_dump adds.
- The 89 tests still pass.

## Step 25: Getting ready to deploy (7 Dec 2026)

- `render.yaml`: a Render Blueprint for the API (Docker, free plan, Singapore, health check on `/health`, rebuilds only when `api/` changes). Secrets are left for Render to ask for.
- `web/vercel.json` and `web/src/app/api/keep-alive/route.ts`: a Vercel cron job every 10 minutes that keeps the free Render API awake. It only answers requests that carry `CRON_SECRET`.
- `Data/ConnectionString.cs`: Neon gives a `postgresql://` URL, Npgsql wants `Host=...;Database=...`. The API now accepts both, including `sslmode` and `channel_binding`, so the URL can be pasted as it is. Three tests added (92 in total).
- The deploy steps are in the README.

### Check it

- Built the production image from `api/Dockerfile` and ran it the way Render will: Production mode, `PORT=10000`, a new empty database and a URL-style connection string. The migration made all four tables, `/health` answered, the OpenAPI document is off in Production, CORS allowed the configured origin and refused another, a PDF upload gave its 21 blocks, and analysis without a key failed cleanly with 502.
- Ran a production build of the web app with a test `CRON_SECRET`: `/api/keep-alive` gives 401 with no or a wrong secret, and 200 with the API's health status with the right one.

## Step 26: Deployed (7 Dec 2026)

- Database on Neon, API on Render from `render.yaml`, web app on Vercel with `web` as the root directory.
- Vercel: set `NEXT_PUBLIC_API_URL` to the Render address and redeployed, because Next.js writes it into the bundle at build time. The first build had gone out without it and pointed at `localhost:8080`.
- Render: set `Cors__Origins__0` to `https://doctoform-eight.vercel.app` (no trailing slash, since the browser sends the origin without one).
- `CRON_SECRET` still has to be added in Vercel for the keep-alive job.

### Check it

- The live bundle now contains the Render address and no `localhost:8080`.
- A preflight from the Vercel origin gets `Access-Control-Allow-Origin` back.
- On the live site: uploaded the DAPA-HFpEF protocol (29 blocks, 8 headings, 6 tables), ran the AI analysis, and got a draft form saved in Neon.
- `/api/keep-alive` gives 401 without the secret.

## Step 27: One phone top bar everywhere (7 Dec 2026)

On a phone the landing page had its menu button on the right and opened a small dropdown, while every other page had it on the left with the theme switch on the right and opened the sidebar drawer.

- `app-shell.tsx`: the menu button with its drawer, and the search button, are now `MobileNav` and `SearchButton`, exported.
- `landing.tsx`: below `lg` the top bar uses those two, in the same order and at the same height and padding as the app's bar: menu, name, search, theme. The inline links and the Upload button show from `lg` up, the same width at which the app's sidebar appears.

### Check it

- At 375 px, the landing, dashboard, forms, upload and form pages all show the same bar, and the landing menu opens the same drawer with Home marked as current.
- The form editor keeps its own bar (menu, back arrow, title), with the menu still on the left.
- The desktop landing page looks as before. `next build` passes.

## Step 28: Deep test on the live site, and what it changed (7 Dec 2026)

I wrote six new documents of different kinds and ran each through the live app: an employee onboarding form, a quarterly business review template and a workplace incident report in Word, and a customer survey, a purchase order and a long remote-working policy in PDF. Three bad files went in too: an empty Word file, a scanned PDF with no text and a text file renamed to `.pdf`. The script that makes them is in `tests/live-check`.

### What already worked

- All six analysed in 23 to 38 seconds. The three bad files were refused with 422, 422 and 415 and a clear message.
- Every control from the brief's table came out where it should: name as text, date of birth as a date with no future dates, age as a whole number, gender as a dropdown, yes/no as radio, "tick all that apply" as checkboxes, emergency contacts as a repeating table, KPIs as a fixed table, signatures with a date beside them.
- Percentages got `%` and the stated ranges ("3 to 15", "8 and 40"). Fields marked `*` or "(required)" were required, "(optional)" ones were not.
- The 2-page policy became short read-only sections and only its request form became fields, so paragraphs were not turned into questions.
- On the live API, an edited form saved with sections deleted, reordered and added, labels, types, options, table columns and required flags changed. Regenerating one section with an instruction ("split the address") worked and did not save by itself. A draft refused submissions, publishing worked, and 10 kinds of bad answers were refused while a good one was stored.

### What was wrong, and the fixes

1. **PDF tables with empty cells were lost.** Blank forms are mostly empty cells, and the extractor only split cells at wide gaps between words, so the survey's rating grid and the purchase order's tables were flattened into one paragraph with the sentence above them. `PdfExtractor` now reads the lines the PDF draws: vertical lines give the columns (empty cells kept), horizontal lines tell a new row from text wrapping inside a cell, and a table ends where its grid ends. Paths that are neither stroked nor filled are clipping areas and are ignored; the questionnaire PDF from Step 11 had one around the whole page. It still gives the same 21 blocks.
2. **Paragraphs ran together in PDFs.** Lines were joined unless the gap was larger than a line height, which merged numbered clauses. A line now also starts a new paragraph when it sits clearly further down than the page's usual line spacing.
3. **A rating grid became a text column.** New prompt rule: rows down the side and a scale across the top become one dropdown per row.
4. **A start date could not be in the past**, though the onboarding form is returned after the start date. The prompt now limits a date to the future only when the document makes that clear.
5. **Numbered blank rows (1, 2, 3, 4) became a fixed table, and a sign-off grid got read-only signature columns** that nobody could sign. The model ignored prompt rules for these, so `Ai/TableShapes.cs` fixes them after the AI step: numbered rows become a repeating table, and a table with a Signature column becomes name, signature and date fields for each row (rows marked "if ..." are optional).
6. **The API accepted answers that are not options**, such as "robot" for gender, and never checked table cells. `FormValidator` now checks choices against the options and each table row's required, number, date and dropdown cells.

### Research and what came from it

I read up on form-filling and form-builder practice: Baymard and NN/g on inline errors, the GOV.UK Design System's error summary and validation pattern, and how Adobe AEM Forms, FormAssembly and PlatoForms handle importing a PDF (all of them keep a review step and say plainly that detection can be wrong). Most of it the app already did: errors under each field after leaving it, answers kept after an error, "Optional" instead of asterisks, the review screen next to the original. Three gaps were worth closing:

- **Error summary.** A failed submit now shows a box at the top listing each problem as a link that jumps to its field, and focus moves to it so screen readers read it out. Before, it showed only a count.
- **Answers kept while filling in.** A live form saves answers in the browser as they are typed and brings them back after a refresh, with a "Start again" link. They are cleared once the form is sent.
- **Progress.** The bar at the bottom shows how many required answers are given.

And on the review screen:

- **Checked sections.** Each section of a form made from a document has a "Mark checked" button, the top bar counts them, and publishing with unchecked sections asks first. The marks are a note for the reviewer, kept in their browser.

### Check it

- 102 backend tests pass (13 new: drawn-grid tables, wrapped cells, text under a table, paragraph spacing, table shapes, options and table cells in submissions).
- All six documents rerun on the local API: the survey's rating grid is one dropdown per row, the purchase order's order lines are a repeating table and its approvals are name, signature and date fields, the start date has no lower limit, and the other three forms are unchanged.
- In the browser: submitting an empty form showed the summary with focus on it, a summary link moved focus to its field, a typed answer came back after a reload with "1 of 3" progress, "Start again" cleared it, and "Mark checked" updated the counter.
- `next build` and lint pass.

### Deployed and rechecked on the live site

- Render picked up `927f2b8` within a minute. Vercel did not: GitHub showed no Vercel status for the commit at all. I started it by hand from Vercel (Deployments, Create Deployment, `main`), and it was live seconds later. If a push doesn't show up in Vercel, that is the way to start it.
- All six documents rerun on the live API: the rating grid is one dropdown per row, the order lines are a repeating table, the approvals are name, signature and date fields, the start date has no lower limit, and the three bad files are still refused.
- The submission checks on the live onboarding form all pass now, including "robot" for gender being refused.
- On the live site: the empty-submit summary listed 16 linked problems with focus on it, progress read "0 of 16", the editor showed "0 of 8 sections checked", and Publish on a draft with 6 unchecked sections asked first.
- A browser tab left open from before the deploy kept showing the editor's loading placeholder; a fresh tab loaded at once. Old pages and new code don't mix, so after a deploy a reload is needed.

## Step 29: Demo script, dates from the AI, telling the panels apart, and form JSON

Kushagra, looking at the editor in dark mode: the document and the form looked the same, Preview should open in a new tab, and since a form is JSON it should be possible to take the JSON out and to duplicate a form.

- `docs/DEMO_SCRIPT.md`: a 3 to 5 minute walk through the DAPA protocol on the live site, with what to do before recording.
- The old DAPA form had `maxDate: "2026-12-07"` on its sign-off dates: the model wrote the day it ran where it meant today, so the form would refuse every later date. `Ai/DateLimits.cs` runs after the AI step and turns a date limit within a day of the run date into "today", and removes date limits from fields that aren't dates. 6 new tests, 108 in all.
- Two new colour tokens, `--desk` and `--paper`. The document panel is a warm desk with the document on paper; the form panel stays on the plain ground with its cards. Each panel has a thin header: "Original document", the file name and Open file; "Form" with the number of sections and questions.
- Preview opens in a new tab. The tab opens straight away (a tab opened after waiting for the save would be blocked as a popup) and is sent to the form once the edits are saved. If the browser blocks it anyway, the preview opens in the same tab.
- A "More" menu next to Preview: Duplicate form, Download JSON, Copy JSON. The Forms list has Duplicate and Download JSON on each row, and an Import JSON button that takes a definition (or a whole form as the API returns it) and opens it as a new draft. All of this uses the existing endpoints: a copy is a new form made from the same definition and linked to the same document.
- Checked in the browser on the local API: both panels in light and dark, the menu, Duplicate (opened "(copy)" with the document still linked), and Import (opened the new draft). The two test forms were deleted afterwards.

## Step 30: A new palette

Kushagra didn't like the olive desk in dark mode and asked for the best light and dark palettes to choose from. I showed four on a mock of the editor, in both themes, taken from design systems products already use: Zinc (Vercel Geist, shadcn/ui), Slate and indigo (Linear on Radix Slate), Sand (Notion, Radix Sand) and Primer blue (GitHub). He chose Primer blue.

- Only the values in `globals.css` changed; every component reads the tokens, so nothing else needed touching. The primary is blue (`#0969DA` light, `#1F6FEB` dark) and so are the focus ring and selected controls. The greys are Primer's cool neutrals.
- The document panel: light mode puts white paper on a pale grey desk; dark mode recesses the desk to near-black (`#010409`) with the paper at the form cards' colour, so the form panel sits forward.
- Checked in the browser: the editor in light and dark, the dashboard, and the fill-in page. DESIGN.md's palette table is updated.

## Step 31: Calculated fields, and folding sections

Kushagra, on the quarterly review form: the Variance (%) column should fill itself in, the AI should spot fields like that, a field should be able to take a formula (age from date of birth), and sections and the whole form need expand and collapse.

- A number field or a number column can have a `formula` (added to both schema files and the AI's JSON schema). The language is small on purpose: field ids (in a table, the row's other columns), `+ - * /`, brackets, and `today()`, `years`, `months`, `days`, `round`, `min`, `max`, `abs`, `sum(table.column)`. Dates subtract to days. A missing answer or a division by zero gives a blank; results round to 2 decimals.
- It exists twice with the same rules: `api/Domain/Formula.cs` and `web/src/lib/formula.ts`. The browser works answers out as people type and shows them read-only, marked "Calculated". On submit the server works them out again and keeps its own result, so a calculated answer can't be typed over through the API. Calculated fields are never required.
- The editor checks formulas as you type (unknown names, unclosed brackets, a formula that depends on itself), and so does the server before publishing. Number fields and number columns get a "Work it out from other answers" switch with the formula box and the names you can click to insert.
- The prompt has a section on calculated fields with examples. On its own the model still left them out, and it dropped the purchase order's "Line total" column, so `Ai/Calculations.cs` runs after the AI step, like the table fixes, and only where no formula was set: variance next to target and actual, a line total next to quantity and price, an order total over the line totals (less a discount %, plus VAT % when those fields are there), and age next to a date of birth.
- Rerun on the local API: the quarterly review's Variance (%) became `round((actual - target) / target * 100, 1)`, and the purchase order got line totals, a subtotal and a total with discount and VAT. In the browser, Target 100 and Actual 24 showed -76 straight away.
- The fill-in form folds: each section header is a button with "N of M answered", plus "Collapse all sections". A folded section stays in the page, so its answers are kept and checked, and a failed submit opens any folded section with a problem in it. The editor has "Collapse all" / "Expand all" too, and a section opens again when something in it is selected.
- 120 backend tests pass (12 new). `dotnet watch` in the API container didn't pick up the new files; `docker compose restart api` did.

## Step 32: Buttons that answer every click

Kushagra asked for 14 button patterns, used only where they help, after approving the list. A web app on Framer Motion has no haptics or Liquid Glass, and nothing here is liked, paid for or booked, so hold-to-fill, slide-to-confirm, heart pop, plus menu, glass and haptics were left out, and grow-to-screen waits until after the deadline. What was built, in `components/ui/action.tsx`:

- `ActionButton`: spinner while working (and no second click), then a tick and a word ("Published", "Saved") for 1.2 s, or a shake when it fails. Used for Publish and "Save as vN". Publish shows its tick before changing page; when sections aren't checked it hands over to the confirm dialog with no tick.
- `useShake`: the submit button shakes on a failed submit or a server error, and Import JSON shakes on a bad file. The error summary and toasts say why.
- `useCopied` / `CopyButton`: Copy JSON in the editor menu turns into "Copied" in place; published forms get a "Copy link" button that turns into "Link copied".
- `WhyDisabled`: a greyed-out button says why, on hover and keyboard focus and to screen readers: Publish ("Fix 2 problems first", "Already published"), Undo and Redo ("Nothing to undo yet"), and Analyse when a document has no text.
- `undoToast`: deleting a field or section in the editor, and removing a row in a form, shows a toast with Undo that puts it back where it was, even after other edits.
- The Forms list's Duplicate and Download JSON show a spinner, then a tick. Duplicate in the editor menu shows "Duplicating…" in a toast that turns into the result.
- Switches move with a light spring (a CSS `linear()` curve), and the Mark checked tick pops.
- Analysing a document: a bar measures time against a typical 45 s run and stops short of the end (the server doesn't report progress, so it doesn't pretend to), with a note after a minute. The panel used to re-announce the seconds to screen readers twice a second; now only the step changes are announced.
- Every state has a screen-reader announcement, and reduced motion keeps the state changes but drops the shake, pop and spring.
- Found while testing: three quick clicks on Duplicate made two copies, because the guard read React state, which hadn't re-rendered between clicks. Both `ActionButton` and the row actions now guard with a ref; three clicks make one copy.
- Checked in the browser on the local API: Copy JSON, delete a field and Undo (back in the same place), Publish through the dialog and with a tick, Copy link, a removed order line coming back with its values and line total, the empty-submit summary, and Duplicate under fast clicks.


## Step 33: Push and live recheck (8 Dec 2026)

Pushed the five commits from steps 28 to 32. Vercel picked up the new build within a minute without a manual deployment. Render took about a minute more; the live `/api/forms/validate` now rejects a formula that names a field that doesn't exist.

Checked on the live site in a fresh tab:

- The Primer palette, and the Duplicate and Download JSON row actions plus Import JSON on the Forms list.
- The editor's document and form panels with their headers, Collapse all, Mark checked, and the More menu (Duplicate form, Download JSON, Copy JSON).
- "Analyse again" on the quarterly review showed the new progress bar and finished in about 50 s. The live AI gave the KPI table's Variance (%) column the formula `round((actual - target) / target * 100, 1)`.
- Preview opened in a new tab. A target of 500 and an actual of 540 showed a variance of 8 in the read-only calculated cell.

The fresh analysis added one more draft form on live (the list now has 13). Three unanalysed copies of `Penspace_Mobile_Release_Readiness_Review.pdf` from 7 Dec are also on the Documents page; they weren't uploaded in this session.

## Step 34: Calculated as its own type, ready-made formulas, drag everywhere (8 Dec 2026)

Kushagra pointed out that a Number question carried a "Work it out from other answers" switch with a raw formula box, which is confusing: a number box should take only typed numbers, and a calculated answer should be something you choose and build without knowing the formula language.

- Calculated is now its own entry in the answer type list for questions and table columns, and a Calculated button sits under Add question. Number no longer offers a formula. The stored form is unchanged (a number with a formula), so the API, the AI prompt, the validator and the renderer need nothing new.
- `lib/formula-recipes.ts` has twelve ready-made calculations: add up, subtract, multiply, divide, average, change in %, percentage of, total of a table column, age from a date of birth, years or days between two dates, and days since a date. Each builds a formula from the answers picked, with optional rounding, and `read()` recognises a formula one of them (or the AI) wrote, so the AI's `round((actual - target) / target * 100, 1)` opens as "Change in %" with Target and Actual picked and 1 decimal place.
- `formula-builder.tsx` shows: what to work out, a list per answer it needs (in a table, the row's columns come first, marked "this row"), toggle chips for add up and average, the rounding, and the formula it made with "Edit it yourself" for anything else. "Change in %" and "Age" guess their answers from the labels (target/actual, date of birth).
- Dragging: sections, table columns and choices can now be dragged by a grip, like questions already could (`sortable.tsx`). A question's menu has "Move to section". The arrow buttons and Move up / Move down stay for anyone not using a mouse.
- Checked on the local API: the variance column read back as Change in %; switching to Subtract and picking Actual and Target gave `actual - target`; switching back guessed Target and Actual; a question changed to Calculated with Add up saved `forecast_revenue_next_q + year` with no issues; a Calculated question added from the presets moved to Sign-off; a column and a whole section moved by mouse drag. Every recipe round-trips through `read()` with and without rounding. Type-check, lint and build pass. The test edits were undone.

## Step 35: Turn questions off, required asterisks, placeholders and error messages in view (8 Dec 2026)

Kushagra asked for three more editor controls: turning any question on and off, a clear mark on required questions, and a placeholder setting. Then he asked for every error message to be customisable.

- Turning off: a question's menu has Turn off / Turn on, and its settings have a "Show in the form" switch. A turned-off question stays in the editor, greyed and struck through with an "Off" tag, but the form doesn't show or ask it. A section with every question off is hidden. `disabled` is on `FormField` in both schemas, and only written when it is on. The server drops answers to turned-off questions and checks the submission against `FormDefinition.WithoutDisabled()`, which the renderer mirrors with `withoutDisabled()`. The editor reports a calculation that uses a turned-off question, since its answer would always be blank.
- Required: the form shows a red asterisk after each required question and table column (screen readers hear "required"), with "Questions marked * must be answered" above the first section. It used to mark only the optional ones. The editor rows show the same asterisk.
- Placeholder: the box moved out of More settings and sits under Help text, labelled Placeholder.
- Error messages: every question that can be wrong has an Error messages box with two inputs. "When it is left empty" (new `requiredMessage` on the field) and "When the answer is not accepted" (the existing `validation.message`, which now also covers the email, number and date format checks). Each box shows in grey the message used when it is left empty. The browser and the server use the same messages.
- Auth: not added. The brief's decision stands: no login for the assignment, with OIDC sign-in, per-team access and an audit log named as next steps in the README.
- Checked on the local API: Prepared by turned off disappeared from the preview and stayed off after a reload; the custom message "Tell us which business unit this review is for." headed the error summary; asterisks, the key line and the placeholder showed. 127 API tests pass (7 new); type-check, lint and build pass. The local test form was put back as it was.

## Step 36: Sign-in, owners, sharing and access rules (8 Dec 2026)

Kushagra read the assignment again: its one unbuilt line was "Ensure document confidentiality and appropriate access permissions". He chose Neon Auth (managed Better Auth) over writing Google sign-in by hand, with Google offered as well, because the reviewer must always be able to get in (a new Google app starts in testing mode, open only to listed accounts) and because less hand-written security code means less to get wrong before Thursday.

API:

- Every endpoint now needs a bearer token unless it is marked `[AllowAnonymous]` (a fallback policy, so a forgotten attribute locks an endpoint). Open: reading a published form, sending answers and the sample.
- Tokens come from the web app's `/api/token`: HS256, 5 minutes, issuer `doc-to-form-web`, audience `doc-to-form-api`, claims `sub`, `email`, `name`. `AuthOptions.ValidationParameters()` holds the rules (HS256 only, 30 s clock skew) and refuses a key under 32 bytes.
- `Auth/Access.cs` holds every permission rule. Owner: everything. Editor: edit, regenerate, publish, see answers. Viewer: look and see answers. No access: 404, never 403, so ids can't be probed. Documents are visible to their owner and to anyone with a role on a form made from them.
- Fill access per form: Anyone (the default, so existing links keep working), SignedIn, or Shared. A published form that needs sign-in answers 401 with "Sign in to fill in this form"; one shared with specific people answers 403 and names the signed-in email.
- Sharing by email with Editor or Viewer roles, an activity log (`audit_events`: uploads, analyses, publishing, new versions, sharing, deletes), `SubmittedBy` on answers, and a limit of 20 submissions a minute per address behind forwarded headers.
- Original files open through signed links (`/file-link`, HMAC with a key derived from the signing key, 10 minutes, tied to the document and to view or download), because an `<iframe>` can't send a header.
- Existing data: the first sign-in by `Auth__ExistingDataOwner` takes over every document and form without an owner.
- Migration `AddAccessControl` (existing forms get FillAccess `Anyone`). `AccessTests` (16 tests): tokens with the wrong audience, issuer, key, algorithm or expiry are refused; file links fail after expiry, for another document, for download instead of view, with a stretched expiry or one changed character; the fill access table; no filling in of drafts. 143 tests pass.

Neon:

- Installed the Neon agent skills (neon, neon-auth, neon-postgres) into `.claude/skills` and the Neon MCP server into `.mcp.json` (OAuth, no key in the file). The existing skills in `skills-lock.json` are unchanged.
- `neon link` to project dry-grass-17688298, branch production, then `neon deploy` with `auth: true` in `web/neon.ts`. The plan showed one change, "+ Neon Auth".
- Email and password now require a confirmed address (6-digit code by email, sent on sign-up and on a sign-in attempt). This matters because sharing and the existing-data takeover go by email: without it, anyone could sign up as someone else's address. `/api/token` also refuses unconfirmed addresses.
- Trusted domain added: `https://doctoform-eight.vercel.app`. Google uses Neon's shared development keys for now.

Web:

- `lib/auth/server.ts` and `client.ts` (Neon's SDK), `/api/auth/[...path]` passes sign-in requests to Neon, `/api/token` issues API tokens.
- `proxy.ts` (Next 16's middleware) uses Neon's guard on every page so a Google sign-in can finish, sends signed-out people to `/auth/sign-in?next=...`, and leaves the landing page and `/forms/<id>` open.
- `/auth/sign-in`: Sign in or Create account, Continue with Google, the 6-digit code screen with Send a new code, and Forgot password (code, then a new password). The Neon SDK renames server errors (`EMAIL_NOT_VERIFIED` arrives as `email_not_confirmed`, a wrong code as the message "Invalid OTP"), so the page matches both codes and messages.
- `api.ts` fetches and caches the token in memory, adds it to every call and to the upload, retries once on 401, and gets signed links for the document preview, Download and Open file.
- The sidebar shows who is signed in with Sign out. The editor has Share (fill access, people and roles, recent activity). Viewers opening the editor are told they can view but not edit. The forms list shows a role badge on shared forms and hides Edit and Delete where they aren't allowed. The fill page explains a 401 or 403 instead of "Form not found". Queries no longer retry 4xx answers.

Checked locally:

- Without a token the API answers 401, and with a bad token 401. With a token, `/api/me` returns the caller.
- The existing-data owner's first call took over the 30 forms and 16 documents. A second user saw an empty list, and got 404 when publishing the first user's form.
- `/dashboard` and `/forms` redirect to `/auth/sign-in?next=...`, a form's fill page stays open, and `/api/token` answers 401 without a session.
- A test account (`doctoform.qa1@example.com`) signed up through the page and was moved to the code screen. A wrong password gave the mismatch message, signing in before confirming went to the code screen, and a wrong code gave "That code isn't right". Continue with Google reached Google's account page through Neon's callback.

Not checked yet:

- The emailed code itself, because the test address has no inbox and the database stores only a hash of the code.
- A full signed-in session in the browser, and so the sharing dialog and role views against real sessions.
- The share and fill-access API calls with two real accounts. The scripted version was stopped by the permission check because it changes data.
- The deploy to Vercel and Render, which needs the new environment variables there.

## Step 37: Sign-in pushed and checked live (8 Dec 2026)

Kushagra set `Auth__SigningKey` and `Auth__ExistingDataOwner` on Render and `API_TOKEN_SECRET`, `NEON_AUTH_BASE_URL` and `NEON_AUTH_COOKIE_SECRET` on Vercel, then the five unpushed commits went out (0b34e9a to 1651a51).

- The first Render deploy never went live: every request, `/health` included, failed with "Auth:SigningKey must be set and at least 32 characters long", so the health check kept failing and Render kept the old version serving. The saved value was empty or short. A new 64-character key from `RandomNumberGenerator`, set on both Render and Vercel, fixed it.
- Signed out on live: `/api/me`, `/api/forms` and `/api/documents` answer 401, also with a made-up token; `/health` and the sample answer 200; `/dashboard` and `/forms` redirect to `/auth/sign-in?next=...`.
- Signed in (Kushagra's Gmail account, the existing-data owner): the web app's token was accepted, so the two secrets match. `/api/me` named the account, and all 15 forms and 17 documents came back with the role owner. A signed file link opened the original Word file.
- The published DAPA-HFpEF form opens without signing in, as role "filler", without its document id and with fill access Anyone. Its fill page loads. A file request without a signed link answers 404.

## Step 38: A bad signing key stops the API at startup (8 Dec 2026)

After Step 37's failed deploy, the API now checks `Auth:SigningKey` before it starts serving. A missing or short key ends startup with "Auth:SigningKey must be set and at least 32 characters long", so Render marks the deploy failed within seconds and shows that line, instead of failing every request for 15 minutes of health checks. `dotnet ef` runs `Program.cs` too, without the key, so the check is skipped at design time (`EF.IsDesignTime`). Checked: a container started with a short key exits with that message; `dotnet ef migrations has-pending-model-changes` still works without a key; 143 tests pass; the local API starts.

## Step 39: A privacy page, for publishing Google sign-in (8 Dec 2026)

Kushagra created his own Google OAuth client so Google's screen names Doc-to-Form instead of Neon. Google kept "Publish app" greyed out: an app open to every Google account needs a privacy policy link, and the app had none. `/privacy` now says what is stored (account, documents, forms, answers, the activity log), who can see it, who handles it (Neon and Render in Singapore, Vercel, OpenAI when a document is analysed, Google for its sign-in), that the only cookie is the session one, and how to remove data. It is open without sign-in (`proxy.ts`), linked from the landing page footer and under the sign-in form. It names no personal email; account removal goes through the GitHub repository's issues.

## Step 40: Clearer wording in the share dialog (8 Dec 2026)

Testing sharing, Kushagra read "People with access" under "Anyone with the link" as a contradiction: if anyone can fill it in, why add emails? They are two different things. The first setting is about respondents, the second is about teammates who edit the form or read its answers. The second heading now says "Who can edit it or see answers", with a line saying it is separate from who fills it in. The activity list also showed the stored setting names ("set who can fill it in to SignedIn"); it now uses the menu's words ("anyone signed in"). Checked: typecheck and lint pass.

## Step 41: Viewers lose the editor, and a full landing page (8 Dec 2026)

Testing sharing, Kushagra changed his second account from Editor to Viewer and the viewer side didn't behave. The API was already right: saving, publishing and regenerating answer 403 for a viewer. The page wasn't: an editor already open kept showing the editor, because the form (and its role) was only asked for once. Now the form is asked for again when the tab comes back into focus, and a save that gets 403 or 404 asks again too, so the page switches to "You can view this form but not edit it" (or "not found" when the share was removed).

The landing page was a single screen with Upload and Open dashboard, which sent signed-out visitors straight to sign-in without saying so. It now works like a product site: a top bar with links to its sections, Sign in and Get started (Open dashboard once signed in, read from the Neon session in `landing-auth.tsx`); the hero with Get started and See how it works; what it reads; How it works; six features; security and sharing; who it's for; questions; a closing Get started band; and a footer with product links, privacy and the source code. Get started opens sign-up and then the upload page. Checked: typecheck and lint pass; the page looked right at 1280 px and on a 375 px phone in dark mode.

## Step 42: The share dialog saves once, with a Save button (8 Dec 2026)

Every change in the share dialog went to the server the moment it was made: each pick in "Who can fill it in", each role change, each removal. Trying the settings out filled the activity log with three entries in a row, and a half-finished change reached people straight away. Kushagra asked for a Save button instead. The dialog now holds changes until **Save changes** (Cancel or closing drops them). There is no separate Add button: typing an email and pressing Enter puts it in the list marked "new", and an email typed but not added yet is included by Save. Save checks the address and refuses the owner's own email. On save it sends only what changed: fill access, then removals, then new people and role changes. If one call fails it shows the error and reloads what the server has. Viewers and editors still see the settings read-only, with no Save. Checked: typecheck and lint pass. Not tried in a browser: local sign-in needs Kushagra's password.

## Step 43: Copy link, share from the list, sortable lists, easier regex (8 Dec 2026)

Four things Kushagra asked for after trying sharing:

- **Copy link.** The share dialog shows the form's fill-in address under "Who can fill it in", with a Copy link button that turns into "Copied".
- **Share from the forms list.** Each row has a Share button that opens the same dialog. `ShareDialog` is now its own component; the editor's Share button and the list both use it. Viewers and editors see it read-only, with the link.
- **Sorting.** Clicking a column header sorts the forms and documents lists: name, status, fields, updated (forms); name, status, size, uploaded (documents). Once for A to Z or newest first, again to reverse, a third time back to the default. Headers say their order to screen readers (`aria-sort`). Phones have no headers, so they get a "Sort by" menu next to search. Dragging rows into a custom order was considered and left out: the order would have to be stored per person, and sorting answers "find the form I want" better.
- **Regular expressions.** They already worked (Format, then Custom pattern, on Text and Phone; the browser and the server both check them) but were hard to find. The option now says "Custom (regular expression)", is offered on Long text and Email too, says straight away when the pattern is invalid, and has a "Try an answer" box that shows Accepted or Refused. The server needed no change: it already applies a pattern to any text answer.

Checked: typecheck, lint and `next build` pass. Not tried in a browser: local sign-in needs Kushagra's password.

## Step 44: Only the owner sees Share (8 Dec 2026)

An editor saw the Share button on a form shared with them, in the list and in the editor. The dialog was read-only for them, but a button that does nothing useful shouldn't be there. Share now shows only for the form's owner, in both places. The API already refused sharing changes from anyone else (403). Checked: typecheck and lint pass.

## Step 45: Build a form without a document (8 Dec 2026)

Every form used to start from an upload (or an imported or duplicated JSON). Kushagra asked for a form builder in the sidebar. A second builder would have meant a second set of controls to keep in step with the first, so this opens the editor that already exists. The sidebar has **Build a form** under Upload document (secondary style), and the Go to and search menus list it too. `/forms/new` asks for a name and creates the form only when "Start building" is pressed, so visiting the page leaves no empty drafts. The form starts with one empty section and no document, so the editor shows only the form side, as it does for imported forms. The proxy and the API client treated any `/forms/<x>` as the public fill page, so `/forms/new` is excluded from that pattern: it needs sign-in like the rest of the workspace. Checked: typecheck and lint pass; against the local API a form with one empty section is created as a draft owned by the caller, with the issue "The form has no input fields" until a field is added. Not tried in a browser: local sign-in needs Kushagra's password.

## Step 46: Answers copied from the document no longer reach everyone unasked (8 Dec 2026)

Kushagra noticed that a published form showed everyone the values from the document it was made from. The cause was the prompt: "when the document states a value, put it in defaultValue", and "put the marked value [of a ticked box] in defaultValue". A default is part of the form, so everyone who opens the link sees it filled in. For a study constant (protocol ID, sponsor) that helps. For a filled-in copy of a document it hands one person's answers to everyone: in the local copy of the DAPA-HFpEF synopsis form, 24 questions were prefilled, among them the investigator's name and sign-off date and the medical monitor's.

Three changes:
- **Prompt.** defaultValue is now only for values that are the same for everyone filling the form in and that the document states as fixed (protocol or form number, sponsor, study title, version). Names, initials, dates, ages, contact details, participant or employee IDs, measurements, amounts, free text and ticked choices stay empty, and the prompt says a document may be someone's filled-in copy. Ticked boxes no longer become defaults.
- **Editor.** A prefilled question has a "Prefilled" label in the outline, and when opened, a note saying what everyone will see with a Clear button. The Default answer box says the same.
- **Publishing.** If any question starts with an answer, Publish first lists them with their values and offers "Clear them and publish", "Publish with them" or Cancel. This also catches forms made before the prompt change: opening one and publishing again shows the list.

Checked: typecheck, lint and 143 API tests pass. The prompt change is not tried against the live model yet (it takes a new analysis). Not tried in a browser: local sign-in needs Kushagra's password.

## Step 47: Final audit: breaking the answers, trimming responses, headers, Responses page (8 Dec 2026)

Kushagra asked for a full audit from his account on the live site: every validation, security, what the network tab shows, responsive layout, and clean-up.

**What held up.** Signed out, every private endpoint answers 401 (lists, a draft by id, submissions, sharing, activity, `/api/me`, the OpenAPI document); a token with `alg: none` is refused; a file link without a valid signature is 404; another website gets no CORS headers; a form that needs sign-in answers 401 before anything else. No secret or key is in the code or anywhere in the git history (searched for OpenAI, Neon, Google and AWS key shapes and connection strings with passwords). In the browser, the draft preview caught a blank required name, a date of birth in the future, a fractional age, a bad email, a lowercase National Insurance number against its pattern, 20% against a 3-15% range, 4.5 hours against whole hours 8-40 and a start date in the past.

**What was broken, and fixed:**
- *Any kind of answer was accepted.* The API checked rules only when the answer was already the right kind: `"abc"` for a number, an object for a name, `"yes"` for a checkbox, a number for a date all passed and were stored. Each question now takes only its own kind of answer.
- *Ticking the same item twice counted twice*, so `["a","a"]` met "all must be met" on a two-item checklist. Duplicates are refused.
- *Anything else sent was stored.* Extra keys and extra table columns went into the database from a public endpoint. Only the form's own questions and columns are kept.
- *No size limits.* Answers are now at most 20,000 characters (checked in the browser too), a table at most 200 rows, a submission request 2 MB, a form definition 4 MB. A signature must be a PNG drawing or a typed name.
- *A blank row met "add at least one row"* in a required repeating table, in the browser and on the server. Empty rows are dropped and don't count.
- *A required phone number accepted "12".* Phone questions without their own format need 7 to 15 digits, in the browser and on the server.
- *The public form response said more than the fill page needs:* the owner's email address, the AI model, the source document's block ids and questions turned off in the editor (with their labels and defaults). Someone who may only fill a form in now gets none of these (`FormDefinition.ForFilling`). Submitting no longer echoes the answers back, only the new id.
- *AI calls had no limit.* Any signed-up account could run analysis and section rewrites without end, each one paid for. Now 15 per account per 10 minutes, and uploads 30.
- *No security headers.* The API sends `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `default-src 'none'; frame-ancestors 'none'; sandbox` with `X-Frame-Options: DENY`, except the original file, which only the web app's origins may frame (Chrome refuses to show a PDF in a sandbox). The web app sends `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, a referrer policy and a permissions policy that turns off camera, microphone, location and payment.
- *Messages ended in "?."* when a question ended with a question mark ("Choose an option for Do you hold a valid right-to-work document?."). The label loses its end mark inside a sentence.
- *The forms list ran 12 px off a 360 px phone:* a long source file name didn't wrap, and with seven actions per row the name had no room. On phones the actions now sit on their own row under the details.
- *Nowhere to see answers.* The share dialog and the landing page promised editors and viewers could see a form's answers, and the API had the endpoint, but no page showed them. `/forms/<id>/responses` lists them newest first with who sent each and the version, choices shown by label, tables flattened, signatures as "Signed", and a CSV download that guards against spreadsheet formula injection. It is linked from each form row and from the editor.

**Responsive.** Every page (home, dashboard, documents, forms, build a form, upload, fill, editor, privacy, sign-in) was loaded at 360, 768, 1024 and 1440 px wide and checked for anything wider than the screen; the forms list was the only one.

**Clean-up.** `api/DocToForm.Api.http` is gone: its sample requests had no sign-in token, so every one now answers 401. A leftover template comment in `next.config.ts` is gone. No unused source files or packages were found, and no `TODO`, `console.log` or commented-out code.

Checked: 159 API tests (16 new), typecheck, lint and `next build` pass. The live checks above ran against the version before these fixes; the fixes themselves are tested locally and go live with this push.

## Step 48: The AI no longer copies one person's answers into defaults (8 Dec 2026)

Analysing the DAPA protocol again after Step 46 still gave the sign-off questions defaults: the PI and medical monitor names and "2026-12-02" as both signature dates, copied from the signed table at the end of the document. The prompt says never to, but on a copy someone already filled in the model does it anyway. The publish check (Step 46) caught them, so nothing reached a filler unasked, but a rule in the prompt is not enough.

`PersonalDefaults.Clear` now runs on the AI output, for a whole analysis and for a rewritten section. It removes the default from dates, email and phone fields, choices, checkboxes and signatures, and from every question in a section that has a signature field. Text and number questions elsewhere keep theirs, so study facts such as the protocol number, sponsor and title still start filled in. Defaults the owner sets in the editor are not touched.

Checked: 168 API tests (9 new) pass.

## Step 49: Repository clean-up (8 Dec 2026)

Removed what the app and its setup don't use:
- `GET /api/forms/sample`, its form file `api/Samples/dapa-hfpef.form.json` and the client call. Nothing in the web app called it any more, and it was one of the endpoints open without sign-in.
- `docs/DEMO_SCRIPT.md` (no demo video is planned) and `docs/UX_CHECKLIST.md` (its rules are in DESIGN.md and the code).
- `CLAUDE.md`, `web/AGENTS.md` and `.claude/launch.json` are local Claude Code files. They stay on this laptop and are now in `.gitignore`, with `.mcp.json` and the rest of `.claude/`.

Kept on purpose: both `.env.example` files (the README's setup copies them, and they list every setting without values), the Google verification file in `web/public/` (Google checks it for the sign-in branding), `render.yaml`, `web/vercel.json` (the keep-alive cron) and `DESIGN.md`.

Checked: 168 API tests, typecheck and lint pass.

## Step 50: Fixes from the presentation dry run (8 Dec 2026)

A full run on the DAPA protocol worked end to end. It also turned up these problems:
- *The analysis screen promised 20 to 60 seconds; the DAPA run took about 90.* It now says up to 2 minutes for a long document. The steps and the bar are timed against 90 s, and the "longer than usual" note appears after 2 minutes.
- *Ticking 1 of 6 "all must be met" criteria moved the progress bar*, though Submit needs all 6. A question now counts as answered only when it meets its rule: a checklist once every item is ticked (or nothing, for "none may apply"), checkboxes once the minimum is ticked, a table once a cell is filled in (`isAnswered` in `build-zod.ts`).
- *The visit schedule said "mark which procedures" but its cells can't be clicked.* It is copied from the document, so the form now labels it "For reference, from the document", leaves it out of the counts, and the API stops requiring a table with nothing to fill in. The prompt asks for a description that says what such a table shows, never one asking the user to mark it.
- *Nowhere obvious to see the answers after sending one.* The form page has a Responses button for owners, editors and viewers, and after a response is sent they get "See all responses".
- *The form description was cut off in the editor* (a fixed two-line box). It now grows to fit the text.

Checked: 169 API tests (1 new), typecheck, lint and `next build` pass.

## Step 51: Read-only questions (9 Dec 2026)

A question can now be shown in the form but locked: people see its answer and can't change it. Use it for a fixed value everyone should see, such as a site name or a protocol version.

- **Editor.** A "Read-only" switch next to Required and Show in the form. Turning it on makes the question not required and opens the Default answer box, which holds the locked value. Calculated fields show the switch on and greyed out, because a formula's answer is always locked. The outline marks these questions "Read-only". Read-only answers are left out of the "starts already answered" check before publishing, because the owner chose them on purpose.
- **Fill page.** The control sits inside a disabled `<fieldset>`, which locks inputs, choices and ticks without touching the form's state. The label says "Read-only". A draft saved in the browser can't override the locked value.
- **API.** `readOnly` is a new field setting in `FormSchema.cs` and `form-schema.ts`. On submit, `FormValidator.ReadOnlyAnswers` replaces whatever was sent with the default, in the shape of that kind of answer: text, number, ticked or not, list of choices. A request sent straight to the API can't change the answer either. Tables, repeating tables and signatures can't be read-only, because one default can't fill them; the normaliser turns the setting off for them and for calculated fields.

Checked: 177 API tests (8 new), typecheck, lint and `next build` pass.

## Step 52: Own tab icon (9 Dec 2026)

The browser tab still showed the Next.js logo from the starter template (`src/app/favicon.ico`). It is replaced by `src/app/icon.svg`: a page with two form lines and a tick on the app's primary blue. Next.js serves it as `/icon.svg` and adds the `<link rel="icon">` itself. There was no other Next.js or Vercel logo in the app.

## Step 53: Closing the gaps against the brief (9 Dec 2026)

A line-by-line check of `Assignment.docx` found four soft spots. Two are now fixed in code, two are explained.

**Rich text.** The "Rich text" control was a bigger plain text box. It is now an editor with bold, italic, bulleted and numbered lists (Tiptap 3, `components/renderer/rich-text-input.tsx`). Only those formats exist in it, so pasted headings, links or images arrive as plain paragraphs. The answer is stored as that small piece of HTML.
- The API cleans it on submit (`FormValidator.CleanHtml`): only `p`, `br`, `strong`, `em`, `ul`, `ol` and `li` survive, with no attributes, so a request sent straight to the API can't store a script or a link.
- "Required" and length rules count the words, not the tags, in the browser (`lib/rich-text.ts`) and on the server (`FormValidator.RichText`). An empty editor counts as no answer.
- The Responses page and the CSV show it as plain text with bullets.

**Scanned PDFs.** A PDF with almost no text for its pages (under 40 characters a page) is a scan. Up to 30 pages, the API sends the file to the model with a second strict schema (`FormJsonSchema.Blocks`), and the model writes the pages out as headings, paragraphs, list items and tables. `ScanBlocks.From` tidies and numbers them, and from there the document is like any other. The upload screen says a scan takes up to a minute; the privacy page and the FAQ say a scan goes to OpenAI at upload.

**Explained in the README.** The brief's "existing form designer" is this app's own editor, which opens AI drafts, published forms and empty forms alike. "Validate before saving": every save is checked and its problems listed, and publishing is refused until there are none.

Checked: 187 API tests (10 new), typecheck, lint and `next build` pass.

## Step 54: Moving off a retired model (14 Dec 2026)

OpenAI shut down `gpt-5-mini` on 11 Dec 2026, so every AI call on the live site failed with "The model gpt-5-mini has been deprecated" (seen as a 502 on "redo section"). OpenAI's deprecations page names `gpt-6.1-terra` as the replacement. Before switching, one request with exactly what the app sends (strict JSON schema, `reasoning_effort: low`, a PDF file part) was tried on `gpt-6.1-terra` and on the cheaper `gpt-6-luna`; both answered correctly in about 3 seconds. The default model is now `gpt-6.1-terra` in `appsettings.json`, `OpenAiOptions`, `render.yaml`, `docker-compose.yml` and `.env.example`. The model was already a setting, so no code changed.
