# Developer setup

## Prerequisites
| Tool | Version used | Needed for | Status on the main dev machine (2026-10-16) |
|---|---|---|---|
| Node.js | 24.x | everything | installed (24.19.0) |
| pnpm | 9.15.9 (pinned in `package.json`) | install/scripts | installed |
| Git | any recent | version control | installed (2.55) |
| Supabase CLI | 2.121.0 (project devDependency, run via `pnpm exec supabase`) | link + push migrations to staging | installed via pnpm |
| Supabase staging project | free tier | database, auth, storage for development | **not created yet** (the owner creates it) |

There is **no Docker and no local database**. The app runs locally, and the database is the hosted staging project.

## First-time setup
```sh
pnpm install
cp .env.example .env.local      # fill in staging values; never commit
pnpm check                      # typecheck + lint + unit tests
pnpm dev                        # http://localhost:3000
```
Routes: `/` (public site), `/admin` (staff), `/track` (order tracking). All are placeholders for now.

## Environments
| Env | App | Database | Who touches it |
|---|---|---|---|
| local | `pnpm dev` on your machine | Supabase **staging** project | developer + Claude Code |
| staging | Vercel preview deploys | Supabase **staging** project (separate, created by the owner, free tier) | developer + Claude Code (limits below) |
| production | Vercel production | client-owned Supabase project | **owner only, manually. Never Claude Code.** |

Free-tier projects can **pause after inactivity**. If the app cannot connect, resume the project from the Supabase dashboard.

## Database workflow (Drizzle + Supabase CLI)
From feature 001 onward:
1. Edit tables, columns, enums and indexes in `src/db/schema/*.ts` (one file per area).
2. Run `pnpm db:generate` (`drizzle-kit generate`). Drizzle writes the SQL migration into `supabase/migrations/`.
3. Write RLS policies, RPC functions, triggers and seed data **by hand** as separate SQL migrations: `pnpm exec supabase migration new <name>`.
4. Apply them to staging with `pnpm exec supabase db push`.

**Never use `drizzle-kit push`.** Schema reaches staging only through `supabase db push`.

TypeScript types come from the Drizzle schema (`InferSelectModel` / `InferInsertModel`).

Note: `package.json` still lists `db:start`, `db:stop`, `db:reset` and `db:types` from the earlier Docker plan. **Do not use them.** Feature 001 replaces them with `db:generate`.

### Rules for Claude Code on staging
- The staging project ref is read from `STAGING_PROJECT_REF` in `.env.local`.
- Claude Code may run `pnpm exec supabase link` and `pnpm exec supabase db push`:
  - **only** against that ref
  - **only** when the owner explicitly asks in the current session
  - and must **ask once before the first push of every session**
- Never against any other project.

## RLS testing (against staging)
- RLS is verified **against staging, not locally**. There is no local database.
- These are Vitest integration tests. They sign in as seeded test users (`owner`, `branch_manager`, `cashier`, `online_staff`) and as an anonymous visitor. They assert allowed and denied access per table and per RPC.
- Every feature that adds a table or an RPC must include these tests in its `tasks.md`.
- Test users and test data live **only in staging**. Never in production.

## Secrets
- Real values live only in `.env.local` (local) and in the Vercel/Supabase dashboards.
- `.gitignore` ignores `.env*` except `.env.example`.
- Never print secrets in logs, terminal output or chat.
- `SUPABASE_SECRET_KEY` and the direct database connection string are server-only.

## CI
`.github/workflows/ci.yml` runs install → typecheck → lint → test → build on push/PR.
**It has not been run yet**: the repo has no GitHub remote.
CI runs **unit tests only**. RLS integration tests are **not** run in CI; the developer runs them locally against staging before merging any feature that adds a table or RPC.
