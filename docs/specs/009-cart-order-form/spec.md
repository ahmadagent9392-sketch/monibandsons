# 009 spec: Cart and order form

Status: **done (approved by owner 2026-10-19; no hand check was recorded with the approval)**. Spec, plan and tasks were approved by the owner on 2026-10-19, including P1-P10. Covers Plan 3 coverage items 10 (cart and order form, pickup / delivery) and the COD and bank-transfer choice of item 11 (the slip upload is 011), and starts item 12: orders arrive as **Pending** and are visible to staff (`docs/roadmap.md`). Last feature of Milestone 2; builds on the public catalogue (006) and the website (007).

## Why
Customers want to order from the website without an account: put products in a cart, say whether they collect or want delivery, choose cash on delivery or bank transfer, and get an order number. Staff must see these orders. Processing them (confirm, cancel, stock) comes in Milestone 3 (010-013).

## Decisions (owner, 2026-10-19)
- D1: a **pickup** order names the **shop** the customer picks from the list of active shops. A **delivery** order has **no branch** yet; staff assign one later (010 / 012), before stock can move. (Interim answer to Q1 for pickup; which branch delivers stays open.)
- D2: **no delivery fee** on the website. The total is the products only; the form says delivery charges are confirmed by staff by phone. No delivery-area list. (Q6 stays open.)
- D3: in 009 staff get a **read-only** order list and detail page at `/admin/orders`, for owner, branch_manager and online_staff (the roles already set for "Online orders"). No status actions; those come with 010 / 012.
- D4: only **in-stock** products can be ordered. "Add to cart" is shown for in-stock products only, and the order is checked again when it is placed. Nothing is reserved; stock moves on Confirmed (010).

## Proposed (owner to approve)
- P1: the cart lives in the visitor's browser (`localStorage`), not in the database, and holds only product ids and quantities. Names, prices and stock are always read fresh from the catalogue. A product that has become inactive or out of stock is shown in the cart as "no longer available" and cannot be ordered.
- P2: quantities are whole numbers from 1 to 999 per product; up to 30 different products per order. (Units like "m" or "kg" are still ordered in whole units online; fractional quantities stay a POS matter.)
- P3: the order form asks for: name (required, up to 100), phone (required, same rule as the contact form: 7 to 20 characters of digits, spaces, `+` or `-`), optional email (up to 200), pickup or delivery, the shop (pickup only) or the delivery address (delivery only, required, up to 500), COD or bank transfer, and an optional note (up to 500).
- P4: the price of each line is taken from the database when the order is placed, never from the browser. Line total = unit price x quantity (whole numbers, no rounding). Order total = sum of the lines (no fee, no discount, no tax). If a price changed since the cart was shown, the order is still placed at the current price and the confirmation shows the real total.
- P5: order numbers are `WEB-<YYYY>-<NNNNNN>`, counting up by one per calendar year in Asia/Karachi time, never reused; a refused order uses no number (same as invoices).
- P6: every order is created as **Pending**, with one first entry in the status history (from nothing to Pending, by the customer). Customer, address and lines are kept as typed (name, unit and price snapshots on each line) and are never edited by the website.
- P7: after placing the order the visitor sees a confirmation on the same page: order number, lines, total, pickup shop or delivery address, and what happens next. For bank transfer it shows the bank account details (placeholders in `src/content/site.ts` until the client gives them, Q27) and says that staff will contact them about the payment slip (the slip upload is 011). The cart is then emptied. The order cannot be opened again from the website until tracking (013).
- P8: who sees orders in the admin (read only in 009): owner and online_staff see all orders; branch_manager sees pickup orders at their own branches and all delivery orders that have no branch yet; cashier, an inactive user and anonymous see none (cashier has no access to online orders, `docs/domain.md`).
- P9: spam: a hidden trap field (a filled field looks successful and saves nothing), like the contact form, and the checks above. Rate limits come with 014.
- P10: the site header gets a "Cart" link with the number of items. The cart and checkout pages are not cached and are not in the sitemap; the product page stays cached, with the "Add to cart" button added on the client.

## User stories
- As a visitor I add in-stock products to a cart, change quantities and remove items.
- As a visitor I place an order for pickup at a shop, or for delivery to my address, paying cash on delivery or by bank transfer, without an account, and get an order number.
- As staff (owner, branch_manager, online_staff) I see new Pending orders with the customer, pickup or delivery, payment method, lines and total.

## Acceptance criteria
- [x] An in-stock product can be added to the cart from its page; an out-of-stock product has no "Add to cart" button. The cart keeps its items after a page reload and shows current names, prices and a total; quantities can be changed (1 to 999) and items removed. (Browser, task 4.)
- [x] A visitor can place a COD pickup order and a bank-transfer delivery order (and the other two combinations); each gets a `WEB-<YYYY>-<NNNNNN>` number, is saved as Pending with one status-history entry, and the confirmation shows the number, lines and total (and the bank details for a bank transfer). The cart is then empty. (Browser, task 5; e2e, task 7. The other two combinations, COD delivery and bank-transfer pickup: RLS tests and action unit tests, not in a browser.)
- [x] The database, not the browser, decides prices and totals; a changed price in the request has no effect. (RLS tests: price, total and status fields in the request are ignored.)
- [x] An order is refused with a message and saves nothing (and uses no number) when: the cart is empty, a product is inactive, in an inactive category, out of stock or unknown, a quantity is outside 1 to 999, there are more than 30 lines, a product appears twice, name or phone is missing or bad, a delivery order has no address, a pickup order has no shop or names a godown or an inactive shop. (RLS tests for every case, including "no number used"; the message for each code: unit tests; in a browser: the empty form, pickup without a shop and a product that went out of stock while the form was open.)
- [x] Anonymous visitors get nothing from any order table; they write orders only through one function, and the shop list for pickup comes from a read-only function with public fields only. (RLS tests.)
- [x] Owner and online_staff see every order in `/admin/orders`; branch_manager sees only the pickup orders of their branches and the delivery orders with no branch; cashier gets the "not allowed" page; anonymous goes to the login page. Nobody can change an order in 009. (RLS tests and browser, task 6.)
- [x] Customer text (name, address, note) shows as text in the admin, never as HTML. (Browser, task 6: `<b>`, `<i>` and `<script>` shown as text, no such elements in the page.)
- [x] RLS integration tests cover every new table and function as anonymous, each staff role and an inactive user. (`tests/rls/orders.rls.test.ts`, 89 tests.)
- [ ] Hand check by the owner on staging. (Not recorded: the owner approved 009 on 2026-10-19 without mentioning one.)

## Out of scope
- Confirm, cancel or any other status change, and stock movements (010). Slip upload and review (011). Order board actions, alerts and email (012). Order tracking (013). Rate limits (014).
- Delivery fees and areas (Q6), a COD order-value limit (Q7), discounts or coupons, online payment gateways, customer accounts, saved addresses, editing or cancelling an order from the website, reserving stock, assigning a branch to a delivery order (010 / 012), fractional quantities online, Urdu.

## Open questions
- Q1 (existing): which branch delivers a delivery order. 009 leaves it empty (D1).
- Q6 (existing): delivery areas and charges. 009 charges nothing (D2).
- Q7 (existing): a COD order-value limit. 009 has none.
- Q27 (new): the bank account details to show for bank transfer (bank, account title, account number or IBAN).
