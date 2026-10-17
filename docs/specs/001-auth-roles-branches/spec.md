# 001: Auth, roles, branches

Status: **built, in review** (owner approved the spec and plan before building; criteria ticked below are the ones verified, see the handoff report)
Milestone 1 · Roadmap coverage row 1 · Domain: `docs/domain.md` (Roles, Data access and security rule)

## Why
Every later feature (stock, POS, reports, orders) needs to know **who** is acting, **which role** they have and **which branch(es)** they belong to, enforced by the database (RLS), not just the UI. This feature also sets up the tooling every later feature depends on: Drizzle, the Supabase clients and the RLS test harness against staging.

## User stories
1. As the **owner**, I log in with email + password and see the whole admin area for all branches.
2. As the **owner**, I create, edit and deactivate branches (shop or godown).
3. As the **owner**, I create staff accounts, give each a role and branch(es), and deactivate them when they leave.
4. As a **branch_manager / cashier / online_staff**, I log in and see only the admin sections my role allows. Sections for later features appear as placeholders.
5. As a **deactivated** staff member, I can no longer log in or read any data.
6. As an **anonymous visitor**, I cannot open `/admin` and cannot read any staff or branch data through the API.

## Acceptance criteria
- [x] Tables `branches`, `staff_profiles`, `staff_branches` exist on staging, defined in Drizzle, RLS enabled on all three.
- [x] Roles enum: `owner`, `branch_manager`, `cashier`, `online_staff`. Branch kind enum: `shop`, `godown`.
- [x] SQL helper functions for later RLS policies: current user's role, and "may the current user act on branch X". Inactive or profile-less users get no role. (`private.has_branch` exists but no policy uses it yet; it is first exercised in feature 002+.)
- [x] RLS (verified by integration tests as each seeded role + anonymous):
  - branches: active staff can read; only owner can insert/update; nobody can delete (deactivate instead); anonymous: nothing.
  - staff_profiles: a user reads their own row; owner reads/writes all; anonymous: nothing.
  - staff_branches: a user reads their own links; owner reads/writes all; anonymous: nothing.
- [x] Staging seeded with 2 test branches and one test user per role (owner, branch_manager, cashier, online_staff) plus one deactivated user. The seed script refuses to run against any project other than `STAGING_PROJECT_REF`.
- [ ] `/admin/login`: email + password. Logout. Unauthenticated, profile-less or deactivated users are redirected away from `/admin`. **Owner to confirm by hand:** the sign-in form and Sign out button (verified by script with real sessions, not by clicking).
- [x] Admin shell with navigation filtered by role (later sections are placeholders).
- [ ] Owner-only pages: branches list/create/edit/deactivate; staff list/create/edit role & branches/deactivate. Non-owners get a "not allowed" response, and the server actions re-check the role. **Owner to confirm by hand:** create/edit/deactivate in the browser (action guards, rules and the database function are tested).
- [x] Session refresh via Next.js 16 `proxy.ts` (not the deprecated `middleware.ts`).
- [x] Tooling tasks carried over from the docs alignment: `.claude/settings.json` ask rules for `supabase link`/`db push`; `.env.example` gets `STAGING_PROJECT_REF` and `DATABASE_URL`; Docker scripts removed; `db:generate` added.
- [x] `pnpm check` passes. `pnpm test:rls` (new, run by the developer against staging, not in CI) passes.

## Proposed defaults (owner: confirm or change)
- **D1. Staff creation:** the owner sets an initial password when creating a staff account (no invite email; there is no email service until 012). Staff cannot change it themselves in 001.
- **D2. Branch assignment:** `cashier` = exactly 1 branch; `branch_manager` = 1 or more; `online_staff` = 0 or more (which branch fulfils online orders is open question 1); `owner` = none needed (sees all).
- **D3. Branch visibility:** any active staff member can read the branch list (names/addresses are not sensitive and later screens need it). Public website access to branches comes in 007.
- **D4. Public sign-up is disabled.** In the staging dashboard this is a manual setting the owner flips (Auth → disable sign-ups); Claude cannot change hosted settings.
- **D5. Deactivation** sets `is_active = false` *and* bans the auth user, so existing sessions stop working at the next token refresh and RLS denies immediately.

## Out of scope
- Password reset / change password, 2FA, email invites.
- Audit log table (arrives with its first writer in 003).
- Products, stock, POS, reports (002–005).
- Public website branch pages (007).
- Anything in the roadmap "Out of scope" list.
