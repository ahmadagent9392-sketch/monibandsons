# 003 plan: Branch stock

Status: **done (built as planned; approved by the owner 2026-10-17)**. Additions during build: `src/lib/stock/{view,branches}.ts` (branch and filter resolution, shared branch list) and an `updated_by` value set by the threshold action. Design changes during build: stop and propose an edit here.

## Drizzle schema (`src/db/schema/`, all `.enableRLS()`)
`enums.ts`
- `stock_movement_type`: `purchase`, `sale`, `adjustment`, `online_order`, `return`, `transfer_out`, `transfer_in`.

`stock.ts`
- `stock_movements`: `id` uuid pk default random; `branch_id` uuid not null -> branches (on delete restrict); `product_id` uuid not null -> products (on delete restrict); `type` stock_movement_type not null; `quantity` numeric(12,3) (mode string) not null, signed; `reason` text; `reference` text; `created_by` uuid not null default `auth.uid()`; `created_at` timestamptz not null default now(). Index on (`branch_id`, `product_id`) and on `created_at`. Checks:
  - sign by type: `purchase`, `return`, `transfer_in` > 0; `sale`, `online_order`, `transfer_out` < 0; `adjustment` <> 0.
  - `type <> 'adjustment' or length(btrim(reason)) > 0`.
- `stock_thresholds`: pk (`branch_id`, `product_id`) (both fk, restrict); `min_quantity` numeric(12,3) not null `check (min_quantity >= 0)`; `updated_by` uuid; `updated_at` timestamptz not null default now().

Export from `index.ts`; types via `InferSelectModel` / `InferInsertModel`. `pnpm db:generate` writes one migration.

## Hand-written SQL migrations (`pnpm exec supabase migration new ...`)
Reuse `private.current_staff_role()`, `private.is_owner()`, `private.has_branch()` (`20261017053950_auth_helpers.sql`) and the `updated_at` trigger function (`20261017053959_updated_at_triggers.sql`). Style follows `20261017075549_audit_log_policies.sql`.
1. `rls_stock`
   - `revoke all ... from anon` on both tables. `revoke insert, update, delete, truncate on stock_movements from authenticated`; `revoke truncate on stock_thresholds from authenticated`.
   - select on both: role in (owner, branch_manager, cashier) and `private.has_branch(branch_id)`.
   - `stock_thresholds` insert/update/delete: owner, or branch_manager with `has_branch(branch_id)`. `updated_at` trigger.
   - BEFORE UPDATE trigger on `stock_movements` that always raises (ledger is append-only). Delete is left only to the service role, for RLS-test cleanup; recorded in domain.md.
2. `stock_on_hand_view`
   - `public.stock_on_hand with (security_invoker = true)`: `branch_id`, `product_id`, `on_hand` (sum), `min_quantity`, `is_low` (`min_quantity is not null and on_hand <= min_quantity`). Products with a threshold but no movements show `on_hand = 0`. RLS of the underlying tables applies.
   - `revoke all from anon`; `grant select to authenticated`. Drizzle does not own the view; its TS row type is written by hand next to the stock schema.
3. `stock_rpcs` (all `security definer`, `set search_path = ''`, explicit role check: owner, or branch_manager with `has_branch`; otherwise raise `42501`)
   - `private.lock_and_check_stock(p_branch_id, p_product_id, p_delta)`: `pg_advisory_xact_lock` on (branch, product), then raise `check_violation` if on hand + delta < 0. Reused by 004 and 010.
   - `public.record_purchase(p_branch_id uuid, p_lines jsonb, p_reference text)`: lines `[{product_id, quantity}]`, at least one, no duplicate products, quantity > 0, active branch and active products; inserts all lines in one transaction.
   - `public.record_adjustment(p_branch_id uuid, p_product_id uuid, p_quantity numeric, p_reason text)`: reason required, quantity <> 0, negative check, inserts the movement and an `audit_log` row (entity `stock_movements`, action `stock_adjustment`, new values: branch, product, quantity, reason).
   - `revoke all ... from public, anon`; `grant execute ... to authenticated`.

## App code
Follow the products admin (`src/app/(admin)/admin/(app)/products/*`, `src/lib/catalog/schema.ts`): Zod, session Supabase client (RLS applies), `revalidatePath` + `redirect`.
- `src/lib/quantity.ts` (+ tests): `parseQuantity` (string -> normalized decimal string, at most 3 decimals, rejects junk; sign rules per caller) and `formatQuantity`. No floats.
- `src/lib/stock/schema.ts` (+ tests): receive (branch, lines >= 1, no duplicate products, quantity > 0, optional reference), adjust (signed quantity <> 0, reason required), threshold (>= 0).
- `src/lib/auth/permissions.ts`: `stock` section (`/admin/stock`, owner/branch_manager/cashier); extend `permissions.test.ts`. Write pages and actions also call `requireRole("owner", "branch_manager")`. The database is the real enforcement.
- Routes under `src/app/(admin)/admin/(app)/stock/`:
  - `page.tsx`: branch picker (the user's branches; owner all), table of product, unit, on hand, threshold, low flag; "low only" filter.
  - `receive/`: multi-line form -> `record_purchase`.
  - `adjust/`: form -> `record_adjustment`.
  - `thresholds/`: per branch, set or clear the minimum per product.
  - `movements/`: history filtered by branch and product.
  - `actions.ts` + `actions.test.ts`: guard rejects cashier/online_staff; validation; `42501` and `check_violation` mapped to form errors.

## RLS tests (`tests/rls/`, existing `helpers.ts`)
Shop vs Godown: manager and cashier are linked to the Shop only, so the Godown is the "other branch".
- `stock.rls.test.ts`: every actor x select on `stock_movements`, `stock_thresholds`, `stock_on_hand` for Shop and Godown; direct insert/update/delete denied for every user; the update trigger fires; threshold write matrix; view sums and `is_low`.
- `stock_rpc.rls.test.ts`: `record_purchase` (owner both branches; manager Shop yes / Godown no; cashier, online, inactive, anon denied; bad quantity, inactive product, duplicate line rejected; a bad line rolls back the whole receipt). `record_adjustment` (same role matrix; reason required; below zero rejected; audit row written).
- Cleanup: test products are created per run; the admin client deletes their movements, thresholds and audit rows in `afterAll`.

## Docs
`docs/domain.md` (entities implemented, access rules, decisions), `docs/roadmap.md` status, `docs/setup.md` only if a step changes.

## Files touched
`src/db/schema/{enums,stock,index}.ts`, `supabase/migrations/*`, `src/lib/{quantity,stock/*}.ts`, `src/lib/auth/permissions*.ts`, `src/app/(admin)/admin/(app)/stock/**`, `tests/rls/{stock,stock_rpc}.rls.test.ts`, `docs/*`.

## Needs the owner
- Approval of this spec/plan/tasks before task 1, including the proposed "low" rule (on hand <= threshold).
- Explicit "yes" this session before the first `supabase db push` (task 2).
