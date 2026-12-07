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
