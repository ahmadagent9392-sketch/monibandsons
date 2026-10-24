# QA-01: Admin acceptance test

Status: spec (waiting for owner approval). Asked for by the owner on 2026-10-22. Not part of the Plan 3 proposal; it is a test-and-fix track before the website review. Feature 015 (handover) is paused until QA-01 is done.

## Why
Features 000 to 014 and UI-01 were each approved with no hand check and with "not verified" items. The owner wants proof that every admin feature works for every role, real bugs fixed, and limitations listed.

## Rules
- Real bugs: fix them, each with a regression test (unit, RLS or e2e).
- Out-of-scope or bonus gaps (see `docs/roadmap.md`): list only, build nothing.
- Improvements (owner, 2026-10-24): small in-scope ones (clearer messages, validation, empty states, UI polish, missing tests; no schema change, no new feature or rule) are fixed in their own commit. Bigger ones are listed with a short proposal for the owner.
- Missing business rule: add to "Open questions" in `docs/domain.md`; never invent one.
- Any migration: hand-written, and ask the owner before each staging `db push`. Never production.
- All runs against staging with the seeded test users. Temp data uses the `rls-tmp-e2e-` prefix and is removed.

## Access matrix (from `src/lib/auth/permissions.ts`)
| Section | Owner | Branch manager | Cashier | Online staff |
|---|---|---|---|---|
| Dashboard | yes | yes | yes | yes |
| POS (sale, invoices, receipt) | yes | yes | yes | no |
| Stock (view) | yes | own branches | own branches | no |
| Stock write (receive, adjust, thresholds) | yes | own branches | no | no |
| Reports | yes | own branches | no | no |
| Orders (list, detail) | yes | yes | no | yes |
| Order confirm / status | yes | yes (own branches) | no | yes |
| Slip approve / reject | yes | yes | no | no |
| Products, categories, branches, staff | yes | no | no | no |
| Inquiries, website content | yes | no | no | no |
| POS discount | any up to subtotal | any up to subtotal | none | n/a |

Every "no" must show `/admin/not-allowed` for pages and be refused by the server action and by RLS. Anonymous visitors go to `/admin/login`.

## Test areas and acceptance criteria
- [ ] **A. Access**: every role x every admin URL gives the matrix result; anonymous is redirected.
- [ ] **B. Catalogue and setup**: owner creates and edits a category, product (price in paisa, image), branch and staff user; validation errors show (empty name, negative or fractional price, duplicate name or slug, bad phone); non-owners are blocked.
- [ ] **C. Stock**: receive raises on hand; adjust needs a reason and writes the audit log; stock cannot go negative; threshold gives Low badge and low-stock report; manager sees only own branches; cashier read-only.
- [ ] **D. POS**: cashier cannot discount; manager and owner discount up to the subtotal and not above; invoice number `<CODE>-<YYYY>-<NNNNNN>`; stock drops by the quantity sold; receipt and A4 PDF open; invoices are immutable.
- [ ] **E. Reports and dashboard**: daily, monthly, stock, low-stock and branch reports agree with each other and with the dashboard for the sales just made; a manager sees only own branches.
- [ ] **F. Orders**: pickup Pending -> Confirmed -> Processing -> Ready -> Completed; delivery goes through Dispatched; Confirm deducts stock; Cancel returns it; cancelling a Dispatched order needs a reason and owner or manager; bank-transfer order cannot be Confirmed before the slip is approved; new-order badge and dashboard card show.
- [ ] **G. Inquiries and website content**: owner sees and marks inquiries handled; banners and featured products save and show on the home page.
- [ ] **H. Cross-cutting**: no console errors; no sideways scroll at 390 px; double-submit does not create two records; empty states; back button; expired session redirects to login.

## Findings (filled in during tasks 2 to 7)
| # | Area | What | Type (bug / improvement / limitation / out of scope / client question) | Status |
|---|---|---|---|---|

## Out of scope (listed, not built)
Branch transfers, sales returns, barcodes, cashier closing report, payment gateway, automatic WhatsApp or SMS, customer accounts, Urdu, credit ledgers.

## Not verifiable by Claude (will be reported as such)
A real printer, real phones, real email (SMTP settings are not in `.env.local`), a real Sentry project, anything on production.
