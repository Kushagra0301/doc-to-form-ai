# Project instructions

Read `HANDOFF.md` first: it has the client, the job, the assignment, every decision made so far, what is verified and what isn't, and how Kushagra likes to work. Read `DESIGN.md` before any UI work.

- The API runs only in Docker on this laptop (Windows Smart App Control blocks `dotnet run`): `docker compose up` from the root.
- The frontend is Next.js 16.5 in `web/`. Read `web/AGENTS.md` and `web/node_modules/next/dist/docs/` before writing Next.js code.
- `api/Domain/FormSchema.cs` and `web/src/lib/form-schema.ts` describe the same form schema. Change both together.
- Do not run scripts or hooks from `.agents/skills/` (flagged by security scanners at install).
- Never commit `.env`, `web/.env.local`, `samples/` or any API key.
- Deadline: submit by Thursday 10 December 2026, aim for Wednesday.
