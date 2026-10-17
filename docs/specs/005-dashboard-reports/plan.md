# 005 plan: Admin dashboard and reports

Status: **review (built as planned; waiting for owner approval)**. Changes during build: no schema change; the dashboard's low-stock link goes to `/admin/stock?low=1`; `src/lib/reports/{low-stock,stock}.ts` were added besides `sales.ts` and `fetch-all.ts`; the stock and low-stock reports share one `stock-report.tsx`; `salesByShop` also carries subtotal and discount; `fetchAllPages` starts each page after the rows actually received; `scripts/seed-demo-staging.ts` (task 8) was added. The `connection()` call did not remove the `Date.now()` dev warning (see tasks.md task 4). Design changes: stop and propose an edit here.

## Schema
No new tables, no Drizzle change. Reads `invoices`, `branches`, `products`, and the `stock_on_hand` view.

## Hand-written SQL migration (`pnpm exec supabase migration new sales_summary`)
`public.sales_summary(p_from date, p_to date, p_grain text, p_branch_id uuid default null) returns table (period date, branch_id uuid, invoice_count int, subtotal_paisa bigint, discount_paisa bigint, total_paisa bigint)`
- `security invoker`, `stable`, `set search_path = ''`. The caller's RLS on `invoices` (`20261017100400_rls_sales.sql`) decides which branches appear, so no role logic is copied. Aggregation in Postgres avoids the 1000-row PostgREST cap.
- `p_grain` in `day`, `month`, `total`. Period = `date_trunc(grain, created_at at time zone 'Asia/Karachi')::date` (`total` returns `p_from`).
- Range: `created_at >= p_from::timestamp at time zone 'Asia/Karachi'` and `< (p_to + 1)::timestamp at time zone 'Asia/Karachi'`.
- Bad grain, `p_from > p_to`, or range over 5 years raises `check_violation` (plpgsql).
- `revoke all ... from public, anon; grant execute ... to authenticated`. Uses index `(branch_id, created_at)`.
- Cashier can execute it (dashboard); they only get what RLS lets them read. Report pages are blocked by the page guard.
Stock reports reuse `stock_on_hand` (`20261017090110_stock_on_hand_view.sql`); no SQL change.

## App code
Patterns follow `stock/page.tsx` and `pos/invoices/page.tsx`: session Supabase client, GET filter form, `resolve*` helpers.
- `src/lib/auth/permissions.ts`: new section `reports` (`/admin/reports`, owner + branch_manager) + test.
- `src/lib/reports/period.ts` (+ tests): `todayInKarachi`, parse `from`/`to`/`year`, defaults, max range.
- `src/lib/reports/sales.ts` (+ tests): call `sales_summary`, map rows, totals row, per-branch pivot, zero-fill of empty days/months.
- `src/lib/reports/fetch-all.ts` (+ test): page a PostgREST query in 1000-row chunks.
- Reuse `listUserBranches`, `listUserShops`, `formatPaisa`, `formatQuantity`, `resolveBranch`.
- Move `pos/invoices/[id]/receipt/print-button.tsx` to `src/components/print-button.tsx`.
- Routes `src/app/(admin)/admin/(app)/reports/`: `page.tsx` (index), `daily/`, `monthly/`, `branches/`, `stock/`, `low-stock/`. All `requireSection("reports")`; filter form, table with totals, Print button, `@media print` A4 styles.
- Dashboard `(app)/page.tsx` per D2. `await connection()` (`next/server`) before computing "today" (fixes the `Date.now()` prerender warning from 004 task 8; `cacheComponents` is on). online_staff runs no queries.

## RLS tests (`tests/rls/sales_summary.rls.test.ts`, existing `helpers.ts`)
Owner sees both test branches; manager and cashier only the Shop; online_staff, inactive and anon get no rows or are denied; grains day/month/total; Karachi day boundary (admin client inserts invoices with fixed `created_at`, e.g. 19:30 UTC); bad grain and `from > to` rejected; cleanup in `afterAll`.

## Docs
`docs/domain.md` (decisions D1-D4, Q14, Q22, `sales_summary` under access rules), `docs/roadmap.md` status.

## Files touched
`supabase/migrations/*sales_summary*`, `src/lib/{auth,reports}/*`, `src/components/print-button.tsx`, `src/app/(admin)/admin/(app)/{page.tsx,reports/**,pos/invoices/[id]/receipt/*}`, `tests/rls/sales_summary.rls.test.ts`, `scripts/seed-demo-staging.ts` (task 8), `docs/*`.

## Needs the owner
- Approval of this spec/plan/tasks, including the "Proposed" list.
- Explicit "yes" this session before the `supabase db push` (task 2).
- Whether to keep task 8 (demo data script).
