@AGENTS.md

# Munzir and Sons: stock, billing, website, online orders

Stack: Next.js 16 (App Router, `src/`) · TypeScript strict · Tailwind 4 · Supabase (Postgres, Auth, Storage, RLS) · Drizzle ORM · Vitest · pnpm · Vercel.
Scope: `docs/roadmap.md` (Plan 3 coverage + out-of-scope list). Don't build out-of-scope items.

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
- Drizzle owns tables/columns/enums/indexes in `src/db/schema/*.ts`. `pnpm db:generate` writes SQL into `supabase/migrations/`. Never `drizzle-kit push`.
- RLS policies, RPC functions, triggers and seeds are hand-written SQL migrations. RLS enabled on every table. Never edit an applied migration.
- Types come from the Drizzle schema (`InferSelectModel`/`InferInsertModel`). Validate external input with Zod.
- **Direct Drizzle/Postgres connections bypass RLS.**
  - Anything that depends on who is logged in uses the Supabase client with the user's session.
  - Drizzle only in server-only code (migrations, seeding, trusted server actions calling RPCs).
  - Every such server action checks the caller's role itself.
- Every new table or RPC gets RLS integration tests (Vitest against staging, as each test user + anonymous).
- Secrets: only in `.env.local` (git-ignored). Never print or commit them. `SUPABASE_SECRET_KEY` and DB URLs are server-only.

## Safety
- No Docker, no local DB. Database = Supabase STAGING project (ref in `STAGING_PROJECT_REF` in `.env.local`).
- `pnpm exec supabase link` / `db push`: only against `STAGING_PROJECT_REF`, only when the owner explicitly asks this session; ask once before the first push of each session.
- NEVER connect to, push to or modify production (client-owned). Never `git push --force`.

## Commands
- `pnpm dev` · `pnpm build`
- `pnpm check` = typecheck + lint + test (run before every commit)
- `pnpm db:generate` (drizzle-kit generate) · `pnpm db:seed:staging` (staging test users) · `pnpm test:rls` (RLS integration tests against staging; not part of `pnpm check`)

## Definition of done (per task)
`pnpm check` passes, the task's "done when" line is met, `tasks.md` ticked. Report what was run and what was not verified.
