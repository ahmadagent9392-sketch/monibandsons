# 001 plan: Auth, roles, branches

Status: **draft — awaiting owner approval**. Design changes during build: stop and propose an edit here.

## Packages (install in task 1)
- runtime: `drizzle-orm`, `postgres`, `@supabase/supabase-js`, `@supabase/ssr`, `zod`, `server-only`
- dev: `drizzle-kit`, `dotenv`, `tsx` (runs the seed script)
- shadcn/ui init (Tailwind 4) — only the components the pages need (button, input, label, select, table, card).

## Config / scripts
- `package.json`: remove `db:start`, `db:stop`, `db:reset`, `db:types`; add
  - `db:generate` = `drizzle-kit generate`
  - `db:seed:staging` = `tsx scripts/seed-staging.ts`
  - `test:rls` = `vitest run --config vitest.rls.config.mts`
- `vitest.config.mts`: exclude `tests/rls/**` so `pnpm test` / CI stay unit-only.
- `.claude/settings.json`: move `supabase link` / `db push` (both `supabase …` and `pnpm exec supabase …`) from `deny` to `ask`. Keep the force-push and `.env*` read denies.
- `.env.example` adds: `STAGING_PROJECT_REF`, `DATABASE_URL` (direct connection, server-only), `RLS_TEST_PASSWORD` (shared password of the seeded test users, staging only).
- `drizzle.config.ts`: `schema: ./src/db/schema`, `out: ./supabase/migrations`, `dialect: postgresql`, `migrations: { prefix: "supabase" }` (timestamp filenames the Supabase CLI accepts), loads `.env.local` via dotenv. **Verify in task 2** that the Supabase CLI ignores drizzle's `meta/` folder; if not, stop and propose an alternative here.

## Database

### Drizzle schema (`src/db/schema/`)
`enums.ts`
- `staff_role`: owner | branch_manager | cashier | online_staff
- `branch_kind`: shop | godown

`branches.ts` — `branches` (`.enableRLS()`)
| column | type |
|---|---|
| id | uuid pk default gen_random_uuid() |
| name | text not null unique |
| kind | branch_kind not null |
| address | text |
| phone | text |
| is_active | boolean not null default true |
| created_at / updated_at | timestamptz not null default now() |

`staff.ts`
- `staff_profiles` (`.enableRLS()`)
  | column | type |
  |---|---|
  | user_id | uuid pk → auth.users(id) on delete cascade (via `drizzle-orm/supabase` `authUsers`) |
  | full_name | text not null |
  | role | staff_role not null |
  | is_active | boolean not null default true |
  | created_at / updated_at | timestamptz not null default now() |
- `staff_branches` (`.enableRLS()`): `user_id` → staff_profiles on delete cascade, `branch_id` → branches on delete restrict, pk (user_id, branch_id), index on branch_id.

`index.ts` re-exports; types via `InferSelectModel` / `InferInsertModel`.

### Hand-written SQL migrations (`pnpm exec supabase migration new …`)
1. `auth_helpers` — schema `private` (not exposed by the API), functions `security definer`, `stable`, `set search_path = ''`:
   - `private.current_staff_role() returns public.staff_role` — role of `auth.uid()` if profile exists and `is_active`, else null.
   - `private.is_owner() returns boolean`
   - `private.has_branch(branch_id uuid) returns boolean` — true for active owner, or an active user linked in `staff_branches`.
   - `grant usage on schema private` + `execute` to `authenticated` only.
2. `rls_branches_staff` — policies (all `to authenticated`; anonymous gets none):
   - branches: select `private.current_staff_role() is not null`; insert/update `private.is_owner()`; no delete policy.
   - staff_profiles: select `user_id = (select auth.uid()) or private.is_owner()`; insert/update `private.is_owner()`; no delete policy.
   - staff_branches: select `user_id = (select auth.uid()) or private.is_owner()`; insert/delete `private.is_owner()`.
   - `revoke all … from anon` on the three tables (defence in depth).
3. `updated_at` trigger function + triggers on branches and staff_profiles.

4. `save_staff_rpc` (added in task 9) — `public.save_staff(...)` as described above; `revoke execute … from public, anon`, `grant execute … to authenticated`. RLS integration tests in `tests/rls/save_staff.rls.test.ts`.

No seed migration: test users live in `auth.users`, which a migration should not write; the seed is a script (below).

## App code
- `src/db/index.ts` — `import "server-only"`; drizzle + `postgres(DATABASE_URL, { prepare: false })`. Used only by seeding and later RPC-calling server actions.
- `src/lib/env.ts` — Zod-parsed env (public vs server split; server part imports `server-only`).
- `src/lib/supabase/server.ts` — `createServerClient` (`@supabase/ssr`) with `cookies()`; `admin.ts` (server-only, secret key, used for auth user create/ban only).
- `src/lib/supabase/client.ts` — browser client.
- `src/proxy.ts` — refreshes the Supabase session cookie; matcher limited to `/admin/:path*`; redirects to `/admin/login` when there is no user. Role checks are **not** done here (proxy is optimistic only).
- `src/lib/auth/staff.ts` — `getCurrentStaff()` (reads own profile + branches through the session client, i.e. under RLS) and `requireRole(...roles)` for pages and server actions. Pure permission map `src/lib/auth/permissions.ts` (role → visible nav sections) with unit tests.
- Routes under `src/app/(admin)/admin/`:
  - `login/page.tsx` + server actions (sign in / sign out). Lives OUTSIDE the guarded group.
  - `(app)/layout.tsx` — guarded shell (route group `(app)`, URLs unchanged). **Amended in task 6** after reading the Next 16 docs: `next.config.ts` has `cacheComponents: true`, so session reads must sit inside `<Suspense>`, and a layout check alone does not protect pages (layouts do not re-render on navigation). So the layout calls `requireStaff()` inside Suspense AND every page/server action calls `requireStaff()` itself (react `cache` makes it one lookup per request). A Server Component cannot clear cookies, so a user with no active profile is redirected to `/admin/login?reason=no-access` (notice shown there) instead of being signed out.
  - `(app)/page.tsx` — dashboard placeholder with role-filtered nav
  - `branches/` — list, new, `[id]/edit` (owner only), server actions with Zod + `requireRole("owner")`, writes through the **session client** so RLS applies
  - `staff/` — list, new, `[id]/edit` (owner only). **Amended in task 9** (owner chose "one RPC, one transaction"): profile + branch links are multi-table writes, so they go through `public.save_staff(p_user_id, p_full_name, p_role, p_branch_ids)` — a `SECURITY INVOKER` function (runs under the caller's RLS, so only the owner can write; no SECURITY DEFINER exposed on the API) that upserts the profile, replaces the branch links, and re-checks the D2 branch-count rules. Creating a user: admin client `auth.admin.createUser` (email confirmed, owner-set password), then `rpc("save_staff")` via the session client; if the RPC fails, `auth.admin.deleteUser` rolls the auth user back (profile/links cascade). Edit calls the same RPC (name, role, branches only; no email/password change). Deactivate: profile `is_active = false` through the session client + `ban_duration` through the admin client (reactivate reverses both). Safety rule (technical, not business): an owner cannot change their own role or deactivate themselves, so the system can never lose its last owner.
- Validation of D2 (branch counts per role) lives in the Zod schema of the staff server action.

## Seeding staging — `scripts/seed-staging.ts`
- Reads `.env.local`; aborts unless the host of `NEXT_PUBLIC_SUPABASE_URL` is `<STAGING_PROJECT_REF>.supabase.co`.
- Idempotent: upserts 2 branches (one shop, one godown) and users `owner@`, `manager@`, `cashier@`, `online@`, `inactive@` on a test domain (e.g. `rls-test.example.com`) with `RLS_TEST_PASSWORD`. Never prints secrets.

## RLS test harness — `tests/rls/`
- `vitest.rls.config.mts` (node env, sequential, longer timeout).
- `helpers.ts`: `clientAs(role | "anon")` → signs in with the publishable key, returns a Supabase client; shared fixture ids looked up by name.
- `branches.rls.test.ts`, `staff.rls.test.ts`: allowed/denied select/insert/update/delete for every role + anon + inactive user. Writes made by tests are cleaned up (owner client) in `afterAll`.

## Files touched
`package.json`, `pnpm-lock.yaml`, `.claude/settings.json`, `.env.example`, `drizzle.config.ts`, `vitest.config.mts`, `vitest.rls.config.mts`, `components.json` + `src/components/ui/*` (shadcn), `src/db/**`, `src/lib/{env.ts,supabase/*,auth/*}`, `src/proxy.ts`, `src/app/(admin)/admin/**`, `scripts/seed-staging.ts`, `tests/rls/**`, `supabase/migrations/*`, `docs/domain.md`, `docs/setup.md`, `docs/roadmap.md`.

## Needs the owner before tasks 3–5
- Staging project created; `.env.local` filled (URL, publishable key, secret key, `STAGING_PROJECT_REF`, `DATABASE_URL`, `RLS_TEST_PASSWORD`).
- Sign-ups disabled in the staging dashboard (D4).
- Explicit "yes" this session before the first `supabase link` / `db push`.
