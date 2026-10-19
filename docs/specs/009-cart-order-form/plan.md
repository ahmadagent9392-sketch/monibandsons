# 009 plan: Cart and order form

Status: **review (spec, plan and tasks approved by owner 2026-10-19, including P1-P10; built as below, with the differences listed under "As built")**.

## Approach
Same split as 006-008. Anonymous visitors get **no table access**. The website reads the pickup shops and the cart products through read-only `SECURITY DEFINER` functions and writes an order only through one `SECURITY DEFINER` function, `place_order`, which validates everything, reads prices and stock itself and writes the order, its lines, its first status-history row and its number in one transaction. Staff read orders with their session client through RLS. Nobody writes the order tables directly in 009. The cart is client state in `localStorage` (P1).

## Schema (Drizzle, `src/db/schema/orders.ts` → `pnpm db:generate`)
- Enums: `order_status` (`pending`, `confirmed`, `processing`, `ready`, `dispatched`, `completed`, `cancelled`, all 7 now so 010 needs no enum change), `order_fulfilment` (`pickup`, `delivery`), `payment_method` (`cod`, `bank_transfer`).
- Table `orders`, RLS enabled:
  - `id` uuid pk, `number` text unique, `year` integer, `seq` integer (unique with `year`), `status` default `pending`, `fulfilment`, `payment_method`, `branch_id` uuid null → `branches.id`, `customer_name`, `customer_phone`, `customer_email` null, `delivery_address` null, `note` null, `total_paisa` bigint, `created_at`, `updated_at`.
  - Checks: name 1..100 after trim; phone `^[0-9 +-]{7,20}$`; email null or the 007 pattern, up to 200; note null or 1..500; `total_paisa >= 0`; pickup → `branch_id` not null and `delivery_address` null; delivery → `delivery_address` 1..500.
  - Indexes on (`status`, `created_at`) and (`branch_id`).
  - `payment_proof_status` is **not** added here; 011 adds it.
- Table `order_items` (immutable), RLS enabled: `id`, `order_id` → orders (cascade), `product_id` → products, snapshots `product_name`, `unit`, `unit_price_paisa` bigint, `quantity` integer 1..999, `line_total_paisa` bigint; unique (`order_id`, `product_id`); check `line_total_paisa = unit_price_paisa * quantity`.
- Table `order_status_history` (insert-only), RLS enabled: `id`, `order_id` → orders (cascade), `from_status` null, `to_status`, `reason` null, `changed_by` uuid null (null = the customer), `created_at`. 010 adds its rows here.
- Table `order_counters` (`year` pk, `last_seq`). Only `place_order` touches it.
- Export from `src/db/schema/index.ts`; types via `InferSelectModel`.

## Hand-written SQL migration (`order_functions`)
- `revoke all` on the four tables from `anon`; `revoke insert, update, delete, truncate` from `authenticated`. No write policies at all.
- `private.can_read_order(branch_id uuid)`: owner or online_staff → true; branch_manager → `branch_id is null or private.has_branch(branch_id)`; anyone else false. Role check written with `is distinct from` style so a null role is refused (the 004 trap).
- Select policies: `orders` using `private.can_read_order(branch_id)`; `order_items` and `order_status_history` through `exists` on the visible order.
- `public.site_pickup_shops() returns table (id uuid, name text, address text)`: active shops, by name. Execute: anon, authenticated.
- `public.catalog_cart(p_ids uuid[]) returns table` (id, slug, name, unit, retail_price_paisa, image_path, in_stock, available): up to 30 ids; `available` = active product in an active category and in stock; unknown ids are left out. Execute: anon, authenticated.
- `public.place_order(p_customer jsonb, p_lines jsonb) returns table (id uuid, number text, total_paisa bigint)`, `volatile security definer set search_path = ''`:
  - reads name, phone, email, fulfilment, branch id, address, payment method and note from `p_customer`, trimmed, empty → null;
  - lines: 1..30, each `{product_id, quantity}`, no duplicates, quantity a whole number 1..999; locks each product row (`for share`), requires active product in an active category and `private.product_in_stock`; price, name and unit from `products`;
  - pickup branch must be an active shop;
  - bad input raises `check_violation` (23514) with a short code in the message the app maps to text (for example `out_of_stock:<product id>`); never a database text to the customer;
  - counter row per year in Asia/Karachi (`insert … on conflict do update`), number `WEB-<YYYY>-<NNNNNN>`; inserts order, lines, history row (null → pending, `changed_by` null) and returns id, number, total.
  - Execute: anon, authenticated. `revoke all … from public`.
- Read the existing `create_invoice` migration first and copy its counter and locking pattern.

## App code
- `src/lib/orders/order.ts` (+ tests): cart line and checkout Zod schemas (P2, P3), `mergeCartLines`, the error-code → message map, row mappers for `catalog_cart`, `site_pickup_shops` and the admin queries, `formatOrderNumber` checks.
- `src/lib/orders/cart-store.ts` (+ tests): read / write the cart in `localStorage` with a version key, try/catch around every access (private windows), a small subscribe for the header count (`useSyncExternalStore`).
- `src/content/site.ts`: `BANK` placeholders (Q27) and the "delivery charges confirmed by phone" text.
- Public (`src/app/(site)`):
  - `products/[slug]/page.tsx`: client `AddToCart` (quantity + button) for in-stock products only.
  - `layout.tsx`: client `CartLink` with the item count.
  - `cart/page.tsx`: client cart (change quantity, remove), product data loaded through a server action calling `catalog_cart`; "Checkout" button.
  - `checkout/page.tsx`: summary + form (`useActionState`), pickup shops from `site_pickup_shops` (cached 5 min like `site_branches`), trap field; server action `placeOrder` validates with Zod, calls `place_order` with the public client, maps errors, returns the confirmation (no redirect, P7); the client empties the cart on success.
  - Both pages `noindex`, not in the sitemap; `robots.txt` unchanged.
  - Before writing, read the Next.js 16 docs in `node_modules/next/dist/docs/` for server actions called from client components, `useActionState` and `cacheComponents` with client-only pages.
- Admin (`src/app/(admin)/admin/(app)/orders`): `page.tsx` (replaces the placeholder; newest first, 50 per page, number, date, customer, pickup shop / delivery, payment, total, status) and `[id]/page.tsx` (detail with lines and the status history). `requireSection("orders")` (already owner, branch_manager, online_staff), session client, so RLS decides the rows.

## RLS tests (`tests/rls/orders.rls.test.ts`, existing `helpers.ts`)
Actors: anonymous, owner, branch_manager, cashier, online_staff, inactive user.
- `place_order` as anonymous and as staff: pickup and delivery, COD and bank transfer; prices and totals from the database (a price in the request is ignored); number format and +1 per order; one history row; every refusal in the acceptance criteria raises 23514 and saves nothing and uses no number.
- Reads: owner and online_staff see all test orders; branch_manager sees pickup orders of own branches and delivery orders without a branch, not pickup orders of other branches; cashier, inactive and anonymous see none; the same for `order_items` and `order_status_history`.
- Nobody (any role, anonymous) can insert, update or delete any of the four tables directly.
- `site_pickup_shops`: active shops only, 3 columns. `catalog_cart`: only the asked ids, `available` false for inactive / hidden / out of stock, at most 30, no quantity column.
- Cleanup of `rls-tmp-` orders (with their lines and history), products, categories and branches in `afterAll`; counter rows are left (numbers are never reused).

## Docs
`docs/domain.md` (access in 009, the tables, the functions, D1-D4, Q27), `docs/roadmap.md` status.

## Files touched
`src/db/schema/{orders,enums,index}.ts`, `supabase/migrations/*` (generated + `order_functions`), `src/lib/orders/*` (+ tests), `src/content/site.ts`, `src/app/(site)/{layout.tsx,products/[slug]/page.tsx,cart/**,checkout/**}`, `src/components/site/*` (cart link, add to cart), `src/app/(admin)/admin/(app)/orders/**`, `tests/rls/orders.rls.test.ts`, `tests/rls/helpers.ts` (order cleanup), `e2e/*` (task 7), `docs/*`.

## As built (differences from the plan above)
- `catalog_cart` returns **only active products in active categories** and has no `available` column (owner OK'd, 2026-10-19): inactive products stay invisible to the public, as in 006. An id missing from the result is "no longer available"; `in_stock` false means out of stock. More than 30 ids raises `order:too_many_lines`.
- `place_order` returns `(order_id, order_number, order_total_paisa)` (names that cannot clash with table columns inside the function). The refusal codes are `bad_request`, `bad_name`, `bad_phone`, `bad_email`, `bad_note`, `bad_payment`, `bad_fulfilment`, `bad_shop`, `bad_address`, `empty_cart`, `too_many_lines`, `bad_line`, `duplicate_product`, `product_unavailable` and `out_of_stock` (the last two with the product id in DETAIL), all as `order:<code>` with 23514.
- `order_counters` has no select grant for `authenticated` either (not only no policy).
- `src/lib/orders/order.ts` (task 3): the cart can go to checkout only when **every** line can be ordered; an unavailable or out-of-stock line must be removed first (the cart page says which). The header count is the number of units. The cart travels to the server action as JSON in a hidden `cart` field (`readCartField`), cleaned the same way as browser storage. `cart-store.ts` is a small store built for `useSyncExternalStore`; when the browser refuses to save, the cart still works in the open tab until reload.
- The cart page (task 4) reads `catalog_cart` **from the browser** with the anonymous public client (`createPublicClient`, no session), not through a server action as planned: the Next.js 16 docs say server actions are for mutations and are dispatched one at a time. The function is already granted to `anon` and returns public fields only, so nothing new is exposed. `/cart` is a static page shell; its content is rendered in the browser.
- Checkout (task 5): the cart + catalogue read is a shared hook, `src/components/site/use-cart.ts`, used by `/cart` and `/checkout`. The pickup / delivery and shop checks in `checkoutSchema` are `refine` with `when`, so they are reported together with the other field errors (Zod skips them otherwise). The pickup / delivery radios are uncontrolled, because React's form reset after a failed submit unticks controlled ones. The confirmation lists the products and quantities as they were in the cart and the total from the database, but no line prices (a price may have changed). A filled trap field returns a confirmation without a number. `/checkout` is a static shell; the pickup shops are read through `getPickupShops()` in `src/lib/site/public-data.ts`, cached for 5 minutes like the contact page's shop list.
- Admin (task 6): the list and detail column lists are constants in `order.ts` (`ADMIN_ORDER_COLUMNS`, `ADMIN_ORDER_DETAIL_COLUMNS`), with the shop name embedded through `branches(name)`. A hidden or malformed order id gives the standard "not found" page.
- `e2e/orders.spec.ts` (task 7) was kept.

## Needs the owner
- Approval of 009 and a hand check on staging.
- The bank account details (Q27); placeholders until then.
