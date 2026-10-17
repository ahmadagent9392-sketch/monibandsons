# 001 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes.

- [x] **1. Tooling.** Install packages (plan §Packages), shadcn init, scripts (remove Docker ones, add `db:generate`, `db:seed:staging`, `test:rls`), `.claude/settings.json` ask rules, `.env.example` additions, `src/lib/env.ts`, `src/db/index.ts`, `drizzle.config.ts`, vitest exclude for `tests/rls/**`.
  Done when: `pnpm check` passes; `pnpm db:generate` runs (no schema yet → no migration); settings.json has no allow rule for link/push.
- [x] **2. Drizzle schema.** Enums, `branches`, `staff_profiles`, `staff_branches` with `.enableRLS()`; `pnpm db:generate`. Verified: `supabase db push --dry-run` against staging ignores `migrations/meta/` (it only skipped `.gitkeep`, and listed the 4 `.sql` files).
  Done when: one generated migration in `supabase/migrations/` with timestamp prefix and `ENABLE ROW LEVEL SECURITY` on all three tables; Supabase CLI accepts the folder (`pnpm exec supabase migration list --local` or equivalent dry check, `meta/` question answered).
- [x] **3. Hand-written SQL.** `auth_helpers`, `rls_branches_staff`, `updated_at` triggers. Push to staging (**owner says yes first**).
  Done when: `supabase db push` succeeded against `STAGING_PROJECT_REF` only; Supabase advisors show no RLS warnings for these tables.
- [x] **4. Staging seed script.** `scripts/seed-staging.ts` with the project-ref guard.
  Done when: running it twice gives the same 2 branches + 5 users; running it with a different ref aborts.
- [x] **5. RLS test harness + tests.** `vitest.rls.config.mts`, `tests/rls/helpers.ts`, branches + staff tests for owner/branch_manager/cashier/online_staff/inactive/anon.
  Done when: `pnpm test:rls` passes against staging and `pnpm test` does not run them.
- [x] **6. Supabase clients, proxy, login/logout.** (Session handling verified by script against `pnpm dev`; the owner still confirms the form sign-in and Sign out button by hand in a browser.) `src/lib/supabase/*`, `src/proxy.ts`, `/admin/login`, sign-out, admin `layout.tsx` guard.
  Done when: in `pnpm dev`, each seeded user logs in; inactive user and logged-out visitor are sent to `/admin/login`.
- [x] **7. Role guard + nav.** `getCurrentStaff`, `requireRole`, `permissions.ts` (+ unit tests), role-filtered nav and placeholders.
  Done when: unit tests cover every role; manually, each role sees only its sections and a non-owner hitting `/admin/staff` gets "not allowed".
- [x] **8. Branches admin (owner).** (Guard + validation unit-tested; pages checked by script. The owner still confirms create/edit/deactivate by hand in a browser.) List/create/edit/deactivate with Zod + `requireRole("owner")`, session client.
  Done when: owner can do all four in `pnpm dev`; a non-owner server-action call is rejected (unit test of the action guard).
- [x] **9. Staff admin (owner).** (Uses the `save_staff` RPC, see plan.md. The owner still confirms create/edit/deactivate by hand in a browser.) Create (auth user + profile + branches, rollback on failure), edit role/branches, deactivate (flag + ban). D2 rules in Zod.
  Done when: owner creates a cashier who can then log in; deactivating them logs them out on next request; D2 violations rejected (unit tests).
- [ ] **10. Docs + close-out.** Update `docs/domain.md` (tables now exist, D1–D5 decisions), `docs/setup.md` (seed + `test:rls` steps), roadmap status → `review`.
  Done when: `pnpm check` and `pnpm test:rls` pass; handoff report written.
