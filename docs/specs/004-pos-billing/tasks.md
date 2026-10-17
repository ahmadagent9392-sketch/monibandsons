# 004 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes.

- [x] **1. Drizzle schema + branch code.** (Migration `20261017100313_natural_joseph.sql`; not pushed. 331 unit tests pass, 5 new. Not verified: the hand-written backfill SQL has not run against any database; it first runs at the task 2 push. The seed script and `branches.rls.test.ts` now send a `code`, also not run until the push.) `branches.code`, `invoices`, `invoice_items`, `invoice_counters` with `.enableRLS()`; hand-adjust the generated migration so existing branches get a backfilled unique code; add the code field to the branch form, Zod schema and list; `pnpm db:generate`.
  Done when: one generated migration with RLS enabled on the three new tables and the check constraints present; existing branch rows would get valid unique codes; branch schema/action tests updated and passing.
- [x] **2. Hand-written SQL.** (Migrations `20261017100313`, `20261017100400_rls_sales`, `20261017100410_create_invoice_rpc` pushed to staging `cjzpyupegkssdgbzvxie`, which matches `STAGING_PROJECT_REF`. The branch backfill worked: the two staging branches got `RLST` and `RLST2`. Advisors (CLI `db advisors`; the Supabase MCP was refused) show only the intended `authenticated_security_definer_function_executable` for `create_invoice`, like `record_*`; no RLS or view warnings. Not verified: `create_invoice` has not been called yet, so its behaviour is untested until task 3. The staging test branches still have the backfilled codes; `pnpm db:seed:staging` sets them to `RLSSHOP` / `RLSGDN`.) `rls_sales`, `create_invoice_rpc`. Push to staging (**owner says yes first**).
  Done when: `supabase db push` succeeded against `STAGING_PROJECT_REF` only; advisors show no RLS or security-definer-view warnings beyond the intended `create_invoice` executable warning.
- [x] **3. RLS + RPC tests.** (115 new tests in 2 files; full `pnpm test:rls` = 379 tests across 10 files pass on staging; `pnpm test` still runs only the 331 unit tests; no test rows left behind. The tests caught a real bug: `create_invoice` let an inactive user, or one with no staff profile, sell, because a NULL role made the guard NULL instead of true. Fixed by migration `20261017101500_create_invoice_null_role_fix.sql`, pushed to staging with the owner's yes; the first push had been wrong for a few minutes. Not tested: a sale by an authenticated user with no staff profile at all, only by the seeded inactive one; the guard is the same `v_role is null` branch.) `sales`, `create_invoice` for owner/branch_manager/cashier/online_staff/inactive/anon, Shop vs Godown.
  Done when: `pnpm test:rls` passes against staging, `pnpm test` does not run them, and no test rows are left behind.
- [ ] **4. Totals + Zod.** `src/lib/sales/totals.ts`, `src/lib/sales/schema.ts` with tests.
  Done when: unit tests pass (rounding half-up, 1.5 x 333 = 500, discount > subtotal, cash < total, junk quantities, duplicate products).
- [ ] **5. POS sale page.** Branch picker (shops), product search, cart, discount (hidden for cashier), cash and change, `create_invoice` action.
  Done when: action unit-tested (guard, cashier discount, validation, error mapping); `pnpm build` compiles `/admin/pos`; the owner makes a sale in `pnpm dev` and on hand drops.
- [ ] **6. Invoice list, detail and 80 mm receipt.**
  Done when: `pnpm build` compiles the routes; the owner prints a receipt at 80 mm width from the browser.
- [ ] **7. A4 PDF invoice.** `@react-pdf/renderer` route with shop name and logo placeholder.
  Done when: the route returns `application/pdf` for a visible invoice and 404 for one the user cannot see; the owner opens the PDF.
- [ ] **8. Playwright golden path.** (Optional; owner may drop it.) Cashier signs in, sells one item, sees invoice and receipt.
  Done when: the script passes locally against staging; it is not part of `pnpm check`.
- [ ] **9. Docs + close-out.** `docs/domain.md`, roadmap status -> `review`.
  Done when: `pnpm check` and `pnpm test:rls` pass; handoff report written.
