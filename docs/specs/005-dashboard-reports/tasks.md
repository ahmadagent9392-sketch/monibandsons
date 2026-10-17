# 005 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes.

- [ ] **1. Reports section + period helpers.** `reports` in `permissions.ts` (owner, branch_manager), `src/lib/reports/period.ts` with tests.
  Done when: permissions test covers the four roles; period tests cover Karachi "today", junk params, defaults, max range.
- [ ] **2. `sales_summary` migration.** Hand-written SQL; push to staging (**owner says yes first**).
  Done when: `supabase db push` succeeded against `STAGING_PROJECT_REF` only; advisors show nothing beyond expected warnings.
- [ ] **3. RLS tests for `sales_summary`.**
  Done when: `pnpm test:rls` passes against staging (role matrix, grains, Karachi boundary, bad input); `pnpm test` does not run them; no test rows left.
- [ ] **4. Dashboard by role.** Today's sales, low-stock list, quick links; `connection()` fix.
  Done when: page unit logic tested where pure; `pnpm build` compiles `/admin`; the Date.now() warning is gone; owner views it per role in `pnpm dev`.
- [ ] **5. Daily and monthly sales reports.** `sales.ts` + tests, shared print button.
  Done when: unit tests pass (zero-fill, totals, pivot); `pnpm build` compiles the routes; print preview is A4 without header/nav.
- [ ] **6. Branch comparison report.**
  Done when: shops with no sales appear with zero; forged `?branch=` ignored; routes compile.
- [ ] **7. Stock on hand and low-stock reports.** `fetch-all.ts` + tests.
  Done when: paging helper tested with more than 1000 rows; routes compile; low list matches the stock page's `is_low`.
- [ ] **8. Demo data (optional, owner may drop).** `scripts/seed-demo-staging.ts`: a few products, received stock, sales via `create_invoice`.
  Done when: running it on staging gives non-empty dashboard and reports; it is re-runnable and never touches production.
- [ ] **9. Docs + close-out.** `docs/domain.md`, roadmap status `review`, handoff report.
  Done when: `pnpm check` and `pnpm test:rls` pass; report lists what was run and what was not verified.
