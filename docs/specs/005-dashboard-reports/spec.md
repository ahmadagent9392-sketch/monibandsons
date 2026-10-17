# 005 spec: Admin dashboard and reports

Status: **done (approved by owner 2026-10-17)**. Covers Plan 3 coverage items 6 (reports: daily, monthly, stock, branch comparison), 7 (admin dashboard) and the low-stock list promised under item 3. See `docs/roadmap.md`. Completes Milestone 1.

## Why
Owner and managers must see how each shop is doing without opening invoices one by one, and must see what is running out.

## Decisions (owner, 2026-10-17)
- D1 (domain.md Q14): reports are open to **owner** (all branches) and **branch_manager** (own branches). Cashier and online_staff get no reports.
- D2: the dashboard depends on the role.
  - owner / branch_manager: today's sales (total, invoice count, per branch), low-stock list for their branches, quick links.
  - cashier: today's sales and low stock of their own shop, quick links.
  - online_staff: quick links only, no sales or stock.
- D3: reports are on-screen pages with a filter and a **browser print** (A4). No CSV, no PDF, no new dependency.
- D4: the stock report shows **quantities only** (on hand, minimum, low). No money value.

## Confirmed by owner on approval (2026-10-17), built as written
- Days and months are counted in **Asia/Karachi time** (same as the invoice year, 004 D2).
- "Sales" means the invoice **total after discount**. Reports also show subtotal, discount and invoice count beside it.
- Branch comparison = sales per shop over a chosen period, shops only (godowns do not sell).
- A cashier sees the full low-stock list of their shop on the dashboard (they have no access to the report page).
- Reports have no cost or profit figures (no cost price yet, Q17).

## User stories
- As owner/manager I open the dashboard and see today's sales and what is low.
- As owner/manager I pick a date range and branch and see daily sales; pick a year and see monthly sales.
- As owner/manager I compare shops over a period.
- As owner/manager I see stock on hand per branch and the low-stock list, and print any report.
- As cashier I see my shop's sales today and low items. As online_staff I see links only.

## Acceptance criteria
- [x] Every figure comes from the database under the user's session; a manager never sees another branch's sales or stock, a cashier and online_staff cannot open any report page. (RLS tests and browser runs for owner, manager and cashier; for online_staff only the permission-map unit test, not a browser run.)
- [x] Sales totals are computed in Postgres (no row cap issue) and equal the sum of the invoices in the range. (RLS tests; on the demo data the dashboard, daily, monthly and branch reports all showed 99 invoices and Rs 316,702.00.)
- [x] A sale made at 00:30 Karachi time counts on that Karachi day, not the UTC day. (RLS tests.)
- [x] Daily and monthly reports include days/months with no sales as zero rows; a totals row is shown. (Unit tests and browser.)
- [x] Branch comparison lists every shop the user may see, including shops with no sales. (Browser, with a temporary empty shop.)
- [x] Stock on hand report lists products per branch with minimum and a low flag; low-stock report lists only low items. Both handle more than 1000 rows. (Browser, with 1050 rows.)
- [x] Bad or forged filter values (dates, branch id) fall back to defaults or are rejected; a forged `?branch=` never selects a branch outside the user's own. (Unit tests and browser.)
- [x] Dashboard content follows D2 for each of the four roles. (Browser; cashier, manager and online_staff only with zero figures, the owner also with demo data.)
- [ ] Each report prints on A4 without the header and navigation. (Built with `print:hidden` and an A4 `@page` rule; **nobody has opened the print preview**, so this is not verified. 005 was approved by the owner with this box open; not verified by Claude.)
- [x] RLS integration tests cover `sales_summary` for each role plus anonymous.
- [ ] Hand check by the owner on staging with demo data (`pnpm db:seed:demo`). The owner approved 005 on 2026-10-17; whether the Print check was done is not recorded.

## Out of scope
- Cashier closing report (bonus), CSV/PDF export, charts, stock value, cost/profit reports (Q17), product-wise sales ranking, returns, tax.

## Open questions (added to `docs/domain.md`)
- Q22: Should cashiers get a daily closing report later (bonus)?
- Q14 stays open for the cashier part of products/stock views only; reports are decided here.
