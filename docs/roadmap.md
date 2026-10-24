# Roadmap: Plan 3 (PKR 120,000)

Status values:
- `todo`: not started
- `spec`: spec written
- `building`: in progress
- `review`: built, waiting for approval
- `done`: merged and approved

Rule: one feature at a time. Feature N+1 starts only after feature N is `done`.
Items marked **bonus** are not promised in the proposal and can be cut if time runs short.

## Plan 3 coverage (proposal feature → roadmap item)
Every feature promised to the client must map to at least one roadmap item. Nothing may be dropped silently.

| # | Proposal feature | Delivered by |
|---|---|---|
| 1 | Foundation, user roles, branches | 000, 001 |
| 2 | Products and categories | 002 |
| 3 | Branch stock: purchase, adjustment, low-stock warning | 003 (+ low-stock list in 005) |
| 4 | POS billing with permission-based discount | 004 |
| 5 | Numbered invoices (print / PDF) | 004 |
| 6 | Reports: daily, monthly, stock, branch comparison | 005 |
| 7 | Admin dashboard | 005 |
| 8 | Business website with 3 division pages and contact/inquiry | 007 |
| 9 | Online product catalogue | 006 |
| 10 | Cart and order form (pickup / delivery) | 009 |
| 11 | COD and bank-transfer slip upload | 009, 011 |
| 12 | Order management with 7 statuses (stock deducts on Confirmed, returns on Cancelled) | 010, 012 (orders start arriving in 009, Milestone 2) |
| 13 | Customer tracking page (order number + phone, no login) | 013 |
| 14 | New-order alerts | 012 |
| 15 | Setup, backup, training, handover | 000, 014, 015 |

## Features

| # | Feature | Milestone | Status |
|---|---|---|---|
| 000 | Foundation: repo, Next.js, Supabase config, docs, typecheck/lint/test | 1 | done |
| 001 | Auth, roles, branches, RLS + RLS test harness, Drizzle setup | 1 | done |
| 002 | Products and categories | 1 | done |
| 003 | Branch stock: purchase/receiving, adjustments, low-stock threshold | 1 | done |
| 004 | POS billing, discounts, numbered invoices (receipt + A4 PDF) | 1 | done |
| 005 | Admin dashboard + reports | 1 | done |
| 006 | Public online catalogue | 2 | done |
| 007 | Business website: division pages, contact/inquiry form | 2 | done |
| 008 | Website content admin (**bonus**) | 2 | done |
| 009 | Cart + order form (pickup/delivery, COD/bank transfer) | 2 | done |
| 010 | Order RPCs: 7-status state machine, stock on Confirmed/Cancelled | 3 | done |
| 011 | Bank-transfer slip upload + review | 3 | done |
| 012 | Staff order board + new-order alerts | 3 | done |
| 013 | Customer order tracking page | 3 | done |
| 014 | Hardening: backups, rate limits, monitoring, performance | 3 | done |
| 015 | Handover: accounts in client's name, training, user guide | 3 | todo |

### Design track (bonus, outside the numbered list)

| # | Item | Status |
|---|---|---|
| UI-01 | Admin redesign: sidebar shell, dashboard with charts, shared UI (no database change) | done |
| QA-01 | Admin acceptance test: every admin feature x every role, bugs fixed, limitations listed | spec |

- QA-01 was asked for by the owner on 2026-10-22, before the website review. Spec, plan and tasks are in `docs/specs/qa-01-admin-acceptance/`, on branch `qa/01-admin-acceptance`. **015 (handover) is paused** until QA-01 is done. Out-of-scope and bonus gaps found are listed for the owner, not built.

- Asked for by the owner on 2026-10-21. It is not part of the Plan 3 proposal. UI-01 was approved by the owner on 2026-10-22 (no hand check recorded) and merged into main. **015 (handover) can resume**: its spec waits on branch `feat/015-handover` for the owner to approve it, so the user guide and training show the final look.
- Spec, plan and tasks are in `docs/specs/ui-01-admin-redesign/`, on branch `feat/ui-01-admin-redesign`.

### Feature details

**000: Foundation** (done)
- Next.js app, route groups, Vitest, Supabase CLI config and the project docs.
- Note: the Docker-era `db:*` scripts were removed in feature 001.

**001: Auth, roles, branches** (done; spec, plan and tasks in `docs/specs/001-auth-roles-branches/`)
- Roles: `owner`, `branch_manager`, `cashier`, `online_staff`.
  - `online_staff` handles online orders only. They cannot access POS, reports or stock adjustments.
- Branches table. Staff profiles link each user to a role and a branch.
- RLS on every table.
- Seeded test users on staging, one per role, plus anonymous access.
- Vitest RLS integration-test harness (see `docs/setup.md`).
- Drizzle setup:
  - `src/db/schema/*.ts`, one file per area
  - `drizzle.config.ts` with `out: "./supabase/migrations"`
  - server-only DB client
- Required tasks in 001's `tasks.md` (carried over from the docs alignment):
  - (a) Update `.claude/settings.json` so `supabase link` and `supabase db push` are **ask** rules. Never a blanket allow. Replace the current deny rules.
  - (b) Add `STAGING_PROJECT_REF` and `DATABASE_URL` (direct connection, server-only) to `.env.example`.
  - (c) Remove the Docker scripts `db:start`, `db:stop`, `db:reset` and `db:types` from `package.json`, and add `db:generate` (`drizzle-kit generate`).
- Packages and config needed (install in 001, not before):
  - runtime: `drizzle-orm`, `postgres` (driver), `@supabase/supabase-js`, `@supabase/ssr`, `zod`, `server-only`
  - dev: `drizzle-kit`, `dotenv` (only if drizzle.config needs it to load `.env.local`)
  - files: `drizzle.config.ts`, `src/db/index.ts` (server-only), `src/db/schema/`, `src/lib/supabase/{server,client}.ts`, Next.js proxy/middleware for session refresh, `.env.example` additions
  - shadcn/ui init (deferred from 000)

**002: Products and categories** (done; spec, plan and tasks in `docs/specs/002-products-categories/`)
- Categories, products, units and retail prices, stored as integer paisa. One price everywhere; owner-only admin.
- Product images go to Supabase Storage (public `product-images` bucket).
- `audit_log` table and price-change trigger (reused by 003).
- Barcodes: **bonus**.

**003: Branch stock** (done; spec, plan and tasks in `docs/specs/003-branch-stock/`)
- Stock on hand per branch is derived from `stock_movements`.
- Purchase/receiving movements.
- Adjustments with a required reason, written to the audit log.
- Low-stock threshold per product per branch.
- Branch-to-branch transfers are **out of scope** (see below).

**004: POS billing and invoices** (done; spec, plan and tasks in `docs/specs/004-pos-billing/`)
- Invoice RPC: creates the invoice, its lines and the `sale` movements in one transaction.
- Permission-based discount: cashier none, branch_manager and owner any amount up to the subtotal.
- Numbered invoices: `<BRANCHCODE>-<YYYY>-<NNNNNN>`, per branch, reset yearly. No tax. Cash only. Shops only.
- 80 mm receipt print.
- **Numbered A4 PDF invoice** with shop name and logo.
- Returns: **bonus**.

**005: Admin dashboard and reports** (done; spec, plan and tasks in `docs/specs/005-dashboard-reports/`)
- Reports open to owner and branch_manager; dashboard content depends on the role; screen + browser print only; stock report is quantities only.
- Dashboard: today's sales, low-stock list, quick links.
- Reports:
  - daily sales
  - **monthly sales**
  - stock on hand
  - low stock
  - **branch-wise comparison**
- Cashier closing report: **bonus**.

**006: Public online catalogue** (done; spec, plan and tasks in `docs/specs/006-public-catalogue/`)
- SEO pages, category browsing and search, product detail.
- Shows "in stock" / "out of stock" only (any active branch above 0, interim until Q1), plus the retail price.
- Reads through three anonymous-safe database functions; cached about 5 minutes. Sitemap and robots included.

**007: Business website** (done; spec, plan and tasks in `docs/specs/007-business-website/`)
- Home and about pages. All text and the WhatsApp number are placeholders in `src/content/site.ts` until the client supplies the real text (Q24).
- **3 division pages:**
  - Munzir and Sons Associates
  - The Solution Hub
  - Munzir and Sons Social Media Services
- Branches with contact details and map.
- WhatsApp click-to-chat link.
- **Contact/inquiry form:** stored in the DB (through `submit_inquiry`) and viewable in admin by the owner only, with a new / handled flag. No email alert (Q25); rate limits come in 014.

**008: Website content admin (bonus)** (done, approved 2026-10-19; spec, plan and tasks in `docs/specs/008-website-content-admin/`)
- Banners, featured products and image upload. Owner only; shown on the home page only.
- Up to 5 banners and 8 featured products on the home page. A save in `/admin/site` shows on the next home page load. Real banner pictures and text come from the client (Q26).

**009: Cart and order form** (done, approved 2026-10-19; spec, plan and tasks in `docs/specs/009-cart-order-form/`)
- Guest checkout: name, phone, address.
- **Pickup or delivery** choice.
- Payment method: COD or bank transfer.
- Every order is created as **Pending**.
- **Delivered in Milestone 2, but staff can only fully process these orders in Milestone 3.**
  - In M2, orders arrive as Pending and are visible to staff.
  - These parts arrive in M3: confirm/cancel with stock movements (010), slip review (011), the order board and alerts (012), and tracking (013).
- As built: pickup at an active shop the customer picks; delivery has no branch until staff assign one; no delivery fee (confirmed by phone); in-stock products only, nothing reserved; read-only `/admin/orders` for owner, branch_manager and online_staff. Bank details are placeholders until the client gives them (Q27).

**010: Order RPCs and state machine** (built 2026-10-19/20, status `done`, approved by the owner 2026-10-20 with no hand check recorded; spec, plan and tasks in `docs/specs/010-order-state-machine/`)
- Owner decisions: online_staff may confirm (Q10); a delivery order gets its branch at Confirm; 010 adds the `payment_proof_status` flag (011 adds the upload and review); status buttons on the order detail page (the board is 012).
- 7 statuses: Pending, Confirmed, Processing, Ready, Dispatched, Completed, Cancelled (see `docs/domain.md`).
- **Stock is deducted when an order moves to Confirmed** (`online_order` movement).
- **Stock is returned when a Confirmed, Processing, Ready or Dispatched order is Cancelled** (`return` movement).
- Cancelling a Dispatched order is allowed for owner/branch_manager only, and a reason is required.
- A bank-transfer order cannot be Confirmed until its slip is approved.
- There is no reservation step.
- Every status change goes into the audit log.

**011: Bank-transfer slip upload and review** (built 2026-10-20, status `done`, approved by the owner 2026-10-20 with no hand check recorded; spec, plan and tasks in `docs/specs/011-slip-upload/`)
- Owner decisions (2026-10-20): upload on the confirmation screen and on a public page (order number + phone); re-upload after a rejection; owner, branch_manager and online_staff see the slip; JPEG/PNG/WebP/PDF up to 5 MB.
- The customer uploads a slip to Supabase Storage.
- `payment_proof_status` on the Pending order: `submitted` → `approved` / `rejected`.
- This is a flag on the order, not an extra status.
- Staff review screen. Only owner and branch_manager may approve or reject a slip.

**012: Staff order board and new-order alerts** (built 2026-10-20, status `done`, approved by the owner 2026-10-20 with the real email still unsent and no hand check recorded; spec, plan and tasks in `docs/specs/012-order-board-alerts/`)
- Owner decisions (2026-10-20): email over SMTP with a Gmail app password; dashboard card + menu badge + 60 s auto-refresh; filtered board with a next-step button per row; WhatsApp link 03xx -> 923xx. No database change. **The real email has not been sent yet:** the SMTP settings are not in `.env.local`.
- Order list per branch with status actions. Roles per action follow the table in `docs/domain.md`.
- New-order alerts:
  - alert on the admin dashboard
  - **email** through a small transactional email service (e.g. Resend), sent to the owner's email for now; the final recipient is a client question
  - **WhatsApp click-to-chat link** to the customer. This is not the WhatsApp Business API.

**013: Customer tracking page** (built 2026-10-21, status `done`, approved by the owner 2026-10-21 with no hand check recorded; spec, plan and tasks in `docs/specs/013-order-tracking/`)
- Owner decisions (2026-10-21): status, dated timeline and order summary; staff reasons never shown; form post only (the phone is never in a link); links from the confirmation screen and the footer.
- The customer enters the order number and phone number; no login.
- Shows the current status and its history.

**014: Hardening** (built 2026-10-21, status `done`, approved by the owner 2026-10-21 with the official Supabase advisors not run, the real Sentry project not created and no hand check recorded; spec, plan and tasks in `docs/specs/014-hardening/`)
- Owner decisions (2026-10-21): rate limits in the database with the five public functions made server-only; recommend Supabase Pro plus a backup/restore runbook (no scheduled job); Sentry free plan; performance = advisors + Lighthouse + known warning + error pages.
- As built: `rate_limit_hits` + `check_rate_limit`; the five public write and lookup functions are server-only and the four public actions limit by visitor address (and by typed order number for tracking and slips); Sentry (browser part loaded only with a DSN) with scrubbing; error pages; `Date.now()` warning fixed; backup and restore runbook in `docs/operations.md` (Pro plan recommended; nothing scheduled). **Not done or not verified:** the official Supabase advisors, checkout and slip limits in a browser, a real Sentry project, any restore, anything on production (see the 014 plan).
- Open for the client: production plan and who pays (Q28), Sentry alert recipient (Q29), who makes the weekly off-site copy (Q30).

**015: Handover**
- Supabase, Vercel and domain accounts in the client's name.
- Set `NEXT_PUBLIC_SITE_URL` in Vercel to the real domain (sitemap, robots and canonical links use it; it defaults to `http://localhost:3000`).
- Staff training and a short user guide.

## Milestones and payments
| Milestone | Payment (PKR) | Share | Features | Must be demo-able on staging before payment |
|---|---|---|---|---|
| 1 | 48,000 | 40% | 000–005 | Each role logs in and sees only what it may. Add products. Receive stock and adjust it. Make a POS sale with a discount. Print the receipt and the A4 PDF invoice. Dashboard and the daily/monthly/stock/branch reports show the demo data. |
| 2 | 36,000 | 30% | 006, 007, 009 (+ 008 bonus) | Public site with the catalogue, 3 division pages and branch/contact pages. Submit an inquiry and see it in admin. Add to cart and place a COD and a bank-transfer order (pickup and delivery). Both arrive as **Pending** and are visible to staff; processing them comes in M3. |
| 3 | 36,000 | 30% | 010–015 | Approve a slip and confirm the order. Move an order through every status: delivery via Dispatched, pickup straight from Ready to Completed. Watch stock deduct on Confirmed and return on Cancel, including a Dispatched cancel with its reason. New-order alert by email and on the dashboard. Track an order by number + phone. Backup in place, accounts handed over, training done. |

## Out of scope for Plan 3 / later add-ons
Not promised in Plan 3. Each needs a separate quote.
- Branch-to-branch stock transfers. The schema keeps `transfer_out` / `transfer_in` in the movement-type enum so transfers can be added later without a redesign.
- Payment gateway (JazzCash / Easypaisa).
- Automatic WhatsApp / SMS messages through an API.
- Courier live tracking.
- Dealer portal.
- Online stamp-paper approval.
- FBR integration.
- Customer accounts / login.
- Urdu language.
- Partial payments / udhaar (credit) ledgers.

## Feature folder template
```
docs/specs/NNN-name/
  spec.md   what + why, user stories, acceptance criteria (checkboxes), out of scope   (owner: you)
  plan.md   Drizzle schema, SQL migrations (RLS/RPC/triggers), routes, files to touch  (Claude drafts, you approve)
  tasks.md  5–10 tasks, each with a "done when" line                                 (one task per session)
```
Every feature that adds a table or an RPC must include RLS integration tests in its `tasks.md`.

## Deferred
- Playwright golden-path tests: deferred to 004, when the first golden path (a POS sale) exists.
- A Claude Code hook that runs typecheck after edits: optional.
