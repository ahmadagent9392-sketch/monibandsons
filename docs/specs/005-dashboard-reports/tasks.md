# 005 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes.

- [x] **1. Reports section + period helpers.** (`pnpm check` passes, 514 unit tests, 38 new. `period.ts` also has `eachDay`, `monthStart`, `yearRange`, `MAX_RANGE_DAYS` (1830 days, to match the planned `sales_summary` limit of 5 years; the SQL is not written yet, so the two are not yet compared). A range of 1830 days or more, a start after the end, or a junk value falls back to month-to-date; a year outside 2000..current falls back to the current year. The new `reports` section shows in the nav for owner and branch_manager, but `/admin/reports` does not exist yet, so the link 404s on this branch until task 5. Not verified: nothing was run in a browser.) `reports` in `permissions.ts` (owner, branch_manager), `src/lib/reports/period.ts` with tests.
  Done when: permissions test covers the four roles; period tests cover Karachi "today", junk params, defaults, max range.
- [x] **2. `sales_summary` migration.** (Migration `20261017120932_sales_summary.sql` pushed to staging `cjzpyupegkssdgbzvxie` after the owner's yes; the linked project ref matched the ref in my notes, but I could not read `.env.local` to compare it with `STAGING_PROJECT_REF`. Advisors (`supabase db advisors --linked`) show no warning for `sales_summary`; the remaining warnings are the three expected SECURITY DEFINER ones (`create_invoice`, `record_purchase`, `record_adjustment`) and "Leaked Password Protection Disabled" (an Auth dashboard setting, not from this migration; I did not check whether it was already there before). Not verified: the function has not been called yet, so its behaviour is untested until task 3.) Hand-written SQL; push to staging (**owner says yes first**).
  Done when: `supabase db push` succeeded against `STAGING_PROJECT_REF` only; advisors show nothing beyond expected warnings.
- [x] **3. RLS tests for `sales_summary`.** (`tests/rls/sales_summary.rls.test.ts`, 21 tests, all pass on staging at the first run; full `pnpm test:rls` = 401 tests in 11 files pass; `pnpm check` still runs only the 514 unit tests; no `rls-tmp-%` invoices left on staging. The test rows are dated 1991 so they never mix with real sales. Covered: owner/manager/cashier/online/inactive/anon, day/month/total, the Karachi cut at 23:59:59 vs 00:00:00 and at a month end (00:30 on 1 April Karachi is still 31 March in UTC), branch filter, bad grain, start after end, 1829 days accepted and 1830 rejected, null date or grain. The godown row is inserted by the service role, because `create_invoice` refuses godown sales. Not tested: an authenticated user with no staff profile at all, only the seeded inactive one; the dashboard and report pages that call the function do not exist yet.)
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
