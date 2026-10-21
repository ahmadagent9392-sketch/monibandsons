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
Routes: `/` (public site) and `/track` (order tracking) are placeholders. `/admin` is the staff area: sign in at `/admin/login`; the owner manages branches and staff (feature 001).

Before the app works against a fresh staging project: apply the migrations (`supabase link` + `db push`, see below), run `pnpm db:seed:staging`, and **switch off public sign-ups** in the Supabase dashboard (Authentication). Enabling leaked-password protection there is also recommended.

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

The old Docker scripts (`db:start`, `db:stop`, `db:reset`, `db:types`) were removed in feature 001. Use `pnpm db:generate`.

`supabase/migrations/meta/` is Drizzle's snapshot folder. It must stay committed, and `supabase db push` ignores it (verified).

**Connecting from an IPv4-only network:** the direct host `db.<ref>.supabase.co` is IPv6-only and may not resolve (`ENOTFOUND`). `pnpm exec supabase link --project-ref <ref>` connects through the pooler instead, and `db push` then works. The seed script and the RLS tests use the HTTPS API, so they are not affected. `drizzle-kit generate` needs no connection at all.

### Staging test data
```sh
pnpm db:seed:staging    # idempotent: 2 branches + 5 test users (owner, manager, cashier, online, inactive)
```
- The users are `owner@`, `manager@`, `cashier@`, `online@` and `inactive@rls-test.example.com`, all with the password in `RLS_TEST_PASSWORD`.
- The script aborts unless `NEXT_PUBLIC_SUPABASE_URL` belongs to `STAGING_PROJECT_REF`. Staging only.

### Demo data (005, for the Milestone 1 demo)
```sh
pnpm db:seed:demo               # re-runnable: removes its own data, then adds it again
pnpm db:seed:demo -- --remove   # removes the demo data only
```
- Run `pnpm db:seed:staging` first (the owner test user makes today's sales).
- It adds 2 demo shops and a godown (codes `DEMOA`, `DEMOB`, `DEMOG`), 12 "Demo ..." products, opening stock, 14 days of past sales, 6 sales today and low-stock minimums. It uses its own branches, so the RLS tests and the e2e test are not affected.
- The past sales are written directly with back-dated times (`create_invoice` always uses "now"); today's go through `create_invoice`. Sign in as `owner@rls-test.example.com` to see them. The manager and cashier test users are linked to the RLS test shop only, so they do not see the demo branches.
- Same staging-only guard as above. Never run it against production.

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
- Run them with `pnpm test:rls` (needs `.env.local` and a seeded staging project). `pnpm test` and CI never run them.
- Tests live in `tests/rls/`; `helpers.ts` signs in as each role and refuses to run against anything but the staging ref.
- The suite also covers storage: `product_images.rls.test.ts` uploads to the `product-images` bucket (created by a migration, so a fresh project needs no manual bucket step) and `audit_log.rls.test.ts` removes the audit rows its test products create.
- Tests clean up after themselves. If one is interrupted, run `pnpm db:seed:staging` to restore the seed data.
- Test users and test data live **only in staging**. Never in production.

## Browser golden-path test (Playwright, against staging)
- `pnpm test:e2e` runs `e2e/pos-golden-path.spec.ts`: a seeded cashier signs in, sells one item, and sees the invoice, the 80 mm receipt and the A4 PDF. It starts `pnpm dev` itself (or reuses one already on port 3000), so `.env.local` must point at staging.
- It creates its own product and stock and removes them, and the invoice, afterwards. Run `pnpm db:seed:staging` first on a fresh project.
- It uses the Microsoft Edge that Windows already has, so there is nothing to download. Another browser: set `E2E_BROWSER_CHANNEL` (for example `chrome`), or `chromium` after `pnpm exec playwright install chromium`.
- Not part of `pnpm check` or CI.

Backups, restore, the weekly off-site copy and what to do when something breaks: `docs/operations.md`.

## Secrets
- Real values live only in `.env.local` (local) and in the Vercel/Supabase dashboards.
- `.gitignore` ignores `.env*` except `.env.example`.
- Never print secrets in logs, terminal output or chat.
- `SUPABASE_SECRET_KEY` and the direct database connection string are server-only.

## CI
`.github/workflows/ci.yml` runs install → typecheck → lint → test → build on push/PR.
**It has not been run yet**: the repo has no GitHub remote.
CI runs **unit tests only**. RLS integration tests are **not** run in CI; the developer runs them locally against staging before merging any feature that adds a table or RPC.
