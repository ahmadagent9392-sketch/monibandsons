# 010 spec: Order RPCs and the 7-status state machine

Status: **review (built 2026-10-19/20, waiting for the owner's approval; hand check pending)**. Covers the core of Plan 3 coverage item 12 (order management with 7 statuses, stock deducted on Confirmed and returned on Cancelled; `docs/roadmap.md`). First feature of Milestone 3; builds on the orders from 009 and the stock ledger from 003. The slip upload and review are 011, the order board and alerts 012, tracking 013.

## Why
Since 009, website orders arrive as **Pending** and staff can only read them. Staff must now confirm, prepare, hand over or dispatch, complete and cancel orders, and the stock must follow: deducted when an order is Confirmed, returned when a confirmed order is Cancelled. Every change must be safe (one transaction, role checked in the database) and traceable (status history and audit log).

## Decisions (owner, 2026-10-19)
- D1 (answers Q10): **Pending → Confirmed** is allowed for **owner**, **branch_manager** (orders of their own branches) and **online_staff** (any order).
- D2: a **delivery** order gets its branch **at Confirm**: staff pick an active branch (shop or godown) in the Confirm action, and the stock is deducted there. After Confirm the branch is fixed. A **pickup** order always uses the shop the customer picked.
- D3: 010 adds the bank-transfer flag `payment_proof_status` (submitted / approved / rejected; empty for COD) to orders, and Confirm checks it now. 011 adds only the slip upload and the approve / reject screen. Until 011, a bank-transfer order cannot be confirmed; it can only be cancelled.
- D4: the screen in 010 is a set of **status buttons on the existing order detail page** `/admin/orders/<id>` (with a reason box, and a branch choice when confirming a delivery). The order board, filters and alerts stay in 012.

## Proposed (owner to approve)
- P1: allowed moves, exactly as in `docs/domain.md`:
  - Pending → Confirmed or Cancelled.
  - Confirmed → Processing or Cancelled.
  - Processing → Ready or Cancelled.
  - Ready → Completed (**pickup only**) or Dispatched (**delivery only**) or Cancelled.
  - Dispatched → Completed or Cancelled.
  - Completed and Cancelled are final.
  - Nothing goes backwards and nothing skips a step. There is no "un-confirm". A mistake after Confirm is fixed by cancelling (stock returns) and placing a new order.
- P2: who may do what (the domain.md table, with D1 filled in):
  - Forward moves (Confirm, Processing, Ready, Dispatched, Completed) and cancelling a **Pending** order: owner, branch_manager, online_staff.
  - Cancelling a Confirmed, Processing, Ready or Dispatched order: owner and branch_manager only.
  - A branch_manager acts only on orders of their own branches. When confirming a delivery order they may only pick one of their own branches. Owner and online_staff may pick any active branch.
  - cashier, an inactive user and anonymous may do nothing.
  - The database function enforces all of this; hiding a button is only a convenience.
- P3: Confirm deducts one `online_order` stock movement per line at the order's branch (reference = the order number). If any line has too little stock there, the whole Confirm is refused with the product's name and nothing changes (stock never goes negative, 003 D2). A product that was made inactive after the order was placed can still be confirmed if there is stock.
- P4: cancelling a Confirmed, Processing, Ready or Dispatched order writes one `return` movement per line at the same branch, for the same quantity. Cancelling a Pending order changes no stock.
- P5: a reason is **required** when cancelling a Dispatched order (1 to 500 characters after trimming). For every other move the reason is optional (up to 500). The reason is shown in the status history.
- P6: every move writes one status-history entry (from, to, reason, who, when) and one `audit_log` entry (entity `orders`, action `order_status_change`, old and new status, branch and reason), in the same transaction as the status and the stock.
- P7: a bank-transfer order can be confirmed only when its `payment_proof_status` is `approved` (domain invariant 7). In 010 nothing in the app sets that flag (011 does), so the Confirm button shows "Payment slip not approved yet" instead. COD orders always have no flag.
- P8: two staff members acting on the same order at the same moment cannot both succeed: the order row is locked, and the second one is refused because the order has already moved ("This order has changed; reload the page").
- P9: the detail page shows only the buttons the person may use for that order's current status. Cancel and Dispatched → Cancel ask for confirmation in the page (a second click / a reason box), because they move stock. After a move the page shows the new status and history. The list page drops the note "status changes are not available yet".

## User stories
- As owner, branch_manager or online_staff I confirm a Pending COD order (picking the branch for a delivery order) and the stock at that branch goes down.
- As staff I move a confirmed order through Processing and Ready, then Completed for a pickup or Dispatched → Completed for a delivery.
- As owner or branch_manager I cancel a confirmed order and the stock comes back; cancelling a Dispatched order needs a reason.
- As anyone with order access I cancel a Pending order without any stock change.
- As the owner I can see later who changed each order's status and why (history and audit log).

## Acceptance criteria
- [x] Every move in P1 works for the roles in P2, and every other move or role is refused with a message and changes nothing (no status, history, audit or stock row). (RLS tests.)
- [x] Confirm writes one `online_order` movement per line at the right branch; stock on hand drops by the ordered quantities. A delivery order gets the chosen branch. (RLS tests; browser.)
- [x] Confirm with too little stock for any line is refused with the product's name and writes nothing. (RLS tests; browser.)
- [x] Cancel after Confirm writes one `return` movement per line and stock on hand is back where it was; cancelling a Pending order writes no movement. (RLS tests; browser.)
- [x] Cancelling a Dispatched order without a reason is refused; with a reason it succeeds and the reason is in the history and the audit log. (RLS tests; browser.)
- [x] A bank-transfer order cannot be confirmed unless `payment_proof_status = approved` (flag set by the service role in the tests). (RLS tests.)
- [x] A branch_manager cannot act on another branch's order, nor confirm a delivery order at a branch they do not manage; online_staff cannot cancel a confirmed order; cashier, inactive and anonymous can do nothing. (RLS tests; browser for the buttons shown per role.)
- [x] Nobody can change `status`, `branch_id` or `payment_proof_status` directly; only the function does. (RLS tests.)
- [x] The detail page shows only the allowed buttons per role and status, and the history shows each move with its reason. (Browser; e2e.)
- [x] RLS integration tests cover the new function and column as anonymous, each staff role and an inactive user.
- [ ] Hand check by the owner on staging.

## Out of scope
- Slip upload and slip approve / reject (011; 010 only adds the flag and the Confirm check). Order board, filters, new-order alerts, email, WhatsApp links (012). Customer tracking (013). Rate limits (014).
- Editing an order's lines, customer or address; partial cancels or partial deliveries; changing a pickup order's shop; changing the branch after Confirm; moving a status backwards; delivery fees (Q6); refunds or payment records; returns of a Completed order (a stock adjustment covers it, as for invoices).

## Open questions
- Q1 (existing): which branch should normally fulfil delivery orders. 010 lets staff pick per order (D2).
- Q6, Q7 (existing): delivery charges, a COD limit. Unchanged.
- Q10: answered by D1.
