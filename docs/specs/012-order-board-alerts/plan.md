# 012 plan: Staff order board and new-order alerts

Status: **built (see "As built" at the end); waiting for the owner's review.**

## Approach
No database change (P1). Everything is app code on top of 009-011.
- The board and the counts read `orders` with the viewer's **session client**, so RLS (`private.can_read_order`) decides what each role sees. No Drizzle (it would bypass RLS).
- Row buttons post to the existing `changeOrderStatus` action (`orders/[id]/actions.ts`), which calls `change_order_status`; the function re-checks everything (010).
- The email is sent from the public `placeOrder` action with `after()` from `next/server`, so the customer's response is not delayed and a failing send cannot undo or hide the order (P4). Read `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md` first (it runs after the response, also for server actions; check how it behaves on Vercel).
- Auto-refresh is a small client component calling `router.refresh()` every 60 s while the tab is visible (D2). No Realtime.

## App code
- `src/lib/env.ts`: `getMailEnv()`: Zod schema for `SMTP_HOST`, `SMTP_PORT` (number), `SMTP_USER`, `SMTP_PASS`, `ORDER_ALERT_EMAIL` (email); returns `null` when any is unset, so a missing setting never breaks a page. Server-only.
- `src/lib/notify/order-email.ts` (`server-only`, + tests):
  - `buildOrderAlertEmail(order, siteUrl)`: pure; subject `New order WEB-2026-000123 (Rs 4,500)`, plain text and simple HTML with the P3 fields (customer text HTML-escaped) and the link `${NEXT_PUBLIC_SITE_URL}/admin/orders/<id>`.
  - `sendOrderAlert(order)`: reads `getMailEnv()`; `null` → `console.warn` and return; otherwise a nodemailer SMTP transport (`secure` when port 465), from = `SMTP_USER`, to = `ORDER_ALERT_EMAIL`. Never throws; logs the error message only (no settings, no password).
- `src/app/(site)/checkout/actions.ts`: after `mapPlacedOrder` succeeds (not for the honeypot or a refusal), `after(() => sendOrderAlert({...order, customer, fulfilment, payment, shop}))` from data already in hand. No new database read.
- `src/lib/orders/board.ts` (+ tests):
  - `parseBoardParams(searchParams)` with Zod: `status` ∈ the 7 statuses or `all` (default `pending`? see N4), `branch` uuid or empty, `q` up to 30 chars, `page`.
  - `boardSearch(q)`: an order number (`WEB-…`, any case, also the digits part) → `ilike number`; otherwise its digits (at least 4) → `ilike customer_phone` on the digits pattern; else no search. `%` and `_` escaped.
  - `boardHref(params, changes)` for tabs and the pager (keeps the filters).
  - `quickNextAction(order, role, branchIds)`: uses `nextActions` from `src/lib/orders/order.ts` and keeps only `processing`, `ready`, `dispatched`, `completed` moves that need no reason and no branch; at most one.
  - `whatsappLink(phone, number, status)`: D4 rule, `https://wa.me/92…?text=…` (URL-encoded), or `null`.
  - `formatBadge(count)`: "99+" above 99.
- `src/lib/orders/order.ts`: `ADMIN_ORDER_COLUMNS` gains `branch_id, payment_proof_status`; `AdminOrderRow` / `mapAdminOrderRows` follow.
- `src/app/(admin)/admin/(app)/orders/page.tsx`: tabs with counts (one `select('id', { count: 'exact', head: true })` per status plus all, in parallel, each with the branch and search filters), branch `<select>` from `listUserBranches` (`src/lib/stock/branches.ts`), a search box (GET form), the list filtered and paged, per row the quick button and the WhatsApp link, and `<AutoRefresh />`.
- `src/app/(admin)/admin/(app)/orders/quick-action.tsx` (client): one button, `useActionState(changeOrderStatus)`, hidden `orderId` / `to`, the refusal text inline.
- `src/app/(admin)/admin/(app)/orders/[id]/page.tsx`: the WhatsApp link next to the customer phone.
- `src/components/admin/auto-refresh.tsx` (client): `setInterval(router.refresh, 60_000)`, skipped while `document.hidden`; cleaned up on unmount.
- `src/app/(admin)/admin/(app)/page.tsx`: "New orders" card for roles with the orders section: Pending count and slips to review (`status = pending and payment_proof_status = submitted`), link to `/admin/orders?status=pending`; `<AutoRefresh />`.
- `src/app/(admin)/admin/(app)/layout.tsx`: one head-count of Pending orders for roles with the orders section; badge on the "Online orders" nav link (`aria-label` "Online orders, N new").
- `.env.example`: the five names, no values.

## Tests
- Unit: `board.ts` (every param, search form, status x role x branch for the quick button incl. bank transfer and pickup/delivery, every phone form for WhatsApp, badge), `order-email.ts` (content, escaping, missing env, failing transport, never throws), `placeOrder` (alert scheduled only on success; mocked `after` and mailer).
- No new RLS tests: no new table, function or policy (P1). The existing `tests/rls/orders.rls.test.ts` already covers who reads which orders.
- Browser per role on staging (task 2 and 3); one real email (task 4); optional Playwright (task 5).

## Docs
`docs/domain.md` (012 implemented block, D1 replaces "e.g. Resend", Q13 interim note), `docs/roadmap.md` status, `tasks.md` ticks.

## Files touched
`src/lib/env.ts`, `src/lib/notify/order-email.ts` (+ test), `src/lib/orders/{board.ts,board.test.ts,order.ts}`, `src/app/(site)/checkout/actions.ts` (+ test), `src/app/(admin)/admin/(app)/{page.tsx,layout.tsx}`, `src/app/(admin)/admin/(app)/orders/{page.tsx,quick-action.tsx}`, `src/app/(admin)/admin/(app)/orders/[id]/page.tsx`, `src/components/admin/auto-refresh.tsx`, `package.json` / `pnpm-lock.yaml`, `.env.example`, `e2e/*`, `docs/*`.

## Needs the owner
- N1: add the packages `nodemailer` and `@types/nodemailer` (dev). OK?
- N2: five new server-only settings `SMTP_HOST` (`smtp.gmail.com`), `SMTP_PORT` (`465`), `SMTP_USER` (the Gmail address), `SMTP_PASS` (a Gmail **app password**, needs 2-step verification on that account), `ORDER_ALERT_EMAIL`. The owner puts them in `.env.local` and later in Vercel; Claude never prints them. OK?
- N3: in task 4 one real test order on staging sends a real email to `ORDER_ALERT_EMAIL`. OK?
- N4: the board opens on the **Pending** tab (proposed) rather than All. OK?

## As built (differences from the plan above)
- No migration, table or function, as planned. `nodemailer` 10.1.7 and `@types/nodemailer` were added.
- `src/lib/orders/board.ts` holds `parseBoardParams`, `boardSearch`, `boardHref`, `quickNextAction`, `whatsappLink`, `formatBadge`. A phone search puts a wildcard between the typed digits (the number is stored as typed, with spaces or dashes), so a short query can also match digits that merely appear in that order. `AdminOrderRow` now carries `branchId` and `paymentProofStatus`; `AdminOrderDetail` inherits them.
- `src/lib/orders/new-orders.ts` (counts with the viewer's session, wording) is new; the menu badge is read in `(admin)/admin/(app)/layout.tsx` and the card is in `page.tsx`. `AutoRefresh` is `src/components/admin/auto-refresh.tsx`.
- The board is `orders/page.tsx`; the row button is `orders/quick-action.tsx` (it posts to the existing `changeOrderStatus`).
- `getMailEnv()` returns null unless all five settings are present and valid. `sendOrderAlert(order, siteUrl)` in `src/lib/notify/order-email.ts` never throws. `placeOrder` schedules it with `after()` only after a saved order. The site URL comes from `getSiteUrl()`.
- Tests: 125 new unit tests over `board`, `new-orders`, `order-email` and `placeOrder`; `e2e/order-board.spec.ts` (the order is placed through `place_order`, so no real email is sent).

## Not verified
- **A real email.** The five SMTP settings are not in `.env.local`, so only the "settings missing" path ran in a browser (order placed, warning logged). Delivery to the owner's inbox, Gmail app-password login and the look of the email in a mail client are untested.
- The board's own auto-refresh showing a new order without a reload failed in 3 of 11 browser runs (it stayed unchanged for 90 seconds) and passed in 8; the cause was not found. A separate run showed the refresh request at 60 s and the new row. The dashboard card and badge updated in every run.
- The "Slip to review" hint was seen once (in the task 3 run); a manager of several shops; more than 50 orders (the pager); narrow-screen layout of the tabs, table and badge; dark mode; `after()` behaviour on Vercel; the Supabase advisors (no permission on staging); the owner's hand check. The `Date.now()` admin dev warning is unchanged. The whole `pnpm test:e2e` and `pnpm test:rls` were not rerun (no migration changed; only `e2e/order-board.spec.ts` was run).
