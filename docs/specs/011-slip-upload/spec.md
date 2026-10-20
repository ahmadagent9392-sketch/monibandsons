# 011 spec: Bank-transfer slip upload and review

Status: **built, waiting for the owner's approval (D1-D4 decided and P1-P10, N1-N3 approved 2026-10-20)**. Covers the rest of Plan 3 coverage item 11 (COD and bank-transfer slip upload; `docs/roadmap.md`). Builds on the orders from 009 and the `payment_proof_status` flag and Confirm gate from 010. The order board and alerts are 012, tracking 013, rate limits 014.

## Why
Since 010, a bank-transfer order can only be confirmed when `payment_proof_status = approved`, but nothing sets that flag, so bank-transfer orders can only be cancelled. The customer must be able to send the bank slip from the website, and the owner or a branch manager must be able to look at it and approve or reject it. Then staff confirm the order as usual.

## Decisions (owner, 2026-10-20)
- D1: the customer uploads in **two places**: an upload box on the checkout confirmation screen (right after placing a bank-transfer order), and a public **"Upload payment slip"** page where they enter the order number and phone number (for paying later).
- D2: after a **rejection** the customer may upload a new slip while the order is still Pending. Every slip and every decision is kept.
- D3: owner, branch_manager and online_staff may **see** the slip; only **owner and branch_manager** approve or reject it (domain.md slip table).
- D4: files may be **JPEG, PNG, WebP or PDF, up to 5 MB**.

## Proposed (owner to approve)
- P1: a slip is accepted only for a **Pending bank-transfer** order whose flag is empty (no slip yet) or `rejected` (D2). While a slip is `submitted` (waiting for review) or after it is `approved`, the website refuses a new one ("We already have your slip; we will contact you"). A COD order never takes a slip.
- P2: the order is found by **order number + phone number**. The phone is compared by its digits only (spaces, `+` and `-` ignored), so `0300-1234567` matches `0300 1234567`. `+92 300 …` does **not** match `0300 …`; the customer must type it as on the order. Any miss (no such order, wrong phone, COD, not Pending, slip already in) shows the same message, so the page does not reveal whether an order exists.
- P3: the file is checked on the server: size up to 5 MB, and the type from the file's first bytes (not only the name), so a renamed file is refused. It is stored in a **private** bucket; nobody can open it without a staff login.
- P4: an upload sets the flag to `submitted` and is recorded in the audit log. It does not change the order status and writes no status-history row (the slip is a flag, not a status).
- P5: staff see a **"Payment slip"** section on `/admin/orders/<id>`: the newest slip (picture shown in the page, PDF as an "Open PDF" link), when it came, and the earlier slips with their decision, reason, who and when. The link works for a few minutes only.
- P6: **Approve** and **Reject** buttons for owner and branch_manager (a manager only on orders of their own branches; a Pending delivery order with no branch yet is open to any manager, as in 010). Only the newest slip, only while it is `submitted` and the order is Pending. A reject reason is optional (up to 500 characters) and is shown to staff only. online_staff see the slip but no buttons.
- P7: Approve sets the flag `approved`, and the existing Confirm button then works (010 gate unchanged). Reject sets it `rejected`; the customer can upload again (D2). Each decision writes one audit-log row. Two reviewers at the same moment cannot both succeed (the second gets "This order has changed; reload the page").
- P8: an approval cannot be undone in 011. If a slip was approved by mistake, staff cancel the order (as for any other mistake after 010).
- P9: slips of a cancelled or completed order are kept; 011 deletes no slip (how long to keep them is open question 12).
- P10: the confirmation screen and the slip page tell the customer what happens next ("We will check your payment and call you"). The customer sees the review result only by phone for now; 013 tracking may show it later. No email or alert in 011 (012).

## User stories
- As a customer who just placed a bank-transfer order, I upload the photo of my bank slip on the confirmation screen.
- As a customer who paid later, I open "Upload payment slip", enter my order number and phone, and upload the slip.
- As a customer whose slip was rejected, I upload a better one.
- As owner or branch_manager I open a bank-transfer order, look at the slip and approve it, then confirm the order; or I reject it with a reason.
- As online_staff I can see whether a slip has come in and look at it, but I wait for a manager to approve it.

## Acceptance criteria
- [x] A customer can upload a JPEG, PNG, WebP or PDF slip up to 5 MB from the confirmation screen and from the slip page; the order's flag becomes `submitted`. (Browser; RLS tests for the functions.)
- [x] Wrong number, wrong phone, a COD order, a non-Pending order, or a slip already `submitted` / `approved` is refused with the same message and stores nothing (no file left in storage, no row). (RLS tests; action tests.)
- [x] A file over 5 MB, of another type, or renamed to look like an image is refused. (Unit and action tests.)
- [x] After a rejection the customer can upload again; both slips stay. (RLS tests; browser.)
- [x] Owner, branch_manager and online_staff can view the slip of an order they can read; cashier, an inactive user and anonymous cannot read the file or the rows. (RLS tests incl. storage.)
- [x] Owner and branch_manager (own branch, or a delivery order with no branch) can approve or reject; online_staff, cashier, inactive, anonymous and a manager of another branch cannot. (RLS tests; browser for the buttons.)
- [x] After Approve the order can be confirmed; with `submitted` or `rejected` it still cannot. (RLS tests; browser.)
- [x] Every upload and every decision writes one audit-log row; nobody can insert or change slip rows, the flag or the files directly. (RLS tests.)
- [x] RLS integration tests cover the new table, functions and bucket as anonymous, each staff role and an inactive user.
- [ ] Hand check by the owner on staging.

## Out of scope
- New-order or new-slip alerts, email, WhatsApp messages (012). Showing the slip result on the tracking page (013). Rate limits on the upload (014).
- Deleting old slips or a retention period (Q12). Undoing an approval. Several slips in one upload. Editing the bank details text (still placeholders, Q27). Partial payments, payment amounts or a payment ledger; checking the slip amount against the order total (staff look at it by eye). Payment gateways (out of Plan 3).
