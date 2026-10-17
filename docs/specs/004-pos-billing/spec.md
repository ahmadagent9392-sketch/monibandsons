# 004 spec: POS billing and numbered invoices

Status: **done (approved by owner 2026-10-17)**. Covers Plan 3 coverage items 4 (POS billing with permission-based discount) and 5 (numbered invoices, print / PDF). See `docs/roadmap.md`.

## Why
Counter sales must be recorded as numbered invoices and must take stock out of the branch in the same step. Reports (005) are built on invoices.

## Decisions (owner, 2026-10-17)
- D1 (domain.md Q5): the **cashier gives no discount**. branch_manager and owner may give any discount up to the subtotal. The discount is one amount on the whole invoice (paisa), not per line.
- D2 (Q4): invoice numbers are **per branch, reset every year**: `<BRANCHCODE>-<YYYY>-<NNNNNN>`, e.g. `SHOP-2026-000123`. The year is the year in Asia/Karachi. Each branch gets a short unique `code` (new field).
- D3 (Q4): **no GST / tax**. Prices are final.
- D4 (Q3): receipt is **80 mm thermal**, printed from the browser.
- D5: line total = quantity × unit price **rounded half-up to 1 paisa per line**. Total = sum of lines − discount.
- D6: **cash only**. The cashier enters the cash received; the receipt shows the change. No payment-method field.
- D7: **only shops can sell**. A godown is rejected.
- D8: the A4 invoice is a **real PDF download** with the shop name and a logo placeholder, until the client's logo is placed at `public/brand/logo.png`.

## Confirmed by owner on approval (2026-10-17)
- branch_manager may use POS (already wired in `permissions.ts`; domain.md Q14).
- A cashier sees only invoices of their own branch.
- Invoices are **immutable**: no edit, no void. Returns are a bonus; corrections go through a 003 stock adjustment.
- The price on an invoice line is the product's retail price at the time of sale (copied onto the line, with product name and unit).

## User stories
- As cashier/manager/owner I pick a shop, add products with quantities, enter the cash received and create the invoice.
- As manager/owner I can also give a discount.
- I print the 80 mm receipt and download the A4 PDF of an invoice.
- I see a list of invoices for my branch(es) and open any of them.

## Acceptance criteria
- [x] The price of every line comes from the database, never from the client. Totals are computed in the database function.
- [x] Creating an invoice writes the invoice, its lines and one `sale` stock movement per line (reference = invoice number) in one transaction. If anything fails, nothing is written and no number is used.
- [x] A sale that would take stock below zero is rejected (reuses 003's check).
- [x] A cashier who sends a discount above 0 is rejected by the database; the discount box is not shown to cashiers.
- [x] Discount ≤ subtotal; cash received ≥ total. Quantities have at most 3 decimals; junk is rejected.
- [x] Numbers follow D2, count up without gaps per (branch, year), and two sales at once get different numbers.
- [x] Godowns, inactive branches and inactive products are rejected.
- [x] Rounding follows D5 (for example 1.5 × Rs 3.33 = 5.00 after half-up: 1.5 × 333 = 499.5 → 500 paisa).
- [x] Nobody can insert, update or delete invoices, lines or counters directly; updates are blocked even for privileged roles.
- [x] Owner reads all invoices; manager and cashier read only their own branch; online_staff and anonymous read nothing.
- [ ] The receipt prints at 80 mm width; the PDF downloads at A4 with shop name, branch, number, date, lines, discount, total, cash and change. (The receipt page and the PDF download are tested by text and by a real PDF render; nobody has yet printed the receipt or looked at the PDF. **Owner to check by hand.** 004 was approved by the owner with this box open; not verified by Claude.)
- [x] RLS integration tests cover every new table and the RPC for each role plus anonymous, including the godown.

## Out of scope
- Returns / refunds / voiding invoices (bonus), tax, payment methods, partial payments and credit (udhaar), per-line discounts, discount approval flows.
- Barcode scanning (bonus), customer accounts, cashier closing report (005 bonus), reports (005).
- Emailing or WhatsApp-ing invoices.

## Open questions (added to `docs/domain.md`)
- Final client logo file and exact shop name / address text for the A4 header.
- Does the client want a per-branch discount limit later? (Built as unlimited for manager/owner.)
