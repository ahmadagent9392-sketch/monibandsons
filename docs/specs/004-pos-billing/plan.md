# 004 plan: POS billing and numbered invoices

Status: **review (built as planned; waiting for owner approval)**. Changes during build: `create_invoice` returns `invoice_id` / `invoice_number`; a fix migration for the null-role guard; `src/lib/sales/{branches,invoice,invoice-pdf}` and `canGiveDiscount` were added; the Playwright test runs in the installed Edge. Design changes during build: stop and propose an edit here.

## Drizzle schema (`src/db/schema/`, all `.enableRLS()`)
`branches.ts`
- Add `code` text not null unique, check `code ~ '^[A-Z0-9]{2,8}$'`. The generated migration is hand-adjusted **before it is applied**: add nullable, backfill existing rows from the name (upper-case letters and digits, first 4, made unique), then set not null and add the unique constraint.

`sales.ts` (new; export from `index.ts`)
- `invoices`: `id` uuid pk; `branch_id` -> branches (restrict); `number` text not null unique; `year` int; `seq` int; unique (`branch_id`, `year`, `seq`); `customer_name`, `customer_phone` text null; `subtotal_paisa`, `discount_paisa`, `total_paisa`, `cash_received_paisa` bigint not null; `created_by` uuid not null default `auth.uid()`; `created_at`. Checks: all amounts >= 0; `discount_paisa <= subtotal_paisa`; `total_paisa = subtotal_paisa - discount_paisa`; `cash_received_paisa >= total_paisa`. Index on (`branch_id`, `created_at`).
- `invoice_items`: `id`; `invoice_id` -> invoices (restrict); `product_id` -> products (restrict); snapshot `product_name`, `unit` text; `unit_price_paisa` bigint >= 0; `quantity` numeric(12,3) > 0; `line_total_paisa` bigint >= 0. Index on `invoice_id`.
- `invoice_counters`: pk (`branch_id`, `year`); `last_seq` int not null. No policies, no grants: only the RPC touches it.

Types via `InferSelectModel` / `InferInsertModel`. `pnpm db:generate` writes one migration.

## Hand-written SQL migrations (`pnpm exec supabase migration new ...`)
Reuse `private.current_staff_role()`, `private.has_branch()` (`20261017053950_auth_helpers.sql`), `private.lock_and_check_stock()` (`20261017090120_stock_rpcs.sql`). Style follows `20261017090100_rls_stock.sql`.
1. `rls_sales`
   - Revoke all from anon on the three tables. Revoke insert, update, delete, truncate from authenticated on all three; no access at all to `invoice_counters`.
   - Select on `invoices` and `invoice_items`: owner, or branch_manager/cashier with `has_branch(branch_id)` (items join through their invoice).
   - BEFORE UPDATE triggers on `invoices` and `invoice_items` that always raise. Delete is left to the service role only so the RLS tests can clean up (same as 003).
2. `create_invoice_rpc`: `public.create_invoice(p_branch_id uuid, p_lines jsonb, p_discount_paisa bigint, p_cash_received_paisa bigint, p_customer_name text, p_customer_phone text) returns table (invoice_id uuid, invoice_number text)`; security definer, `search_path = ''`.
   - Role: owner, or branch_manager/cashier with `has_branch`; otherwise raise `42501`. A cashier with discount > 0 raises `42501`.
   - Branch must be active and `kind = 'shop'`. Lines `[{product_id, quantity}]`: at least one, no duplicate product, quantity > 0 with at most 3 decimals, product active. Otherwise `check_violation`.
   - Price from `products.retail_price_paisa`; line total `round(quantity * price)` (numeric `round` is half-up); sums, discount <= subtotal and cash >= total checked in SQL.
   - Number: `insert into invoice_counters ... on conflict (branch_id, year) do update set last_seq = invoice_counters.last_seq + 1 returning last_seq` (the row lock serialises per branch-year); `number = code || '-' || year || '-' || lpad(seq::text, 6, '0')`. Year from `now() at time zone 'Asia/Karachi'`.
   - For each line: `private.lock_and_check_stock(branch, product, -quantity)`, then insert the `sale` movement with `reference = number`. Then the invoice and item rows. Everything is one transaction, so a failure also rolls the counter back.
   - `revoke all ... from public, anon`; `grant execute ... to authenticated`.

## App code
Follow the stock pages (`src/app/(admin)/admin/(app)/stock/*`): Zod, session Supabase client (RLS applies), `revalidatePath` + `redirect`.
- Branch code: add the field to `src/lib/branches/schema.ts` (+ test), `branches/branch-form.tsx`, `branches/actions.ts`, branch list page.
- `src/lib/sales/totals.ts` (+ tests): line and total maths on integers and strings (no floats), mirrors D5, used only for the cart preview. The database is authoritative.
- `src/lib/sales/schema.ts` (+ tests): Zod for the sale: branch, lines >= 1 (no duplicate products), quantity via `parseQuantity` (`src/lib/quantity.ts`), discount and cash received via `parseRupeesToPaisa` (`src/lib/money.ts`), optional customer name/phone.
- Routes under `src/app/(admin)/admin/(app)/pos/` (guard `requireSection("pos")`; branches via `src/lib/stock/branches.ts`, shops only):
  - `page.tsx` + `pos-form.tsx`: branch picker, product search (active products with on-hand from `stock_on_hand`), cart, discount box (not rendered for cashier), cash received and change, submit.
  - `actions.ts` + `actions.test.ts`: role guard, cashier discount rejected, validation, payload, `42501` / `check_violation` mapped to form errors, redirect to the invoice.
  - `invoices/page.tsx`: list, branch filter, newest first.
  - `invoices/[id]/page.tsx`: detail with Print receipt and Download PDF.
  - `invoices/[id]/receipt/page.tsx`: 80 mm layout with `@page` print CSS and a Print button.
  - `invoices/[id]/pdf/route.ts`: GET, session client (RLS decides who sees it), A4 PDF with `@react-pdf/renderer` (**new dependency**; check it builds on this Next version before committing to it). Logo from `public/brand/logo.png` if present, else the text "Munzir and Sons".
- `permissions.ts`: no new section; `pos` already allows owner, branch_manager, cashier. Extend the POS link target if needed and add a permissions test for the discount rule helper if one is created.

## RLS tests (`tests/rls/`, existing `helpers.ts`)
Shop vs Godown: manager and cashier are linked to the Shop only.
- `sales.rls.test.ts`: every actor x select on `invoices`, `invoice_items` (Shop, Godown); `invoice_counters` unreadable; direct insert/update/delete denied for all; update triggers fire.
- `create_invoice.rls.test.ts`: role matrix (owner both shops; manager and cashier own shop; others denied; inactive and anon denied); cashier discount denied, manager discount allowed; godown rejected; below-zero stock rejects the whole sale (no invoice, no movement, counter unchanged); price comes from the DB; rounding case 1.5 x 333 = 500; numbering format and sequence; two calls give different numbers; stock on hand drops by the sold quantity.
- Cleanup: per-run test products/branch; admin client deletes movements, items, invoices, counters in `afterAll`.

## Playwright (deferred to 004 in the roadmap)
One golden path: a cashier signs in against staging, sells one item, sees the invoice and the receipt. Added as a separate script (not part of `pnpm check`). Needs `@playwright/test` and a browser install, so it is its own task and the owner can drop it.

## Docs
`docs/domain.md` (entities, access rules, decisions D1-D8, new open questions), `docs/roadmap.md` status, `docs/setup.md` only if a step changes.

## Files touched
`src/db/schema/{branches,sales,index}.ts`, `supabase/migrations/*`, `src/lib/{branches,sales}/*`, `src/app/(admin)/admin/(app)/{branches,pos}/**`, `tests/rls/{sales,create_invoice}.rls.test.ts`, `docs/*`, `package.json` (PDF library, Playwright).

## Needs the owner
- Approval of this spec/plan/tasks before task 1, including the "Proposed" list in the spec.
- Explicit "yes" this session before the first `supabase db push` (task 2).
- The client's logo file and the exact shop name/address text for the A4 header (placeholder until then).
