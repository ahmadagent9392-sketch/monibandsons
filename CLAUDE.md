@AGENTS.md

# Munzir and Sons: stock, billing, website, online orders

Stack: Next.js 16 (App Router, `src/`) · TypeScript strict · Tailwind 4 · Supabase (Postgres, Auth, Storage) · Vitest · pnpm.

## How we work (spec-driven)
- Work ONLY on the spec/task you are given (`docs/specs/NNN-*/`). Do not explore or edit unrelated areas.
- One feature per branch (`feat/NNN-name`). Do not start feature N+1 until N is merged and approved.
- Need a design change mid-task? Stop and propose an edit to the feature's `plan.md`; don't improvise.
- Missing business rule? Add it to "Open questions" in `docs/domain.md`. Never invent one.
- Domain vocabulary and invariants: `docs/domain.md`. Read it when a spec links to it.

## Architecture rules (non-negotiable)
- Route groups: `(admin)` staff · `(site)` public website · `(track)` order tracking.
- Stock is an append-only ledger (`stock_movements`). Never UPDATE a quantity.
- Money is integer paisa (`bigint`). No floats.
- Multi-table writes (invoice, order confirm, transfer) go through Postgres functions (RPC) in one transaction.
- RLS enabled on every table. Schema changes only as new files in `supabase/migrations/`; never edit an applied migration.
- Regenerate types after each migration: `pnpm db:types`. Validate external input with Zod.
- Secrets: only in `.env.local` (git-ignored). Never print or commit them. Never use `SUPABASE_SECRET_KEY` in client code.

## Safety
- NEVER connect to, push to or modify a production Supabase/Vercel project. Local or staging only.
- No `supabase db push`, `supabase link`, or `git push --force` unless the user explicitly asks.

## Commands
- `pnpm dev` · `pnpm build`
- `pnpm check` = typecheck + lint + test (run before every commit)
- `pnpm db:start` / `db:stop` / `db:reset` / `db:types` (need Docker)

## Definition of done (per task)
`pnpm check` passes, the task's "done when" line is met, `tasks.md` ticked. Report what was run and what was not verified.
