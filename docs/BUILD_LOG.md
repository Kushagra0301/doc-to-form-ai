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
