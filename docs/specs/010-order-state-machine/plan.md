# 010 plan: Order RPCs and the 7-status state machine

Status: **built, approved 2026-10-20 (see "As built" at the end).**

## Approach
Same split as 003/004/009. One `SECURITY DEFINER` function, `change_order_status`, does every move in one transaction: it checks the caller's role and branch, validates the move, writes stock movements, updates the order, and writes the status history and the audit log. Nobody updates `orders` directly (grants are already revoked in 009). The detail page calls the function through a server action with the user's session client; the function, not the page, decides.

## Schema (Drizzle: `src/db/schema/enums.ts`, `orders.ts` → `pnpm db:generate`)
- Enum `payment_proof_status` (`submitted`, `approved`, `rejected`).
- `orders.payment_proof_status` nullable. Check: `payment_method = 'cod'` → null.
- No new table. History goes to `order_status_history` (009), audit to `audit_log` (002).
- Existing 009 orders (all Pending) get null; bank-transfer rows stay null until 011 sets `submitted` on upload. Confirm treats null and anything other than `approved` as "not approved".

## Hand-written migration (`order_transitions`)
Read first: `20261017101500_create_invoice_null_role_fix.sql`, `20261019051625_order_functions.sql`, `20261017090120_stock_rpcs.sql`. Reuse `private.current_staff_role`, `private.has_branch`, `private.can_read_order`, `private.lock_and_check_stock`. Checked already: `stock_movements` requires `online_order` quantity < 0 and `return` quantity > 0.

`public.change_order_status(p_order_id uuid, p_to order_status, p_reason text default null, p_branch_id uuid default null) returns table (order_id uuid, order_status order_status)`; `volatile security definer set search_path = ''`; `revoke all … from public, anon`; execute to `authenticated`.

Steps, in order:
1. Role: `private.current_staff_role()`. A null role, or cashier, raises 42501 (written with `is distinct from`, the 004 trap).
2. Lock the order `for update`. Missing, or `not private.can_read_order(branch_id)`, raises `order:not_found` (23514). (Same message for both, so existence is not revealed.)
3. Validate the move against the P1 table, using `fulfilment` for Ready → Completed (pickup) / Dispatched (delivery). Otherwise `order:bad_transition` (also covers a stale page: the order has already moved).
4. Role per move (P2): forward moves and Pending → Cancelled: owner, branch_manager, online_staff; cancel from Confirmed, Processing, Ready, Dispatched: owner, branch_manager. A refusal raises 42501. A branch_manager needs `private.has_branch(order.branch_id)` (for a Pending delivery order with no branch, any manager may act, as they can read it, 009 P8), and for a delivery Confirm also `private.has_branch(p_branch_id)`.
5. Reason: trim, empty → null, over 500 raises `order:bad_reason`; Dispatched → Cancelled with null raises `order:reason_required`.
6. Confirm:
   - pickup: `p_branch_id` must be null or equal to `orders.branch_id`, else `order:bad_branch`;
   - delivery: `p_branch_id` required, an active branch (shop or godown), else `order:bad_branch`; it is written to `orders.branch_id`;
   - bank transfer needs `payment_proof_status = 'approved'`, else `order:slip_not_approved`;
   - for each line ordered by `product_id`: `private.lock_and_check_stock(branch, product, -quantity)`, then insert an `online_order` movement (reference = order number, `created_by` = caller). A shortage raises `order:out_of_stock` (DETAIL = product id) and the whole transaction rolls back.
7. Cancel from Confirmed, Processing, Ready, Dispatched: one `return` movement per line at `orders.branch_id`, same quantity, reference = order number, reason = the cancel reason if any. Pending → Cancelled: none. For other moves `p_branch_id` must be null, else `order:bad_branch`.
8. Update `orders.status` (the `updated_at` trigger exists), insert `order_status_history (from, to, reason, changed_by = auth.uid())`, insert `audit_log (entity 'orders', entity_id, action 'order_status_change', new_values {from, to, branch_id, reason, number})`.
9. Return id and new status.

Refusal codes added: `not_found`, `bad_transition`, `bad_reason`, `reason_required`, `bad_branch`, `slip_not_approved`; reuses `out_of_stock`. Role refusals are 42501.

Confirm/Cancel are the only moves that write stock; Pending → Cancelled and the forward moves touch no stock (domain invariant 5). To be checked when writing: `stock_movements` has `created_by` and `reason` columns usable by `online_order` / `return`.

## App code
- `src/lib/orders/order.ts` (+ tests): `nextActions(order, role, branchIds)` (which buttons to show; presentation only), Zod schema for the action (id uuid, target status, reason ≤ 500, branch uuid), the new codes in `orderRefusal` (with the product name for out of stock), labels, and a mapper for the active-branch choices.
- `src/app/(admin)/admin/(app)/orders/[id]/actions.ts`: `changeOrderStatus` server action: `requireSection("orders")` and a role check (cashier refused) before any database call; validates with Zod; calls `rpc("change_order_status")` with the session client; maps errors to plain text (never database text); `revalidatePath` for the detail and list pages. No Drizzle.
- `[id]/page.tsx`: loads the branches the person may pick for a delivery Confirm (owner / online_staff: all active; branch_manager: their own, through the existing branch read) and renders a client component `order-actions.tsx`: one button per allowed move, a reason box (required for a Dispatched cancel), a branch select for a delivery Confirm, an inline confirm step for Cancel, and the "Payment slip not approved yet" note. Status history already renders.
- `orders/page.tsx`: remove the "status changes are not available yet" line.
- Before writing, read the Next.js 16 docs in `node_modules/next/dist/docs/` for server actions with `useActionState` and `revalidatePath`.

## RLS tests (`tests/rls/order-transitions.rls.test.ts`, existing `helpers.ts`)
Actors: anonymous, owner, branch_manager (own and other shop), online_staff, cashier, inactive. Test orders made through `place_order`; the bank flag set by the service role.
- Every allowed move per role and every refused one (wrong role, wrong branch, wrong order of statuses, final states, pickup vs delivery path); a refusal changes no status, history, audit or stock row.
- Confirm: movements, sign, reference and branch; delivery branch required, godown allowed, inactive refused, a manager's other branch refused; pickup branch mismatch; shortage on one of two lines refuses everything; inactive product still confirmable.
- Bank transfer: refused with null, submitted and rejected; allowed with approved.
- Cancel: `return` movements for each of the four statuses; none from Pending; stock on hand back to the start; the Dispatched reason rules and length limit.
- History and audit rows for every successful move (who, from, to, reason).
- Nobody can update `status`, `branch_id` or `payment_proof_status`, or insert movements, directly. A stale second call is refused.
- Cleanup: `cleanupTestOrders` / `cleanupTestProducts` must also remove the `online_order` and `return` movements and audit rows of test orders (movements are delete-by-service-role only, 003).

## Docs
`docs/domain.md` (access in 010, the column, the function, D1-D4, Q10 answered), `docs/roadmap.md` status, `tasks.md` ticks.

## Files touched
`src/db/schema/{enums,orders}.ts`, `supabase/migrations/*` (generated + `order_transitions`), `src/lib/orders/*` (+ tests), `src/app/(admin)/admin/(app)/orders/**`, `tests/rls/order-transitions.rls.test.ts`, `tests/rls/helpers.ts`, `e2e/*`, `docs/*`.

## As built (differences from the plan above)
- `change_order_status` returns `(changed_order_id, new_status)`, not `(order_id, status)`: those names would clash with table columns inside the function (same reason as `place_order` in 009).
- Out-of-stock at Confirm is raised by catching the `check_violation` of `private.lock_and_check_stock` in a sub-block and re-raising `order:out_of_stock` with the product id in DETAIL.
- The role refusals (42501) come before the order lookup for a null role or cashier; for the other roles an unreadable or missing order is `order:not_found`.

- App code: `nextActions`, `changeOrderStatusSchema`, `statusRefusal` (separate from the checkout `orderRefusal`) and `mapBranchChoices` are in `src/lib/orders/order.ts`. The detail columns now include `branch_id` and `payment_proof_status`. The server action rejects a cashier through `requireRole("owner", "branch_manager", "online_staff")`, and on an out-of-stock refusal reads the short product's name from the order's own lines.
- `order-actions.tsx` keeps the reason and branch in state, because a form resets itself after a server action and a refused submit would otherwise lose what was typed.
- The delivery branch list is read through the session client (`branches` is readable by any active staff) and only when a delivery Confirm needs it.
- The e2e (`e2e/order-status.spec.ts`) places its orders through `place_order`, not through the website form.

## Needs the owner
- Approval of the spec and P1-P9.
- A "yes" before the first `supabase db push` of the session (task 1), after a dry run; only against `STAGING_PROJECT_REF`.
