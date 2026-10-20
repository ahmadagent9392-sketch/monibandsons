# 012 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes. No migration in 012 (P1), so no `db push`.

- [x] **1. Board library.** (`src/lib/orders/board.ts` + `board.test.ts`: `parseBoardParams` (Pending default, `status=all`), `boardSearch` (order number, or phone digits with a wildcard between them so `03001234567` finds `0300-1234567`; a short query can also match digits that merely appear in that order), `boardHref`, `quickNextAction` (reuses `nextActions`; never Confirm or Cancel), `whatsappLink` (03/92 only, 9 or 10 digits after 92), `formatBadge`. `ADMIN_ORDER_COLUMNS`/`AdminOrderRow` now carry `branch_id` and `payment_proof_status`; one existing fixture in `order.test.ts` updated. `pnpm check` passes with 1049 tests. **Not verified: any use in a page (task 2); the search against real staging rows.**) `src/lib/orders/board.ts`: `parseBoardParams`, `boardSearch`, `boardHref`, `quickNextAction`, `whatsappLink`, `formatBadge`; `ADMIN_ORDER_COLUMNS` gains `branch_id`, `payment_proof_status` (+ unit tests).
  Done when: unit tests cover every param, both search forms, the quick button for every status x role x branch case (incl. bank transfer, pickup and delivery), every phone form for WhatsApp and the badge; `pnpm check` passes.
- [ ] **2. Board page.** Tabs with counts, branch filter, search, row quick button (`quick-action.tsx`), WhatsApp link on the board and on `/admin/orders/<id>`, filters kept by the pager.
  Done when: in a browser on staging (production build) owner, a manager (own shop; another shop's order not listed) and online_staff see the right rows and counts, a quick move works and a stale row shows "has changed", cashier is sent away; test data removed.
- [ ] **3. Dashboard card, nav badge, auto-refresh.** "New orders" card, Pending badge in the staff menu, `AutoRefresh` on the dashboard and the board.
  Done when: in a browser on staging a new order placed from another tab appears in the card and the badge within about 60 seconds without a reload; cashier sees no card and no badge.
- [ ] **4. New-order email.** N1 packages, `getMailEnv`, `src/lib/notify/order-email.ts`, `after()` in `placeOrder`, `.env.example` names (+ unit tests with a fake transport).
  Done when: unit tests pass (content, escaping, missing settings, failing send, only on success); with the owner's settings in `.env.local`, one real order on staging delivers one email to `ORDER_ALERT_EMAIL` (owner confirms the inbox); with the settings removed an order is still placed.
- [ ] **5. Playwright check (optional, owner may drop).** Place a COD pickup order, see it on the Pending tab and in the badge, confirm it on its page, then move it Processing → Ready → Completed with the row buttons; the test cleans up. (Email not sent in the test: mail settings unset.)
  Done when: `pnpm test:e2e` passes against staging.
- [ ] **6. Docs and close-out.** `docs/domain.md` (012 block, D1, Q13 note), roadmap status `review`, spec ticks, plan "As built", handoff report.
  Done when: `pnpm check` passes; the report lists what was run and what was not verified.
