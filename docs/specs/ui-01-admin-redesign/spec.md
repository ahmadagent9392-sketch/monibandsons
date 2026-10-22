# UI-01 spec: Admin redesign (shell, dashboard with charts, shared UI)

Status: **done (approved by the owner 2026-10-22; no hand check was recorded with the approval)**. Approved by the owner 2026-10-21 (P1 to P10; P10 = fix the font and button bugs for the whole app); built 2026-10-22. This is a design track and **bonus** work, not a numbered roadmap feature and not part of the Plan 3 proposal. The owner asked for it on 2026-10-21. 015 (handover) is paused at `spec` until UI-01 is approved.

## Why
- The staff admin works, but it looks unfinished. The owner calls it awkward. It needs to look professional and be fully responsive.
- The owner menu is a single row of 11 text links, 669 px wide. On a phone it pushes the whole page sideways.
- The dashboard is text and tables only. There are no graphs and no sense of trend.
- The audit below found two styling bugs that make every admin page look worse than intended.

## Audit of the current admin (2026-10-21, before any change)
How it was checked: a production build (`pnpm build` + `next start -p 3100`) against staging. Each seeded role was logged in by a headless Edge script, which opened `/admin` and two or three section pages at 1440, 768 and 390 px wide (36 page views). It recorded HTTP status, load time, horizontal overflow, console errors and error alerts, and took full-page screenshots. The screenshots are not committed.

**Works:**
- All 36 views returned 200, with no console errors and no error alerts (`role="alert"`).
- Each role sees the sections decided in 005 D2 and 012 D2. The owner sees new orders, today's sales per shop, low stock and quick links. online_staff sees new orders and quick links only.
- The figures load: today's sales were Rs 0.00, since there are no demo sales today. Low stock lists the demo items, with "See low stock by branch".
- Load time per page is about 1.6 to 2.5 s (4.2 s for the first owner page). Most of this is round trips to the staging database.

**Broken or poor:**
1. **Wrong font everywhere.** `globals.css` has `--font-sans: var(--font-sans)`, which points at itself. The Geist font loaded in `src/app/layout.tsx` (`--font-geist-sans`) is never used, so the browser falls back to a serif font (Times).
2. **Outline "buttons" have no border.** Links styled with `buttonVariants({ variant: "outline" })` get both `border-transparent` (base) and `border-border` (variant), with no `cn()`/tailwind-merge between them, and the transparent border wins. Quick links, "Open the order board", the order tabs and others look like plain text.
3. **Owner nav overflows on phones.** At 390 px, owner pages are 669 px wide (the nav row), so the page scrolls sideways. The other roles have fewer links and just fit. Multi-word labels wrap onto two lines ("POS / billing").
4. **Mobile header is crowded.** The brand, the user name with role, and Sign out share one line at 390 px.
5. **The dashboard has no visual hierarchy.** It is a narrow column (max-w-4xl) of headings and tables. There are no KPI cards and no charts, and nothing compares today or this month with an earlier period. The colour is grey only.
6. **Plain loading state.** The whole staff shell waits behind a text-only "Loading…" fallback.

## Decisions (owner, 2026-10-21)
- D1: a separate design track (UI-01), not roadmap 016. Its own branch `feat/ui-01-admin-redesign` from `main`.
- D2: scope is a new shell, a new dashboard, and shared UI applied to every admin page. **No database change**: no migration, no RPC, no RLS change.
- D3: charts are SVG drawn on the server. No chart library and no client JS for charts, and they print.
- D4: brand colour is deep blue/indigo with slate greys.

## Proposed (owner to approve)
- P1: **Role visibility does not change.** Every dashboard block and nav item is decided by `src/lib/auth/permissions.ts` and the 005 D2 / 012 D2 rules, exactly as today. Every figure is read with the user's own session, so RLS decides the rows.
- P2: **Shell.**
  - Desktop (lg and up): a left sidebar with grouped sections and icons, and the user name, role and Sign out at the bottom.
  - Phone and tablet: a top bar with a menu button that opens a slide-in drawer.
  - The active section is highlighted.
  - The orders badge and its accessible name stay as in 012.
  - Nothing in the shell prints.
- P3: **Dashboard blocks.** Each block loads on its own, with a skeleton, so a slow block never holds the page.
  - KPI cards: today's sales, invoices today, average bill, month-to-date sales against the same days last month, and Pending orders.
  - "Sales, last 30 days" area chart.
  - "Sales by shop today" bar chart, only with more than one shop.
  - "Online orders by status" donut.
  - The new-orders card, low stock and quick actions.
  - online_staff sees no sales, as today.
- P4: **Average bill** = today's total ÷ today's invoices, rounded half-up to whole paisa; "—" when there are no invoices. **Month-to-date change** compares day 1 to today of this month with day 1 to the same day number of last month, cut at the end of last month if it is shorter. It shows "—" when last month's figure is 0.
- P5: **Shared components** used by every admin page: page header, data table (scrolls sideways inside itself on a phone, never the page), status badge, stat card, empty state and skeleton. Only the look changes. Queries, actions, labels and URLs stay the same, except where a heading's wording needs to change, which is listed in plan.md.
- P6: **Fix audit items 1 to 6** (items 1 and 2 as set out in P10).
- P7: **Reports** get the new header style only. Their A4 print keeps working (`ReportFrame` print rules stay).
- P8: **Light theme by default.** The dark tokens are kept in step, but no dark-mode switch is added.
- P9: **The admin theme is scoped to the admin.** The public site uses the same colour tokens (`--primary` and others) and the same `Button`. The indigo and slate tokens are therefore set on an `.admin-theme` class on the staff shell and the login page, not on `:root`, and the website keeps its colours.
- P10: **Audit bugs 1 and 2 are fixed for the whole app** (owner to confirm). They are bugs, not a design choice, and they affect the website too. The fix is `--font-sans: var(--font-geist-sans)`, plus `cn()` inside `buttonVariants` so the outline border shows. The visible effect on the website: Geist font instead of Times, and outline buttons gain their border. If the owner wants the website left exactly as it is, both fixes are limited to `.admin-theme` instead.

## User stories
- As the owner I open the dashboard and see today, this month and the last 30 days at a glance, with graphs.
- As any staff member I can use the admin on my phone without sideways scrolling, and the menu opens from a button.
- As a cashier or online_staff member I see the same information as before, in the new look.

## Acceptance criteria
- [x] No admin page scrolls sideways at 390 px for any role. (`e2e/admin-responsive.spec.ts`: every section of each of the 4 roles; plus a sweep of every admin page incl. new/edit/detail pages for the 4 roles at 1280/768/390 px, 0 flagged.)
- [x] The admin uses the Geist sans font, and outline buttons have a visible border. (Computed font Geist; seen in screenshots, also on the website.)
- [x] Desktop shows the sidebar. Phone shows the top bar, and the drawer opens and closes (also with Escape) and shows the same sections as the sidebar. (e2e per role.)
- [x] The dashboard shows the P3 blocks per role, with the same role visibility as before (e2e per role). (One addition, approved in the plan: a cashier also sees month-to-date and the 30-day chart for their own shop.)
- [x] The dashboard figures match `/admin/reports/daily` and `/admin/reports/monthly` for the same dates. (Checked against the daily report: month to date, last 30 days, today and last month. **The monthly report page was not compared.**)
- [x] Charts are SVG with a text summary for screen readers, and no chart library is in the client bundle. (No chart package, no `use client` in the chart code. **Not tried with a real screen reader.**)
- [x] The P4 helpers and the chart geometry have unit tests. (`dashboard.test.ts`, `scale.test.ts`, `status-tone.test.ts`, `nav-items.test.ts`, `new-orders.test.ts`; 1228 tests.)
- [x] The existing e2e specs pass (no selector changed). `pnpm check` and `pnpm build` pass. (Full `pnpm test:e2e` 12/12 before the last small colour edits; after them `admin-responsive` 8/8 and `order-board` re-run and passing, `pnpm check` 1228 and `pnpm build` green. The full suite was not re-run after those last edits.)
- [x] Report print preview still gives a clean A4 page. (Print media emulated at A4 width for the daily and stock reports: no sidebar, clean table. **Not tried in a real print dialog or on paper.**)
- [x] Lighthouse (performance and accessibility) on `/admin` is recorded. (Mobile profile, production build on this PC against staging, signed in as the owner: `/admin` performance 90, accessibility 100; also `/admin/branches` 88/100, `/admin/orders` 89/100, `/admin/pos` 89/100, `/admin/products` 88/100, `/admin/reports/daily` 88/100, `/admin/staff` 89/100, `/admin/stock` 91/100. LCP about 3 s, TBT 60 to 280 ms. About 180 KB of JavaScript per page.)
- [ ] Hand check by the owner on staging. (Not recorded: the owner approved on 2026-10-22 without saying a hand check was done.)

## Out of scope
- Any database change, new report, export, date-range picker on the dashboard, or real-time push.
- Redesigning the public website and the tracking page. Only the P10 bug fixes reach them, if approved.
- A dark-mode switch, an Urdu language version, or user-chosen dashboard layouts.
- Anything in the roadmap's out-of-scope list.
