# 009 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes.

- [ ] **1. Schema, policies and order functions migration.** Drizzle enums and `orders`, `order_items`, `order_status_history`, `order_counters` in `src/db/schema/orders.ts` (`pnpm db:generate`); hand-written `order_functions` SQL (revokes, `private.can_read_order`, select policies, `site_pickup_shops`, `catalog_cart`, `place_order`, grants); push to staging (**owner says yes first**, dry run first).
  Done when: `supabase db push` succeeded against `STAGING_PROJECT_REF` only with only the new migrations; `pnpm check` passes.
- [ ] **2. RLS tests.** `tests/rls/orders.rls.test.ts` as in plan.md; order cleanup in `tests/rls/helpers.ts`.
  Done when: `pnpm test:rls` passes against staging; anonymous still denied on every table; no `rls-tmp-` rows left.
- [ ] **3. Order library.** `src/lib/orders/order.ts` and `cart-store.ts` (+ tests): schemas, merging, error messages, mappers, the browser cart store.
  Done when: unit tests cover every limit in P2 and P3, the error map and the mappers; `pnpm check` passes.
- [ ] **4. Cart.** "Add to cart" on the product page (in stock only), header cart link with count, `/cart` page (change quantity, remove, unavailable items marked).
  Done when: in a browser on staging an in-stock product goes into the cart, survives a reload, quantity and remove work, an out-of-stock product has no button, and a product made inactive shows as "no longer available".
- [ ] **5. Checkout.** `/checkout` form, `placeOrder` action, confirmation with bank details placeholder, cart emptied (+ action tests: Zod errors, trap field, database error codes mapped, no database text shown).
  Done when: in a browser on staging a COD pickup order and a bank-transfer delivery order are placed and stored as Pending with the right number, lines and total; a bad form and an out-of-stock line are refused with a message and save nothing.
- [ ] **6. Admin: read-only orders.** `/admin/orders` list and `/admin/orders/[id]` detail.
  Done when: in a browser on staging owner and online_staff see both test orders, a branch_manager sees only what P8 allows, a cashier gets "not allowed", and customer text with HTML shows as text.
- [ ] **7. Playwright check (optional, owner may drop).** A visitor adds a product, places a COD pickup and a bank-transfer delivery order; the owner sees both as Pending in `/admin/orders`; the test cleans up.
  Done when: `pnpm test:e2e` passes against staging.
- [ ] **8. Docs + close-out.** `docs/domain.md` (009 access rules, tables, functions, D1-D4, Q27), roadmap status `review`, handoff report.
  Done when: `pnpm check` and `pnpm test:rls` pass; report lists what was run and what was not verified.
