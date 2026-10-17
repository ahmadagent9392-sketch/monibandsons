# 003 spec: Branch stock

Status: **review (built; waiting for owner approval)**. Covers Plan 3 coverage item 3 (see `docs/roadmap.md`). The low-stock list on the dashboard arrives in 005.

## Why
POS (004), reports (005) and online orders (010) all need stock on hand per branch, derived from an append-only ledger (`stock_movements`).

## Decisions (owner, 2026-10-17)
- D1 (domain.md Q15): quantities can be **fractional, up to 3 decimals** (`numeric(12,3)`). They are parsed from strings like money, never through floats.
- D2 (domain.md Q8): stock on hand **may not go negative**. Any movement that would take it below 0 is rejected by the database function. 004 sales reuse the same check.
- D3: purchases/receiving and adjustments are written by the **owner** (any branch) and the **branch_manager** (their own branches only). Cashier and online_staff cannot write stock.
- D4: stock on hand is visible to **owner, branch_manager and cashier**, each limited to their own branches (owner: all). Low-stock thresholds are set by owner and branch_manager. online_staff and anonymous see nothing.

## User stories
- As owner/manager I record a delivery received at a branch: several products with quantities, plus an optional reference (e.g. the supplier bill number).
- As owner/manager I adjust stock up or down with a required reason (damage, count correction). The adjustment is audit-logged.
- As owner/manager I set a low-stock threshold per product per branch.
- As owner/manager/cashier I see stock on hand for my branches, with low-stock items flagged and a "low only" filter.
- As owner/manager I see the movement history for a branch and product.

## Acceptance criteria
- [x] Stock on hand = sum of `stock_movements` for (branch, product). It is never stored and never updated.
- [x] A purchase has quantity > 0. An adjustment has quantity ≠ 0 and a non-empty reason. Quantities have at most 3 decimals; junk is rejected.
- [x] A movement that would make stock on hand negative is rejected and nothing is written.
- [x] Every adjustment writes an `audit_log` row (`stock_adjustment`: actor, branch, product, quantity, reason).
- [x] Receiving several lines is one transaction: all lines are written or none.
- [x] Purchases need an active branch and an active product.
- [ ] A product is **low** (built as proposed; the owner still confirms, domain.md Q18) when a threshold is set and on hand ≤ threshold. (**Proposed rule: owner to confirm.**)
- [x] Nobody can insert, update or delete `stock_movements` directly; writes go only through the RPCs. Updates are blocked even for privileged roles.
- [x] Managers and cashiers cannot read or write stock of a branch they are not linked to.
- [x] RLS integration tests cover every new table, the view and both RPCs for each role plus anonymous, including the other-branch case (the godown).

## Out of scope
- Branch-to-branch transfers (enum values `transfer_out` / `transfer_in` exist only for later).
- Purchase cost price, suppliers, purchase orders.
- Opening-stock bulk import (domain.md open question 9).
- Dashboard low-stock list (005), sale movements (004), online-order movements (010).
- Stock count / stocktake screens.

## New open questions (added to `docs/domain.md`)
- Should the purchase cost price be recorded when stock is received? (Needed for any profit report; not in Plan 3.)
