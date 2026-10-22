# UI-01 plan: Admin redesign

Spec: `spec.md`. No database work: no Drizzle schema, migration, RPC, RLS policy or RLS test. Branch `feat/ui-01-admin-redesign`.

## Before writing code
- Read the relevant guides in `node_modules/next/dist/docs/` (layouts, `loading.tsx`, Suspense streaming, `usePathname`), as `AGENTS.md` says.
- Read the `@base-ui/react` `drawer` (or `dialog`) component, which is already installed (`node_modules/@base-ui/react/drawer`). No new runtime package is added.

## Theme (P9, P10)
- `src/app/globals.css`:
  - Add an `.admin-theme` block (and `.dark .admin-theme`) that overrides the shadcn tokens:
    - indigo `--primary`, `--ring` and `--sidebar-primary` (about `oklch(0.51 0.23 277)`)
    - slate `--background`, `--muted`, `--border` and `--sidebar`
    - `--chart-1..5`: indigo, teal, amber, rose, slate. Checked for contrast against the card and told apart by position and label, not by colour alone.
  - New tokens `--success`, `--warning` and `--info`, with `-foreground` pairs, registered in `@theme inline` so `bg-success` and the others exist.
  - P10 if approved: `--font-sans: var(--font-geist-sans)`.
- `src/components/ui/button.tsx` (P10 if approved): the `buttonVariants` result goes through `cn()`, so the variant border wins over the base `border-transparent`. The `Button` call sites keep working.

## Shell (P2)
- `src/app/(admin)/admin/(app)/layout.tsx`:
  - The root gets `admin-theme`.
  - Grid layout: `lg:grid-cols-[16rem_1fr]`.
  - `<aside>` sidebar: `hidden lg:flex`, sticky, full height.
  - `<header>` top bar: `lg:hidden`, with a menu button and the brand.
  - Main area: `min-w-0`, so wide tables never stretch the page.
  - The Suspense fallback becomes a skeleton of the shell.
- New `src/components/admin/shell/`:
  - `nav-items.ts`: pure. Maps `sectionsFor(role)` to groups (Overview: dashboard · Sales: pos, reports · Online: orders, inquiries, site · Stock: stock · Catalogue: products, categories · Admin: branches, staff) and to lucide icon names. Unit test: every `SectionKey` is in exactly one group.
  - `nav-link.tsx` (client): `usePathname()`. Active when the path is the section `href` or starts with `href + "/"`, except `/admin`, which matches only itself. It sets `aria-current="page"`.
  - `sidebar.tsx` (server): the nav list, then the user block and the Sign out form (`signOut` from `../login/actions`).
  - `mobile-nav.tsx` (client): a base-ui Drawer holding the same nav list, which closes on a link click and on Escape.
- Orders badge: the same `formatBadge`/`ordersNavLabel` calls and the same `data-testid="orders-badge"`. It is rendered in both the sidebar and the drawer. The e2e checks the visible one.
- Login page (`login/page.tsx`): `admin-theme` class and a centred card. The form is unchanged.

## Shared components (P5): `src/components/admin/`
- `page-header.tsx`: `{ title, description?, actions? }`, with an `h1` so e2e heading selectors still work.
- `data-table.tsx`: `<div class="overflow-x-auto rounded-lg border">` around the existing `<table>` markup, plus header and row classes. It is a wrapper, not a data grid, so each page keeps its own rows.
- `status-badge.tsx`: order status, using `statusLabel` from `src/lib/orders/order.ts` and a colour per status. It also covers the slip status.
- `stat-card.tsx`: label, value, optional `change` (`{ text, direction }`) and icon.
- `empty-state.tsx` and `skeleton.tsx`.

## Charts (D3): server components, no client JS
- `src/lib/charts/scale.ts`: `linearScale`, `niceTicks(max, count)`, `areaPath(points)`, `barRects(values, width, height, gap)` and `donutArcs(values, r, inner)`. All pure and unit-tested in `scale.test.ts`, including all-zero data and a single point.
- `src/components/admin/charts/area-chart.tsx`, `bar-chart.tsx` and `donut-chart.tsx`:
  - `<figure>` with an `<svg viewBox>` and `preserveAspectRatio`, at width 100%.
  - `role="img"` with an `aria-label` sentence (total, best day).
  - A `<title>` per point for hover text.
  - An `sr-only` `<table>` with the numbers.
  - Values come in as integer paisa, and axis and hover labels use `formatPaisa`. Floats are used only for pixel positions, never for money.

## Dashboard (P3, P4): `src/app/(admin)/admin/(app)/page.tsx`
- `src/lib/reports/dashboard.ts` (pure, unit-tested):
  - `averageBillPaisa(total, count)`: half-up integer, `null` when count is 0.
  - `monthToDateRanges(today)`: this month and the same span of last month, cut at the end of last month if it is shorter.
  - `percentChange(current, previous)`: `null` when previous is 0.
  - `last30Days(today)`: from/to, using `eachDay` from `period.ts`.
- Data calls, all with the session client:
  - `fetchSalesSummary` with `grain:"total"` for today, `grain:"day"` over the last 30 days, and `grain:"total"` for this and last month-to-date.
  - `fetchLowStock` (`LOW_LIMIT` unchanged) and `fetchNewOrderCounts`.
  - New `countOrdersByStatus(supabase)` in `src/lib/orders/new-orders.ts`: one head-count query per status, the same pattern as the board tab counts. It returns `null` on any error.
- Each block is an async server component inside its own `<Suspense fallback={<Skeleton/>}>`. `connection()` and `<AutoRefresh />` are kept.
- Role layout:
  - owner and branch_manager: the KPI row (4 sales + Pending), 30-day area chart, shop bar chart (more than one shop), orders donut, new-orders card, low stock and quick actions.
  - cashier: the 4 sales KPIs, the 30-day chart for their shop, low stock (limit 50) and quick actions. No orders block, as today.
  - online_staff: Pending KPI, slips KPI, orders donut, new-orders card and quick actions.
- Error and empty states keep today's wording ("Could not load …", "Nothing is low.", "You are not linked to a shop yet…").

## Other pages (P5, P7)
The same mechanical change on every page under `src/app/(admin)/admin/(app)/`:
- The `<main className="mx-auto … max-w-4xl px-4 py-10">` + `<h1>` + `<p>` block becomes `<main className="mx-auto w-full max-w-6xl p-4 lg:p-8">` with a `<PageHeader …>`.
- Tables are wrapped in `<DataTable>`, and status text becomes `<StatusBadge>`.
- No query, action, label or URL changes.
- `reports/report-frame.tsx`: uses `PageHeader` visually, keeps `@page` and the `print:` classes.

Representative files: `orders/page.tsx`, `orders/[id]/page.tsx`, `stock/page.tsx`, `pos/page.tsx`, `products/page.tsx`, `reports/report-frame.tsx`.

## Wording changes
None planned. If one turns out to be needed, it is listed here and the e2e selector is updated in the same commit.

## Tests
- Unit: `scale.test.ts`, `dashboard.test.ts`, `nav-items.test.ts`, and `countOrdersByStatus` with a fake client.
- E2E: new `e2e/admin-responsive.spec.ts`, which for each of the 4 roles at 390 px checks:
  - `/admin` has `scrollWidth <= innerWidth`
  - the menu button opens the drawer, which lists the role's sections
  - at 1440 px the sidebar is visible
  - the owner's orders badge is present when there are Pending orders
  The existing 9 specs must still pass.
- No RLS tests, because there is no new table or RPC.

## Risks
- base-ui Drawer API details: read the installed package before use.
- Rendering the badge twice (sidebar and drawer) could make `getByTestId("orders-badge")` match two elements in the existing e2e. Either the drawer content mounts only when open (base-ui default), or the selector is scoped. Check in T3.
- Dashboard: 5 to 12 small queries per load, all in parallel and streamed. Measure the page time against the audit's 1.6 to 2.5 s.

## As built
- Task 4: `data-table` has no sticky header (it cannot stick inside an `overflow-x-auto` box); it has a header band, dividers and zebra rows. `status-badge.tsx` also exports a generic `Badge`, used for the "Slip to review" marker so the board's wording is unchanged. Status tone lives in `src/lib/orders/status-tone.ts` so it can be unit-tested.
- Task 5: added `--chart-6` and `--chart-7` (sky, green) because 7 order statuses need 7 slices; the legend names each slice, so colour is never the only signal. `src/lib/charts/format.ts` holds the short axis labels (`compactRupees`, `shortDayLabel`). Charts take `format` and `axisFormat` functions from the page, so money is always shown through `formatPaisa`. The bar chart is vertical with names cut at 12 characters (full name in hover text and the table).
- Task 6: the KPI row is Today's sales (with the invoice count as its hint), Average bill, Month to date (with the change pill) and Pending orders, so "Invoices today" is not a card of its own. `countOrdersByStatus` became `fetchOrdersDashboard` (7 status counts + slips, null on any error). The quick-actions row is now buttons in the page header: New sale (pos roles), Receive stock (owner, branch_manager), Order board (orders roles); the sidebar replaces the old all-sections link list. A cashier now also sees month-to-date and the 30-day chart for their own shop (RLS limits the rows); this follows the approved plan and is easy to cut if the owner prefers today only. Design pass: `StatCard` (tinted icon chip, change pill, optional link), `Panel` with header/footer, greeting line, low-stock level bar (hidden on phones), empty states. Bug found and fixed on the way: the screen-reader tables in the charts (`sr-only` on a `<table>`) ignored the clipping and made the page 711 px wide; they are now wrapped in an `sr-only` div.
- Task 7: applied with a scratch script (not committed) for the regular pages (headers, tables, empty messages, colour tokens, form pages in a card, filter bars as a toolbar card) and by hand for POS (cart and search in one card, sticky checkout card), invoice detail, order detail (two columns: customer, products and history on the left, slip review and status actions on the right, each their own card), inquiries (cards with a New/Handled badge), the website page, the reports index (icon cards), `ReportFrame` (print rules kept), the login page (brand mark) and the error and not-allowed pages. Status text became badges (Active/Deactivated, On/Off, Low/OK, Pending, New/Handled). Logic, queries, actions, field names and visible button/label text are unchanged; the `Now: <status>` text is kept because the e2e specs read it. Three layout bugs found by the 390 px sweep and fixed centrally: the content column is `*:min-w-0` (a wide table made `main` wider than the screen), `DataTable` is `relative` (a visually hidden table header escaped its scroll box), and `Panel` clips a flush table to its rounded corners. `BarChart` got a `width` prop (320 in a narrow column).
- Task 8: the new spec reads `.env.local` itself (the others get the test password through `tests/rls/helpers`; without it sign-in silently failed with an empty password). Dashboard action links are matched by exact name because the orders panel also has "Open the order board". The new-orders badge check stays in `order-board.spec.ts`. Lighthouse numbers are in the spec. Fixes it drove: `--destructive` is darker inside `.admin-theme` (red text on a pale red tint was 3.85:1), a new `danger` colour pair (`bg-danger text-danger-foreground`) for the Low/Cancelled badges and the "down" change pill, and the active order tab's count is 90% opacity instead of 80%.
- Scratch tools used and not committed: the audit and sweep scripts, `restyle.py` (the regular-page restyle) and the throwaway order spec. The Lighthouse run uses `pnpm dlx lighthouse@12` with the owner's session cookie in an extra header; it is not a project dependency.

## Not verified (UI-01 as a whole)
- The owner's hand check on staging (spec, last box).
- A real phone, a real printer, a screen reader.
- Dark colours (written and kept in step, but there is no switch to show them).
- The "+x% vs last month" pill with real numbers (last month has no sales on staging; the arithmetic is unit tested) and a branch manager with several shops.
- The new-orders badge inside the phone drawer; the monthly report compared with the dashboard.
- The full e2e suite after the last colour edits (the two affected specs were re-run).
