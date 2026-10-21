# Domain model: Munzir and Sons

Single source of truth for vocabulary and invariants. Implemented so far: `branches`, `staff_profiles`, `staff_branches` (feature 001); `categories`, `products`, `audit_log` (feature 002); `stock_movements`, `stock_thresholds` and the `stock_on_hand` view (feature 003); `invoices`, `invoice_items`, `invoice_counters` and `branches.code` (feature 004); the `sales_summary` function, with no new table (feature 005); `slug` columns and the `catalog_*` functions for the public catalogue (feature 006); `inquiries` and the `submit_inquiry`, `set_inquiry_handled` and `site_branches` functions (feature 007); `site_banners`, `featured_products`, the `site-images` bucket and the `site_banners_public` and `catalog_featured` functions (feature 008); `orders`, `order_items`, `order_status_history`, `order_counters` and the `place_order`, `catalog_cart` and `site_pickup_shops` functions (feature 009); `payment_proofs`, the `payment-slips` bucket and the slip functions (feature 011); the `track_order` function, with no new table (feature 013); the `rate_limit_hits` table and the `check_rate_limit` function, and the five public write and lookup functions made server-only (feature 014). Everything else below is **planned**.
Update this file whenever a feature changes the model.

## Glossary
| Term | Meaning |
|---|---|
| Branch | A location that holds stock: a shop or a godown (warehouse). Shops and godowns are distinguished by a `kind` field. |
| Product | An item the business sells. |
| Stock movement | One immutable ledger row that changes the quantity of a product at a branch. |
| Stock on hand | Sum of movements for a (branch, product). Derived, never stored as the source of truth. |
| Invoice | A numbered counter (POS) sale at a shop, paid in cash. Immutable once created. Numbered `<BRANCHCODE>-<YYYY>-<NNNNNN>`. |
| Online order | A customer order placed on the website: pickup or delivery, paid by COD or bank transfer. |
| Payment proof | A bank-transfer slip uploaded by the customer for a Pending order. |
| Inquiry | A message sent through the website contact form. |
| Paisa | 1/100 PKR. All money is stored as integer paisa. |

## Roles (feature 001)
- **owner**: everything, all branches.
- **branch_manager**: their branch(es) only.
- **cashier**: POS billing at their branch only.
- **online_staff**: online orders only. No access to POS, reports or stock adjustments.

Online-order permissions are decided (see the tables below). Other per-role permissions (reports) are **TBC** and get settled in each feature's spec. Stock is decided (003) and so are POS discounts (004).

**Branch assignment** (`staff_branches`, rule D2, enforced in the app with Zod and again in the database by `save_staff`):
- `owner`: no branches (sees all).
- `branch_manager`: one or more.
- `cashier`: exactly one.
- `online_staff`: zero or more (which branch fulfils online orders is open question 1).

**Access in feature 001** (RLS, tested against staging):
- Any active staff member can read `branches`; only the owner can insert or update them. Nobody can delete a branch or a profile (deactivate instead).
- A user reads only their own profile and branch links; the owner reads and writes all.
- A deactivated user (`is_active = false`) or a user with no profile gets no role, so every policy denies them.
- Anonymous visitors get nothing from any of these tables.

**Access in feature 002** (RLS, tested against staging):
- Any active staff member can read `categories` and `products`; only the owner can insert or update them. Nobody can delete (deactivate instead). Anonymous gets nothing (the public catalogue arrives in 006).
- Only the owner can read `audit_log`. Nobody can write it directly; the price trigger does.
- Product images are publicly readable (they are for the website); only the owner can upload, replace or delete them.
- The admin pages for products and categories are owner-only. Read-only product views for other roles come with POS (004).

**Access in feature 003** (RLS and RPCs, tested against staging; spec in `docs/specs/003-branch-stock/`):
- owner, branch_manager and cashier read stock movements, thresholds and stock on hand for their own branches (owner: all). online_staff and anonymous get nothing.
- Only owner (any branch) and branch_manager (own branches) record purchases and adjustments, and only through the `record_purchase` / `record_adjustment` RPCs. Nobody inserts, updates or deletes `stock_movements` directly.
- Only owner and branch_manager (own branches) set low-stock thresholds.
- `stock_movements` is append-only: a trigger blocks every update, even for the service role. Deleting is left to the service role only so the RLS tests can clean up after themselves; the app never deletes.
- The stock pages (`/admin/stock`) are open to owner, branch_manager and cashier; receive, adjust, minimums and movements are owner and branch_manager only. Cashiers and online_staff cannot write.

**Access in feature 004** (RLS and RPC, tested against staging; spec in `docs/specs/004-pos-billing/`):
- owner, branch_manager and cashier read invoices and invoice lines for their own branches (owner: all). online_staff and anonymous get nothing. Nobody reads `invoice_counters` (no policies, no grants).
- Invoices are created only through the `create_invoice` RPC, by owner (any shop), and by branch_manager and cashier (their own shops). Nobody inserts, updates or deletes invoices or lines directly. Triggers block every update, even for the service role; deleting is left to the service role only so the RLS tests can clean up, and the app never deletes.
- Only owner and branch_manager may give a discount; `create_invoice` raises insufficient_privilege for a cashier with a discount above 0, and the POS action refuses it first with a clear message.
- Only shops can sell: `create_invoice` rejects a godown or an inactive branch.
- The POS pages (`/admin/pos`, `/admin/pos/invoices`) are open to owner, branch_manager and cashier. The A4 PDF route answers 401 without a session, 403 without POS access, and 404 for an invoice the user cannot see.
- A bug found by the RLS tests: the first version of `create_invoice` let a user with no active role (inactive, or no staff profile) sell, because a NULL role made the guard NULL. Fixed by migration `20261017101500`. Any role check written as `if not (role = ... )` has the same trap; check for a null role explicitly.

**Access in feature 005** (RLS and a function, tested against staging; spec in `docs/specs/005-dashboard-reports/`):
- Reports (`/admin/reports/*`: daily, monthly, branch comparison, stock on hand, low stock) are open to owner (all branches) and branch_manager (own branches). cashier and online_staff get the "not allowed" page.
- The dashboard is open to every role. owner and branch_manager see today's sales and low stock for their branches; cashier sees the same for their own shop (the full low list, up to 50 items, since they have no report pages); online_staff sees quick links only and no figures.
- `sales_summary` runs with the caller's permissions (SECURITY INVOKER), so the existing RLS on `invoices` decides which branches are summed; there is no role logic in it. Anonymous cannot execute it. online_staff and inactive users get no rows. The reports page guard, not the function, is what keeps cashiers out of the report pages.
- Stock reports read the `stock_on_hand` view, so they follow the same branch rules as the stock pages.
- Reports are printed from the browser; there is no CSV or PDF export.

**Access in feature 006** (functions, tested against staging; spec in `docs/specs/006-public-catalogue/`):
- Anonymous visitors still get **nothing from any table**. The public website reads only through three read-only `SECURITY DEFINER` functions, executable by `anon` and `authenticated`: `catalog_categories()`, `catalog_search(query, category slug, limit, offset)` and `catalog_product(slug)`. They return only public fields (name, slug, unit, retail price, image path, category, description, `in_stock`); never a quantity, branch, timestamp or staff column.
- Only **active products in active categories** appear. A category with no public product is not listed. An inactive product or category is invisible on the public site, whoever is looking (the owner still sees them in the admin).
- A private helper `private.product_in_stock` is not callable through the API.
- The catalogue pages are cached for about 5 minutes: a price, product or stock change can take that long to show. The staff side is not cached.
- An unknown or hidden address shows the "not found" page with a `noindex` tag. The HTTP status is 200 on the first request for a new unknown address and 404 from the second on (Next.js streams the page shell first; owner accepted this).

**Access in feature 007** (table, RLS and functions, tested against staging; spec in `docs/specs/007-business-website/`):
- Anonymous visitors still get **nothing from any table**. The website writes only through `submit_inquiry` and reads the shop list only through `site_branches`, both executable by `anon` and `authenticated`. (From 014 `submit_inquiry` is server-only: the contact action calls it with the secret key.)
- `submit_inquiry(name, phone, email, topic, message)` is the only way a row gets into `inquiries`. It trims spaces, tabs and line breaks, turns an empty email into null and a null topic into `general`. The table checks reject bad input with `check_violation` (23514): name 1 to 100 characters, phone 7 to 20 characters of digits, spaces, `+` or `-`, email empty or a simple `x@y.z` up to 200 characters, message 1 to 2000 characters. Nothing is saved on a rejection.
- Only the active **owner** reads `inquiries` (RLS). branch_manager, cashier, online_staff, an inactive user and anonymous get no rows. Nobody inserts, updates or deletes directly (grants revoked); deleting is left to the service role only so the RLS tests can clean up, and the app never deletes.
- `set_inquiry_handled(id, handled)` is owner only. The role check is written with `is distinct from`, so a user with no active role is refused too (the 004 trap). It sets or clears `handled_at` and `handled_by` together. An unknown id raises `no_data_found`; a null flag raises `check_violation`. Anonymous cannot execute it.
- `site_branches()` returns `name`, `address` and `phone` of **active shops** only (no godown, no inactive branch; never the code, id or timestamps), ordered by name.
- The admin page `/admin/inquiries` is open to the owner only (in the nav for the owner only); other roles get the "not allowed" page and anonymous goes to the login page. The contact page's branch list is cached for about 5 minutes; the inquiry form and the admin page are not cached.
- Spam: a hidden trap field (a filled field looks successful and saves nothing), the checks above and nothing else. Rate limit (014): 3 inquiries per 10 minutes per visitor address.

**Access in feature 008** (tables, RLS, functions and a bucket, tested against staging; spec in `docs/specs/008-website-content-admin/`):
- Anonymous visitors still get **nothing from any table**. The home page reads banners and featured products only through `site_banners_public()` and `catalog_featured()`, two read-only `SECURITY DEFINER` functions executable by `anon` and `authenticated`.
- Only the active **owner** reads and writes `site_banners` and `featured_products` (select, insert, update and delete policies on `private.is_owner()`). branch_manager, cashier, online_staff, an inactive user and anonymous get no rows, and their writes are refused or change nothing. These are single-table writes through the owner's session client; there is no RPC. The server actions check for the owner role before any database call or file removal.
- `site_banners_public()` returns `id`, `title`, `subtitle`, `image_path` and `link_url` of **active** banners only, ordered by `sort_order`, then `created_at`, then `id`, at most 5.
- `catalog_featured()` returns the 9 catalogue card fields (id, slug, name, unit, retail price, image path, category slug and name, `in_stock`) of featured products that are **active in an active category**, ordered by `sort_order`, then name, then `id`, at most 8. A hidden product takes no place in the 8 and comes back when it is reactivated. No quantity is returned.
- Storage bucket `site-images`: public read; only the owner uploads, overwrites and removes. The app only writes `banners/<bannerId>/<uuid>.<ext>`, and a banner form cannot point at another banner's file. Replacing or deleting a banner's image removes the old file.
- The admin page `/admin/site` ("Website") is open to the owner only (in the nav for the owner only); other roles get the "not allowed" page and anonymous goes to the login page.
- The home page content is cached for about 5 minutes, but **a save in `/admin/site` refreshes it on the next load** (cache tag `site-content`). A change written straight into the database (SQL, a script or an import) does **not** refresh it and can take up to 5 minutes to show. Price and stock changes still take up to 5 minutes, as in 006.

**Access in feature 009** (tables, RLS and functions, tested against staging; spec in `docs/specs/009-cart-order-form/`):
- Anonymous visitors still get **nothing from any table**. The website places an order only through `place_order`, and reads the pickup shops through `site_pickup_shops` and fresh cart data through `catalog_cart`. All three are `SECURITY DEFINER`, executable by `anon` and `authenticated`. (From 014 `place_order` is server-only: the checkout action calls it with the secret key.)
- `place_order(customer, lines)` is the only way an order gets in. It trims the text, checks every field, requires 1 to 30 lines with whole quantities 1 to 999 and no product twice, a pickup shop that is an **active shop** (not a godown), a delivery address for delivery, and every product **active, in an active category and in stock** (009 D4). It reads names, units and prices from `products` (the request carries none), writes the order as **Pending** with its lines, the first status-history entry and the next number, all in one transaction, and returns the id, number and total. Every refusal raises `check_violation` (23514) with a message `order:<code>` that the app turns into plain text; nothing is saved and no number is used. Nothing is reserved: stock moves only on Confirmed (010).
- Who reads orders (009 P8; read only in 009): **owner and online_staff** read every order; **branch_manager** reads the pickup orders of their own branches and every delivery order that has no branch yet; cashier, an inactive user and anonymous read none. Lines and history follow their order. `order_counters` is not readable by anyone through the API.
- Nobody inserts, updates or deletes `orders`, `order_items`, `order_status_history` or `order_counters` directly (grants revoked). Status changes go through `change_order_status` (010).
- `site_pickup_shops()` returns `id`, `name` and `address` of active shops, by name. `catalog_cart(ids)` takes up to 30 product ids and returns the catalogue card fields and `in_stock` of those that are active in an active category (never a quantity); an id that is missing from the result is "no longer available".
- The admin pages `/admin/orders` and `/admin/orders/<id>` are open to owner, branch_manager and online_staff ("Online orders" in the nav); cashier gets the "not allowed" page and anonymous goes to the login page. An order a person may not see is "not found".
- The cart and checkout pages are not cached; the pickup shop list is cached for about 5 minutes. Spam: a hidden trap field and the checks above; rate limit (014): 5 orders per 10 minutes per visitor address.

**Staff lifecycle** (decisions D1 and D5):
- The owner creates staff and sets the initial password (no invite email until feature 012). Public sign-up must be switched off in the Supabase dashboard (a manual owner step).
- Deactivation sets `is_active = false` and bans the Auth user. Reactivation reverses both. An owner cannot change their own role or deactivate themselves, so the system always keeps an owner (a technical safeguard, not a client business rule).
- Profile and branch-link writes go through the `save_staff` RPC (one transaction, runs with the caller's permissions, so only the owner can use it).

## Entities
- **Implemented (001):** `branches`, `staff_profiles` (user → role, active flag), `staff_branches` (user ↔ branch links)
- **Implemented (002):**
  - `categories` (name unique, active flag).
  - `products` (one category, unique name, free-text `unit`, `retail_price_paisa` bigint >= 0, optional `image_path`, active flag). One retail price everywhere.
  - `audit_log` (insert-only: actor, entity, entity id, action, old/new values as JSON). Written only by SECURITY DEFINER triggers. For now it records a product's first price (`price_set`) and every later price change (`price_change`). 003 reuses it for stock adjustments.
  - Storage bucket `product-images` (public read, 2 MB, JPEG/PNG/WebP, path `<productId>/<uuid>.<ext>`).
- **Implemented (003):**
  - `stock_movements` (insert-only ledger): branch, product, type ∈ {purchase, sale, adjustment, online_order, return, transfer_out, transfer_in}, signed `quantity` numeric(12,3), reason, reference, created_by. Check constraints fix the sign per type and require a reason on adjustments.
    - `transfer_out` / `transfer_in` stay in the enum only so transfers can be added later. Transfers are **not** in Plan 3.
  - `stock_thresholds` (low-stock minimum per branch and product, `min_quantity` >= 0).
  - View `stock_on_hand` (per branch and product: `on_hand`, `min_quantity`, `is_low`). Derived from the ledger, runs with the caller's permissions. Only products with a movement or a threshold at that branch appear.
  - Functions `record_purchase` (several lines, one transaction) and `record_adjustment` (writes `audit_log` action `stock_adjustment`). Both check the caller's role and refuse to take stock below zero through `private.lock_and_check_stock`, which 004 and 010 reuse.
- **Implemented (004):**
  - `branches.code` (2 to 8 capital letters or digits, unique). Starts every invoice number. Existing branches were given a code from their name by the migration; the owner can change it on the branch form.
  - `invoices` (immutable): branch, `number` (unique), `year`, `seq` (unique per branch and year), optional customer name and phone, `subtotal_paisa`, `discount_paisa`, `total_paisa`, `cash_received_paisa`, created_by. Check constraints: amounts >= 0, discount <= subtotal, total = subtotal - discount, cash >= total.
  - `invoice_items` (immutable): invoice, product, snapshots of the product name, unit and unit price, `quantity` numeric(12,3) > 0, `line_total_paisa`.
  - `invoice_counters` (last used sequence per branch and year). Only `create_invoice` touches it.
  - Function `create_invoice(branch, lines, discount, cash, customer name, customer phone)`: one transaction writes the invoice, its lines and one `sale` stock movement per line (reference = invoice number). It reads prices from `products`, rounds each line half-up to 1 paisa, checks the role, shop, discount and cash rules, and refuses to take stock below zero through `private.lock_and_check_stock`. It returns the new invoice id and number. The year in the number is the calendar year in Asia/Karachi.
  - A failed sale writes nothing and uses no number: the counter is rolled back with the rest.
- **Implemented (005):** no new table.
  - Function `sales_summary(from, to, grain, branch)`: invoice count, subtotal, discount and total (paisa) per period and branch, for `day`, `month` or `total`. Dates are inclusive and counted in Asia/Karachi time. A range of 1830 days or more, a start after the end, a bad grain or a missing value raises check_violation. Branches with no sales in the range return no row; the app adds the zeros.
  - "Sales" in every report means the invoice total after discount; subtotal and discount are shown beside it. Branch comparison covers shops only.
- **Implemented (006):** no new table.
  - `categories.slug` and `products.slug`: generated from `name` by Postgres (lower case, every run of characters other than a-z and 0-9 becomes one `-`, no `-` at the ends), unique, never empty. The owner never types one. Two names with the same slug cannot both exist (the forms say "a very similar one"); a name with no letters or digits is rejected. Renaming a product or category changes its public URL; there are no redirects from old URLs.
  - Functions `catalog_categories`, `catalog_search` (name or description contains the text, case-insensitive, `%` `_` `\` literal, text up to 100 characters, 1 to 48 rows per call, offset up to 100000, ordered by name, with a total count) and `catalog_product`.
  - Public routes `/products`, `/products/<slug>`, `/categories/<slug>`, `/sitemap.xml`, `/robots.txt` (disallows `/admin`). Product pages carry Product structured data (price in PKR from integer paisa, availability). 24 products per page.
- **Implemented (007):**
  - `inquiries` (website contact-form messages): name, phone, optional email, topic ∈ {general, associates, solution_hub, social_media, products}, message, `created_at`, `handled_at` and `handled_by` (both null = new, both set = handled; a check keeps them in step). Rows are never edited or deleted by the app.
  - Functions `submit_inquiry`, `set_inquiry_handled` and `site_branches` (see the access rules above).
  - Public routes `/` (home), `/about`, `/divisions/associates`, `/divisions/solution-hub`, `/divisions/social-media`, `/contact` (shops with Google Maps links built from the address, WhatsApp click-to-chat link, inquiry form); all listed in `/sitemap.xml`. Staff route `/admin/inquiries` (owner only, newest first, 50 per page, filter new / handled / all).
  - All website text and the WhatsApp number are **placeholders** in `src/content/site.ts` until open question 24 is answered.
- **Implemented (008):**
  - `site_banners` (home page promotion banners): `title` 1 to 80 characters after trimming (also the image's alt text), optional `subtitle` 1 to 200, `image_path` 1 to 300, optional `link_url` up to 500, `sort_order` a whole number from -1000 to 1000 (lower shows first), `is_active`, `created_at`, `updated_at` (set by a trigger). A link is either a path on this site (one leading `/`, no space, no backslash) or a full `https://` address; `http:`, `javascript:`, `//host` and `/\host` are refused by the database check and by the form. An outside link opens in a new tab. Banners are deleted, not deactivated, and are not audited.
  - `featured_products`: `product_id` (primary key, so a product is featured once), `sort_order` (same range), `created_at`. Entries are removed, not deactivated, and are not audited.
  - Storage bucket `site-images` (public read, 2 MB, JPEG/PNG/WebP). Suggested banner picture: wide, about 1600 x 600 px.
  - Functions `site_banners_public` and `catalog_featured` (see the access rules above).
  - Home page `/`: a row of up to 5 banners the visitor scrolls or swipes (CSS scroll-snap, no auto-rotation) above the intro, and up to 8 featured products (the catalogue card) after it. With nothing to show, a section is left out. Staff route `/admin/site` (owner only): banners (add, edit, switch on/off, delete without a confirm step) and featured products (add from the active products, change order, remove, a note for hidden ones and for those past the first 8).
- **Implemented (009):**
  - Enums `order_status` (all 7 statuses), `order_fulfilment` (pickup, delivery) and `payment_method` (cod, bank_transfer).
  - `orders`: `number` `WEB-<YYYY>-<NNNNNN>` (unique; `year` and `seq` unique together; counting up by one per calendar year in Asia/Karachi, never reused, a refused order uses none), `status` (always `pending` in 009), `fulfilment`, `payment_method`, `branch_id` (the pickup shop; null for delivery until staff assign one), customer name (1 to 100), phone (7 to 20 of digits, spaces, `+`, `-`), optional email (up to 200), `delivery_address` (delivery only, 1 to 500), optional `note` (up to 500), `total_paisa` (sum of the lines; no fee, discount or tax), `created_at`, `updated_at`. A check keeps pickup = shop and no address, delivery = address. `payment_proof_status` was added in 010 (below).
  - `order_items` (immutable): order, product, snapshots of the product name, unit and unit price, `quantity` a whole number 1 to 999, `line_total_paisa` = price x quantity (a check); a product once per order.
  - `order_status_history` (insert-only): from status (null for the first entry), to status, reason, `changed_by` (null = the customer), `created_at`. `place_order` writes the first entry (→ Pending); 010 adds the rest.
  - `order_counters` (last used sequence per year). Only `place_order` touches it; nobody reads it through the API.
  - Functions `place_order`, `catalog_cart` and `site_pickup_shops`, and the private `can_read_order` (see the access rules above).
- **Implemented (010):**
  - Enum `payment_proof_status` (submitted, approved, rejected) and the nullable column `orders.payment_proof_status`. A check keeps it empty for cash on delivery. Nothing in the app sets it until 011 (slip upload and review); the tests set it with the service role.
  - `change_order_status(order, to, reason, branch)` is the only way a status changes (nobody can update `status`, `branch_id` or `payment_proof_status` directly). One transaction: it checks the role (cashier, an inactive user and anonymous are refused with 42501), locks the order, checks the move against the table below and the person's branch, writes the stock movements, updates the status, and writes one status-history row and one `audit_log` row (action `order_status_change`, with from, to, branch, reason and number). It returns `(changed_order_id, new_status)`.
  - Refusals are `check_violation` (23514) with message `order:<code>`: `not_found` (missing or not readable, so existence is not revealed), `bad_transition` (also a stale page: the order has already moved), `bad_reason` (over 500 characters), `reason_required` (cancelling a Dispatched order), `bad_branch`, `slip_not_approved`, `out_of_stock` (DETAIL = product id; nothing is saved). Role refusals are 42501.
  - **Confirm:** a pickup order uses the shop the customer picked; a delivery order needs a branch chosen at Confirm (any active shop or godown for owner and online_staff, only their own branches for a branch_manager) and keeps it from then on. One `online_order` movement per line at that branch; one short line refuses the whole Confirm. A product made inactive after the order was placed can still be confirmed. A branch may be given only at Confirm.
  - **Cancel** from Confirmed, Processing, Ready or Dispatched writes one `return` movement per line at the same branch; from Pending, none. The reason is trimmed (blank = none).
  - A branch_manager acts only on orders of their own branches; a Pending delivery order with no branch yet is open to any manager.
  - App: status buttons on `/admin/orders/<id>` (Confirm with a branch choice for delivery, Cancel with an inline confirm step and a reason box). The buttons are only a convenience; the function decides. A bank-transfer order shows a disabled Confirm "Payment slip not approved yet" until 011 lets a slip be approved.
  - Public routes `/cart` and `/checkout` (not indexed, not in the sitemap); "Add to cart" on product pages for in-stock products; a "Cart" link with the number of items in the site header. The cart is kept in the visitor's browser (product ids and quantities only), up to 30 products. Staff routes `/admin/orders` (newest first, 50 per page) and `/admin/orders/<id>` (read only).
  - The bank account details shown after a bank-transfer order are **placeholders** in `src/content/site.ts` until open question 27 is answered.
- **Implemented (011):**
  - Table `payment_proofs` (insert and update only through functions; never deleted): order, `storage_path` (unique), `content_type` (JPEG, PNG, WebP, PDF), `size_bytes` (1 to 5 MB), `status` (the `payment_proof_status` enum), optional `review_reason` (up to 500, staff only), reviewer and time, `created_at`. `orders.payment_proof_status` always mirrors the newest slip. Read by whoever can read the order (owner, online_staff, a branch_manager of the order's shop or of a delivery order with no branch yet); nobody can write it directly.
  - Private storage bucket `payment-slips` (5 MB; JPEG, PNG, WebP, PDF; path `<orderId>/<uuid>.<ext>`). The same people may read a file; nobody writes through the API. Only the server, with the secret key, puts a file in, and only after `payment_slip_target` said the order may take one.
  - `payment_slip_target(number, phone)` (server-only since 014; callable by anyone before): the order id for a **Pending bank-transfer** order whose phone digits match (spaces, `+` and `-` ignored; `+92 300...` does not match `0300...`) and whose flag is empty or `rejected`. Every miss is the same refusal `order:slip_not_accepted`, so it does not reveal whether an order exists.
  - `submit_payment_proof(number, phone, path, type, size)` (server-only since 014; callable by anyone before): repeats those checks under a lock, requires the file to exist in the bucket in the order's folder with that size (else `order:bad_slip`), inserts the slip, sets the flag `submitted`, writes `audit_log` (`payment_proof_submit`, no actor). No status change and no status-history row.
  - `review_payment_proof(order, decision, reason)`: owner and branch_manager (own shops; a delivery order with no branch is open to any manager). Only the newest slip, only while `submitted` and the order is Pending (else `order:bad_transition`, also the stale page). Decision `approved` or `rejected` (`order:bad_decision`); the reason is trimmed, blank = none, up to 500 (`order:bad_reason`). Sets the slip and the flag, writes `audit_log` (`payment_proof_review`). An approval cannot be undone; a mistake is fixed by cancelling the order. online_staff, cashier, inactive and anonymous get 42501.
  - After a rejection the customer may upload again while the order is Pending; while a slip is `submitted` or after `approved` the website refuses a new one. Slips of a cancelled or completed order are kept.
  - App: the upload box on the checkout confirmation screen and the public page `/payment-slip` (not indexed, not in the sitemap; a footer link) share one server action: file checked by its first bytes (JPEG, PNG, WebP, PDF, up to 5 MB), then the three steps above; the file is removed again if recording is refused. Staff see a "Payment slip" section on `/admin/orders/<id>` (picture or "Open PDF" through a 5-minute signed link made with the viewer's session, earlier slips, Approve with a "cannot be undone" step, Reject with an optional reason). The server-action body limit is 6 MB.
  - No email, alert or tracking-page message about a slip yet (012, 013). Upload limits (014): 5 per hour per visitor address and 10 per hour per typed order number. How long slips are kept is open question 12.
- **Implemented (012):**
  - No database change. Everything reads with the viewer's own session, so RLS decides what each role sees.
  - Staff board `/admin/orders` (owner, branch_manager, online_staff): status tabs (Pending, Confirmed, Processing, Ready, Dispatched, Completed, Cancelled, All) with counts that follow the branch and search filters; opens on Pending; branch filter (the viewer's active branches); search by order number (`WEB-2026-000123`, any case) or by phone digits (at least 4; a short query can also match a number whose digits merely appear in that order); 50 per page with the filters kept. Each row has one next-step button for the simple forward moves (Processing, Ready, Dispatched, Completed) when the viewer may make them. Confirm (branch or slip) and Cancel (reason) stay on `/admin/orders/<id>`. A row that moved meanwhile shows "This order has changed".
  - WhatsApp click-to-chat link (`wa.me`, not the Business API) on each row and on the order page: digits only, a leading `0` becomes `92`, a leading `92` is kept, 9 or 10 digits after `92`; any other number gets no link. The message names the order and its status.
  - New-order alert on the staff side: a "New orders" card on the dashboard (Pending orders and slips waiting for review), a red count badge on the "Online orders" menu item ("99+" above 99), for owner, branch_manager and online_staff. "New" means Pending; nothing remembers who has looked. The dashboard and the board refresh themselves every 60 seconds while the tab is visible (no sound, no live push); the badge changes only on pages that refresh or when staff navigate.
  - New-order email over SMTP (nodemailer; Gmail with an app password): sent after `place_order` saved the order, in the background (`after()`), to `ORDER_ALERT_EMAIL`. It holds the order number, time, customer name and phone, pickup shop or "Delivery", payment method, total and a link to the order; no product lines. Settings: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `ORDER_ALERT_EMAIL` (server-only; names in `.env.example`). Best effort: with a setting missing nothing is sent and a warning is logged; a failed send is logged (no settings) and never affects the order. No email for a bot, a refused order or a slip upload.
- **Implemented (013):** no new table.
  - Function `track_order(number, phone)` (server-only since 014, callable by anyone before; `SECURITY DEFINER`, read-only). It finds the order by the exact number and the phone by its digits (spaces, `+` and `-` ignored; `+92 300...` does not match `0300...`, as for the slip page). Every miss (unknown number, wrong phone, empty or badly typed input) raises the same `check_violation` `order:track_not_found`, so it never reveals whether an order exists.
  - It returns one JSON object with only: number, status, pickup or delivery, payment method, slip state, order time, total, the pickup shop's **name** (pickup only; a delivery order never names a branch, even after Confirm), the lines (name, unit, price, quantity, line total as saved) and the history (status and time, oldest first). It never returns the customer's name, phone, email, address or note, a status-change reason, or a staff member.
  - Anonymous visitors still read nothing from any table directly.
  - App: public page `/track` (in the `(track)` route group, with the website header and footer through the shared `site-shell`; `noindex`, not in the sitemap, never cached). The number and phone are posted as a form, so the phone is never in an address. `/track?number=WEB-...` fills only the number box. Links from the footer and from the checkout confirmation. Each status has one plain sentence for the customer; a Pending bank-transfer order with no slip or a rejected slip links to `/payment-slip`. A filled trap field gets the same "not found" text.
  - Rate limits (014): 10 tries per 10 minutes per visitor address and 20 per hour per typed order number, counted whether or not the order exists, so the limit reveals nothing about an order. 
  - WhatsApp (013 P6, owner OK 2026-10-21 because it is only text in the click-to-chat link: no API, no cost): the message staff send from the board and the order page also says where to follow the order (`<site address>/track`, with order number and phone).
- **Implemented (014):**
  - Table `rate_limit_hits` (bucket, hashed key, time; indexed on the three; RLS on, no policies, no grants, so only the function below and the service role touch it). Function `check_rate_limit(bucket, key_hash, limit, window_seconds)` (service role only, `SECURITY DEFINER`): one caller at a time per bucket and key, deletes that bucket's rows older than a day, counts the hits inside the window, returns `false` without counting when the limit is reached and `true` after counting otherwise. Empty bucket or key, or a limit or window below 1, is a `check_violation`.
  - **Server-only functions:** `place_order`, `submit_inquiry`, `track_order`, `payment_slip_target` and `submit_payment_proof` are revoked from `public`, `anon` and `authenticated` and granted to `service_role`. The four public server actions call them with the secret key, after the limit check. The publishable key is public, so before this anyone could call them at `/rest/v1/rpc` and skip any limit in the app. The catalogue and site read functions (`catalog_*`, `site_*`) stay callable by anyone.
  - Limits (owner-approved): order 5 per 10 minutes per visitor address; inquiry 3 per 10 minutes; tracking 10 per 10 minutes per address and 20 per hour per typed order number; slip upload 5 per hour per address and 10 per hour per order number. Past a limit the visitor sees "Too many tries. Please wait a few minutes and try again." The trap field is answered first and counts nothing; a form that fails its basic checks (an empty field, no file, an empty cart) is refused before it counts. A badly typed order number on the tracking page is not one of those: it counts and gets the normal "not found".
  - Keys: HMAC-SHA256 with `RATE_LIMIT_SECRET` of the visitor's address (first `x-forwarded-for` entry, then `x-real-ip`, else `unknown`) or of the typed order number (trimmed, upper-cased). The raw address and number are never stored. **Fail open:** without the secret, or if the check errors, the request goes through and the problem is logged without the key or value.
  - Error monitoring: Sentry (`@sentry/nextjs` 11.4.0, pinned), off without `NEXT_PUBLIC_SENTRY_DSN`; in the browser it is loaded only when a DSN is set (it was about 137 KB on every page). Sentry 11 collects nearly everything by default, so every data-collection item is switched off and `scrubEvent` is a second line of defence: it drops request bodies, cookies, headers, query strings, the user, extras and local variables, and masks phone-like numbers. A name written inside an error message is not recognised.
  - Error pages: global, staff area and tracking page; they report browser-side crashes only (a server error carries a `digest` and was already reported). The site error page's "Try again" used a prop name Next 16.4.1 no longer has; fixed.
  - Performance: staff session loader waits for a real request (`connection()`), which removed 33 `Date.now()` prerender warnings; the dev-only instant-navigation check is limited to pages that opt in (`manual-warning`). Lighthouse (mobile, production build on the dev PC, staging data): performance 93 to 99, accessibility 100, best practices 100, SEO 100 except `/track` 63 (deliberate `noindex`).
  - Backups: `docs/operations.md` (Pro plan recommended, restore steps, off-site copy of the database and the three storage buckets, weekly routine). Nothing is scheduled.
  - Not built: scheduled backups, point-in-time recovery, a restore drill, source-map upload, uptime monitoring, CAPTCHA, limits on staff actions or on the login page.
- **Planned:**
  - Product barcodes (bonus).

## Invariants
1. Stock movements are insert-only. Corrections are new `adjustment` rows that carry a reason.
2. Stock on hand must never go negative (003 D2). The database function that writes a movement rejects it.
3. Money is `bigint` paisa. Totals are computed in the DB function, never trusted from the client.
4. Every change to a price, a stock adjustment or an order status writes to `audit_log`.
5. Online orders affect stock only at two points:
   - **→ Confirmed:** one `online_order` movement per line deducts the stock.
   - **Confirmed / Processing / Ready / Dispatched → Cancelled:** one `return` movement per line puts the stock back.
   - Cancelling a **Pending** order changes no stock, because nothing was deducted.
   - There is no reservation step.
6. Order status changes and the stock movements they cause happen in one Postgres function (RPC), in one transaction. That function also enforces the role rules below; the UI hiding a button is not enough.
7. A bank-transfer order cannot move to Confirmed unless `payment_proof_status = approved`.
8. Cancelling a Dispatched order requires a non-empty reason, stored in the status history and the audit log.
9. Invoices are immutable. A mistake is corrected with a stock adjustment, not by editing or voiding the invoice (returns are a bonus item, not built).
10. An invoice number is never reused and never skipped by a failed sale; numbers count up by one per branch and year.

## Online order statuses
Exactly 7 statuses, all visible to the customer: **Pending, Confirmed, Processing, Ready, Dispatched, Completed, Cancelled**.

```
 Pending ──► Confirmed ──► Processing ──► Ready ──► Dispatched ──► Completed   (delivery)
   │       (deduct stock)                   │                          ▲
   │                                        └──────────────────────────┘        (pickup: Ready → Completed)
   │
   ├──► Cancelled  (no stock change)
   └── Confirmed / Processing / Ready / Dispatched ──► Cancelled  (return stock)
```

| From → To | Stock effect | Allowed roles |
|---|---|---|
| Pending → Confirmed (COD) | deduct (`online_order`) | owner, branch_manager, online_staff (decided, 010 D1) |
| Pending → Confirmed (bank transfer, only after slip approved) | deduct (`online_order`) | owner, branch_manager, online_staff (decided, 010 D1) |
| Pending → Cancelled | none | owner, branch_manager, online_staff |
| Confirmed → Processing | none | owner, branch_manager, online_staff |
| Processing → Ready | none | owner, branch_manager, online_staff |
| Ready → Dispatched (delivery) | none | owner, branch_manager, online_staff |
| Ready → Completed (pickup) | none | owner, branch_manager, online_staff |
| Dispatched → Completed | none | owner, branch_manager, online_staff |
| Confirmed / Processing / Ready → Cancelled | return (`return`) | owner, branch_manager |
| Dispatched → Cancelled (**reason required**) | return (`return`) | owner, branch_manager |

| Slip action | Allowed roles |
|---|---|
| Approve / reject a slip (`payment_proof_status`) | owner, branch_manager |

Rules:
- COD and bank-transfer orders both start at **Pending**.
- Bank-transfer slip review is **not** a status. It is a flag on the Pending order: `payment_proof_status` ∈ {submitted, approved, rejected}.
- **Pickup** orders go Ready → Completed. **Delivery** orders go Ready → Dispatched → Completed.
- Completed and Cancelled are final.
- `cashier` has no access to online orders.

## Data access and security rule
A direct Drizzle/Postgres connection **bypasses RLS**. Therefore:
1. Anything that depends on who is logged in goes through the **Supabase client with the user's session**, so RLS applies.
2. Direct Drizzle connections are allowed **only in server-only code** (never imported by client components). They are for:
   - migrations
   - seeding
   - trusted server actions that call RPC functions
3. Every such server action **checks the caller's role itself** before it acts.
4. Public write and lookup functions are **server-only** (014): a function that saves a visitor's data or finds one person's order is granted to `service_role` only. The public server action checks the rate limit and then calls it with the secret key. Only read-only functions of public data (`catalog_*`, `site_*`) are callable by `anon`.

Ownership:
- **Drizzle owns:** tables, columns, enums and indexes (`src/db/schema/*.ts` → `drizzle-kit generate` → `supabase/migrations/`). TypeScript types come from the schema (`InferSelectModel` / `InferInsertModel`).
- **Hand-written SQL migrations own:** RLS policies, Postgres functions (RPC), triggers and seed data.

## Decided (by owner)
- Stack: Next.js + TypeScript + Supabase + Drizzle ORM + Vitest + Vercel.
- No Docker. Development runs against a hosted Supabase **staging** project.
- No branch-to-branch transfers in Plan 3.
- No staff self-sign-up; staff are created by the owner, who sets the initial password (001, D1).
- Any active staff member may read the branch list (001, D3).
- English only (Urdu is out of scope).
- No udhaar/credit ledgers (out of scope).
- Order rules: pickup skips Dispatched; Dispatched may be cancelled with a reason; bank-transfer orders need an approved slip before Confirmed; status permissions as in the table above.
- New-order email alerts go to the owner's email until the client names a recipient. Owner 2026-10-20 (012 D1): sent over SMTP with a Gmail app password (no provider HTTP API); spec in `docs/specs/012-order-board-alerts/`.
- CI runs unit tests only. RLS tests are run by the developer against staging.
- Products and categories are written by the owner only. One retail price everywhere (not per branch) (002, D1/D2).
- `audit_log` exists from 002; price changes are logged by a database trigger (002, D3).
- Stock quantities are fractional with up to 3 decimals (`numeric(12,3)`), parsed from strings, never floats (003 D1, answers Q15).
- Stock on hand may not go negative (003 D2, answers Q8).
- Stock is written by owner (any branch) and branch_manager (own branches); it is read by owner, branch_manager and cashier for their branches; thresholds are set by owner and branch_manager (003 D3/D4, answers the stock part of Q14).
- A product is low when a threshold is set and on hand ≤ threshold (answers Q18).
- POS (004, owner 2026-10-17; answers Q3, Q4, Q5): the cashier gives no discount, branch_manager and owner may discount up to the subtotal; invoice numbers are `<BRANCHCODE>-<YYYY>-<NNNNNN>`, per branch, reset yearly; no tax; 80 mm receipt plus an A4 PDF; line total rounded half-up to 1 paisa; cash only (cash received and change); only shops can sell. Discounts are one amount on the whole invoice. Spec in `docs/specs/004-pos-billing/`.
- POS (004, confirmed by owner on approval 2026-10-17; answers Q21 and the POS part of Q14): branch_manager may use POS; a cashier sees only invoices of their own branch; invoices are immutable (no edit, no void).
- Reports and dashboard (005, owner 2026-10-17; answers the reports part of Q14): reports are open to owner (all branches) and branch_manager (own branches); cashier and online_staff have none. Dashboard: owner/manager see today's sales and low stock; cashier sees their shop's sales and low stock; online_staff sees links only. Reports are printed from the browser (no CSV/PDF). The stock report shows quantities only. Spec in `docs/specs/005-dashboard-reports/`.
- Reports and dashboard, as built in 005 (see the 005 entry above for what the owner decided on 2026-10-17): days and months are counted in Asia/Karachi time; "sales" is the invoice total after discount; the dashboard low-stock link goes to the stock page; the cashier sees their shop's full low list on the dashboard. These were proposed in the 005 spec and built as written; the owner confirmed them by approving 005 (2026-10-17).
- Public catalogue (006, owner 2026-10-17): a product is **In stock** when its stock on hand is above 0 at any active branch (shop or godown, counted per branch); the quantity is never shown. This is an interim rule until open question 1 (which branch fulfils online orders) is answered; then only `private.product_in_stock` changes. Every active product in an active category is public (no per-product "show online" flag). The public catalogue shows the retail price. Search is a simple case-insensitive "contains" on name and description with a category filter. Out-of-stock products stay listed. Proposals P1 to P6 in the 006 spec were approved with the spec.
- Business website (007, owner 2026-10-17): inquiries are read by the **owner only**; each has a new / handled flag, set by the owner, and is never otherwise edited or deleted; the public site lists **active shops only** with name, address, phone and a Google Maps link built from the address (no map API, no new branch column); all website text and the WhatsApp number live in `src/content/site.ts` as placeholders until the client supplies the real text; WhatsApp is a click-to-chat link, not the Business API; no email alert for inquiries (not in Plan 3, open question 25). Proposals P1 to P6 in the 007 spec were approved with the spec. Spec in `docs/specs/007-business-website/`.
- Website content admin (008, bonus, owner 2026-10-17): only the **owner** manages banners and featured products (D1); they appear on the **home page only** (D2); 008 was built before 009 (D3). Proposals P1 to P8 in the 008 spec were approved with the spec. During the build the owner also decided: a backslash is refused in banner links; deleting a banner needs no "are you sure" step; the staff nav overflow at 390 px is fixed later, not in 008. Spec in `docs/specs/008-website-content-admin/`.
- Cart and order form (009, owner 2026-10-19): a **pickup** order names the active shop the customer picks; a **delivery** order has no branch until staff assign one (D1, interim answer to the pickup part of Q1); **no delivery fee** on the website, staff confirm delivery charges by phone (D2, Q6 stays open); in 009 staff get a **read-only** order list and detail page for owner, branch_manager and online_staff (D3); only **in-stock** products can be ordered and nothing is reserved (D4). Proposals P1 to P10 in the 009 spec were approved with the spec. During the build the owner also approved that `catalog_cart` returns only active products in active categories. Spec in `docs/specs/009-cart-order-form/`.
- Slip upload and review (011, owner 2026-10-20): the customer uploads on the confirmation screen and on a public page found by order number + phone (D1); a rejected slip may be replaced while the order is Pending, and every slip and decision is kept (D2); owner, branch_manager and online_staff may see a slip, only owner and branch_manager approve or reject (D3); JPEG, PNG, WebP or PDF up to 5 MB (D4). Proposals P1 to P10 in the 011 spec were approved with the spec, and so were N1 (the public upload uses the secret-key client, after the database says the order may take a slip), N2 (6 MB server-action limit) and N3 (a footer link). Spec in `docs/specs/011-slip-upload/`.
- Order board and alerts (012, owner 2026-10-20): the new-order email goes over SMTP with a Gmail app password, not a provider API (D1); dashboard card, menu badge and a 60-second auto-refresh, no sound or live push (D2); the board is the filtered order list with one next-step button per row, Confirm and Cancel stay on the order page (D3); WhatsApp click-to-chat with 03xx -> 923xx (D4). Proposals P1 to P7 in the 012 spec were approved with the spec, and so were N1 (nodemailer packages), N2 (the five mail settings) and N3 (one real test email), and N4 (the board opens on Pending). Spec in `docs/specs/012-order-board-alerts/`.
- Order tracking (013, owner 2026-10-21): the customer sees status, a dated timeline and a summary (items, total, pickup shop or Delivery, payment method, slip state), never a staff name (D1); staff reasons are never shown (D2); number and phone are sent by form only, never in an address (D3); links from the confirmation screen and the footer (D4). Proposals P1 to P7 in the 013 spec were built as written (P6, the WhatsApp line, with the owner's OK that it uses no API and no cost). Spec in `docs/specs/013-order-tracking/`.
- Hardening (014, owner 2026-10-21): rate limits are enforced in the database and the five public functions are server-only (D1); recommend Supabase Pro plus a written restore and off-site copy routine, no scheduled job (D2); Sentry free plan (D3); performance pass with advisors, Lighthouse, the known warning and error pages (D4). Proposals P1 to P7 in the 014 spec were built as written with the limit numbers approved. Differences: the official Supabase advisors could not be run (the connector had no access to staging), so read-only catalog queries replaced them; `supabase db dump` needs Docker, which the project does not have. Spec in `docs/specs/014-hardening/`.
- Plan 3 scope is exactly the coverage table in `docs/roadmap.md`. Nothing else is promised.

## Open questions (ask the client; do not invent answers)
1. How many branches and godowns are there? Which branch fulfils online orders? (006 uses "any active branch" for In stock until this is answered. 009, owner 2026-10-19: a pickup order names the shop the customer picks; a delivery order has no branch until staff assign one.)
2. Are prices per branch or the same everywhere? (Built as **one price everywhere** in 002. Confirm with the client; per-branch prices would be a later change.)
3. ~~Receipt format (thermal 58/80mm)?~~ Decided: 80 mm (004). Open: barcode scanners (barcodes are bonus).
4. ~~GST/tax on invoices? Invoice numbering format?~~ Decided (004): no tax; `<BRANCHCODE>-<YYYY>-<NNNNNN>`, per branch, reset yearly.
5. ~~Who may give discounts, how large?~~ Decided (004): owner and branch_manager, up to the subtotal; cashier none. Open: see Q20.
6. Delivery areas and delivery charges? (009, owner 2026-10-19: no fee on the website for now; staff confirm delivery charges by phone.)
7. Does COD have an order-value limit?
8. ~~Is negative stock ever allowed?~~ Decided: no (003 D2).
9. How will existing data be imported (product list, opening stock per branch)?
10. ~~Who may confirm a Pending order (Pending → Confirmed)? Is online_staff allowed, or only owner/branch_manager?~~ Decided (010 D1, owner 2026-10-19): owner, branch_manager (own branches) and online_staff.
11. Who is the `online_staff` in practice (a dedicated person, or managers doing both)?
12. How long are payment slips kept before deletion? (011 keeps every slip and never deletes one.)
13. Which email address(es) should receive new-order alerts? (Interim, 012: one address, the owner's, set as `ORDER_ALERT_EMAIL`; several recipients would be a later change.)
14. Which staff sections does each role see? Feature 001 only wires the decided ones (dashboard: all; POS: owner, branch_manager, cashier; online orders: owner, branch_manager, online_staff; branches and staff admin: owner). `branch_manager` may use POS (decided, 004). Reports are decided (005 D1): owner and branch_manager only. Open: which roles see products (002 built the admin pages owner-only; all active staff can read them in the database). Stock is decided (003 D3/D4).
15. (002) Product units: a fixed list (pcs, box, kg, m ...) or free text? (Fractional quantities: decided yes, 3 decimals, 003 D1.)
16. (002) Do products need a product code / SKU besides the bonus barcode?
17. (003) Should the purchase cost price be recorded when stock is received? (Needed for any profit report; not in Plan 3.)
18. ~~(003) Is a product "low" when a threshold is set and on hand ≤ threshold?~~ Decided: yes (owner, 2026-10-17).
19. (004) The client's logo file and the exact shop name / address text for the A4 invoice header.
20. (004) Does the client want a per-branch or per-manager discount limit later? (Built as unlimited up to the subtotal for manager and owner.)
22. (005) Should cashiers get a daily closing report later (bonus)?
23. (006) The final public website address, to set as `NEXT_PUBLIC_SITE_URL` in Vercel (sitemap and canonical links use it).
24. (007) The real text for the home, about and 3 division pages, and the WhatsApp number for click-to-chat. (Placeholders in `src/content/site.ts` until then.)
25. (007) Should a new website inquiry send an email alert, and to whom? (Not in Plan 3; inquiries are only shown in the admin.)
26. (008) The real banner pictures and text, and which products to feature, for the demo. (The owner adds them in `/admin/site`; nothing is set up until then.)
27. (009) The bank account details to show for bank-transfer orders (bank, account title, account number or IBAN). (Placeholders in `src/content/site.ts` until then.)
28. (014) The client's production Supabase plan and who pays for it. Recommended: Pro (about $25 a month, daily backups kept 7 days); the Free plan has no backups and pauses after a week without use. See `docs/operations.md`.
29. (014) Who receives the Sentry error-alert emails, and who owns the Sentry account after handover. (Nothing is sent until the client creates a project and `NEXT_PUBLIC_SENTRY_DSN` is set.)
30. (014) Who makes the weekly off-site copy of the database and the three storage buckets, and where it is kept. It needs Docker Desktop or `pg_dump` on that person's computer. See `docs/operations.md` sections 4 to 6.
21. ~~(004) Confirm with the client: invoices cannot be edited or voided, and a cashier sees only their own branch's invoices.~~ Decided: yes (owner, 2026-10-17). Returns / refunds are a bonus item, not built.
