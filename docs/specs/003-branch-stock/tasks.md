# 003 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes.

- [x] **1. Drizzle schema.** (Migration `20261017085839_short_black_knight.sql`; not pushed.) `stock_movement_type` enum, `stock_movements`, `stock_thresholds` with `.enableRLS()`; `pnpm db:generate`.
  Done when: one generated migration with `ENABLE ROW LEVEL SECURITY` on both tables and the check constraints present.
- [x] **2. Hand-written SQL.** (Pushed to staging `cjzpyupegkssdgbzvxie`, matches `STAGING_PROJECT_REF`; advisors show no RLS or view warnings. The only new warnings are `authenticated_security_definer_function_executable` for `record_purchase` / `record_adjustment`, which is intended: they are the write path and check the caller's role inside.) `rls_stock`, `stock_on_hand_view`, `stock_rpcs`. Push to staging (**owner says yes first**).
  Done when: `supabase db push` succeeded against `STAGING_PROJECT_REF` only; advisors show no RLS or security-definer-view warnings for these objects.
- [x] **3. RLS + RPC tests.** (89 new tests in 2 files; full `pnpm test:rls` = 264 tests across 8 files pass on staging; `pnpm test` still runs only the 180 unit tests; no test rows left behind.) `stock`, `stock_rpc` for owner/branch_manager/cashier/online_staff/inactive/anon, Shop vs Godown.
  Done when: `pnpm test:rls` passes against staging and `pnpm test` does not run them.
- [x] **4. Quantity + Zod + permissions.** (242 unit tests pass, 62 new. The Stock nav link now shows for owner/manager/cashier but `/admin/stock` arrives in task 5, so it 404s until then on this branch.) `src/lib/quantity.ts`, `src/lib/stock/schema.ts`, `stock` section in `permissions.ts`.
  Done when: unit tests pass (quantity edge cases, schemas, every role in permissions).
- [x] **5. Stock on hand page.** (251 unit tests pass; `pnpm build` compiles `/admin/stock`. Branch/filter resolution is unit-tested in `src/lib/stock/view.test.ts`, role access in `permissions.test.ts`. Not verified: the owner still checks the page by hand in a browser. The page lists only products that have a movement or a threshold at that branch.) Branch picker, on hand, threshold, low flag, "low only" filter.
  Done when: `pnpm build` compiles the route and the guard is unit-tested; the owner checks it in a browser.
- [x] **6. Receive stock.** (280 unit tests pass; `pnpm build` compiles `/admin/stock/receive`. Action guard, validation, payload and error mapping are unit-tested; that `record_purchase` changes on-hand is proven by `tests/rls/stock_rpc.rls.test.ts`. Not verified: the owner still checks the form by hand in `pnpm dev`.) Multi-line form calling `record_purchase`.
  Done when: action unit-tested (guard, validation, error mapping); a receipt changes on hand in `pnpm dev`.
- [x] **7. Adjust stock + movement history.** (304 unit tests pass; `pnpm build` compiles `/admin/stock/adjust` and `/admin/stock/movements`. Action guard, validation, payload and the below-zero form error are unit-tested; the audit row and the below-zero rejection are proven by `tests/rls/stock_rpc.rls.test.ts`. Not verified: the owner still checks both pages by hand in `pnpm dev`.) Form calling `record_adjustment`; history page filtered by branch/product.
  Done when: same as 6, an adjustment shows up in `audit_log`, and a below-zero adjustment shows a form error.
- [x] **8. Thresholds.** (326 unit tests pass; `pnpm build` compiles `/admin/stock/thresholds`. Action guard, validation, upsert payload and delete filters are unit-tested; the cashier/online/other-branch write denials and the low flag are proven by `tests/rls/stock.rls.test.ts`. Not verified: the owner still checks the page by hand in `pnpm dev`.) Set or clear the minimum per product per branch.
  Done when: owner/manager sets a minimum and the item shows as low; a cashier write is denied (unit test + RLS test).
- [ ] **9. Docs + close-out.** `docs/domain.md`, roadmap status -> `review`.
  Done when: `pnpm check` and `pnpm test:rls` pass; handoff report written.
