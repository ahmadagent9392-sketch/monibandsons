# QA-01 plan

No schema change is planned. A migration appears only if a bug needs one, and then it is hand-written and pushed to staging only after the owner says yes.

## Approach
- New Playwright specs in `e2e/` (run by `pnpm test:e2e <file>`, staging, Edge), one per area:
  - `admin-access.spec.ts` (A), `admin-catalogue.spec.ts` (B), `admin-stock.spec.ts` (C), `admin-pos-reports.spec.ts` (D, E), `admin-orders-cycle.spec.ts` (F).
- Reuse: `tests/rls/helpers.ts` (`adminClient`, `createTestProduct`, `cleanupTestProducts`, `seedBranchIds`), `scripts/seed-data.ts` (`SEED_USERS`, `SEED_BRANCHES`), login and password handling from `e2e/admin-responsive.spec.ts`, section list from `sectionsFor()` in `src/lib/auth/permissions.ts`.
- Manual browser sweep (G, H) on a production build (`pnpm build`, `next start` on port 3100) with the Chrome tools; stop the server by PID afterwards.
- Missing RLS or action tests found along the way are added to `tests/rls/` or the colocated `actions.test.ts`.
- Findings go in the spec table; fixes are separate commits, one per bug.

## Files likely touched
`e2e/*.spec.ts` (new), `docs/specs/qa-01-admin-acceptance/*`, `docs/roadmap.md`, `docs/domain.md` (open questions only), and whatever source files the bugs live in.
