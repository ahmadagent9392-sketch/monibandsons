# 013 spec: Customer order tracking page

Status: **done (approved by the owner 2026-10-21; no hand check was recorded with the approval)**. Covers Plan 3 coverage item 13 (customer tracking page, order number + phone, no login) (`docs/roadmap.md`). Builds on the orders from 009, the status history from 010 and the slips from 011. Rate limits are 014.

## Why
A customer who placed an order on the website has no way to see what happened to it. They only have the order number from the confirmation screen and must phone the shop to ask. `/track` is an empty placeholder. The Milestone 3 demo needs "Track an order by number + phone".

## Decisions (owner, 2026-10-21)
- D1: after a match the page shows the **current status**, a **dated timeline** of the status changes and a **summary**: products, quantities, line totals and total, the pickup shop or "Delivery", the payment method and, for bank transfer, the slip state. It never shows staff names.
- D2: the **reason** staff type (for example when they cancel a Dispatched order) is **never shown** to the customer. A cancelled order says "Cancelled" and asks the customer to contact the shop.
- D3: the number and phone are sent by a **form post only**. The phone never goes into the address bar, browser history or server logs. There is no shareable link that carries the phone.
- D4: `/track` is linked from the **order confirmation screen** and the **site footer** (the owner left the choice of places to Claude).

## Proposed (owner to approve)
- P1: one new **database function**, `track_order(number, phone)`, callable without a login, as `payment_slip_target` in 011. No new table and no change to a table. It matches the order number exactly and the phone by its digits (spaces, `+` and `-` ignored; `+92 300…` does not match `0300…`, the same rule as the slip page). Every miss (unknown number, wrong phone, badly typed input) gives **one and the same** refusal, so the page never reveals whether an order exists.
- P2: the function returns only what D1 needs: number, status, pickup or delivery, payment method, slip state, order time, total, the pickup shop's **name** (pickup only; a delivery order never shows which branch or godown sends it), the lines (product name, unit, price, quantity, line total as saved on the order) and the history (status and time only). It does **not** return the customer's name, phone, email, address or note, any reason or any staff member, because anyone who knows the number and the phone can open the page.
- P3: each status gets one plain sentence for the customer, for example Pending "We have your order and will call you to confirm it", Ready "Your order is ready" plus "for pickup at <shop>" or "and will be sent out soon". A Pending bank-transfer order with no slip yet, or a rejected slip, shows a link to `/payment-slip`.
- P4: `/track` stays in the `(track)` route group but looks like the rest of the website: the header and footer move from the website layout into one shared component used by both. The page is not indexed, not in the sitemap and never cached.
- P5: the link on the confirmation screen is `/track?number=WEB-…` and fills in the order number box. The phone is never put in a link (D3).
- P6 (optional, owner may drop): the WhatsApp message staff send from the board (012) gets one more line, "Track it at <site>/track".
- P7: spam and guessing: the hidden trap field used by the other public forms, and the single refusal (P1). There is no rate limit until 014, so until then someone who knows an order number could try many phone numbers. Known and accepted gap until 014.

## User stories
- As a customer I enter my order number and phone and see that my order is Confirmed, when it was placed and when it was confirmed.
- As a customer who paid by bank transfer I see that my slip was rejected and follow the link to upload a new one.
- As a customer I see which shop to collect my pickup order from once it is Ready.
- As a customer who made a typo I get a calm "We could not find an order with that number and phone" without learning whether the number exists.

## Acceptance criteria
- [x] `/track` has a form with order number and phone; the right pair shows the status, the timeline (status and time, oldest first), the lines, the total, pickup shop or "Delivery", payment method and slip state. (Unit tests; browser.)
- [x] A wrong number, a wrong phone, a badly typed number and a filled trap field all show the same "not found" message; nothing reveals whether the number exists. (RLS tests; unit tests.)
- [x] The result never contains the customer's name, phone, email, address or note, a staff reason or a staff member, and a delivery order never names a branch. (RLS tests.)
- [x] Anonymous visitors still read nothing from any table directly. (RLS tests.)
- [x] A Pending bank-transfer order with no slip or a rejected slip shows the link to `/payment-slip`; other orders do not. (Unit tests; browser.)
- [ ] The confirmation screen and the footer link to `/track`; the confirmation link fills in the number; the phone never appears in an address. (Browser: the footer link, the `?number=` fill-in and the phone kept out of the address. The confirmation screen builds its link with `trackHref`, unit-tested, but nobody has clicked that link on the confirmation screen, so this stays open.)
- [x] `/track` has the website header and footer, is `noindex` and is not in the sitemap. (Browser.)
- [ ] Hand check by the owner on staging.

## Out of scope
- Customer accounts or login (out of Plan 3). An "order history" of all of one customer's orders.
- Automatic SMS / WhatsApp / email messages on a status change (out of Plan 3 or not promised). WhatsApp Business API.
- Courier live tracking (out of Plan 3). Delivery dates or times.
- Cancelling or changing an order from the tracking page.
- Rate limits (014).
