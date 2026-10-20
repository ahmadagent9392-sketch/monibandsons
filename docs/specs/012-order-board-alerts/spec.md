# 012 spec: Staff order board and new-order alerts

Status: **review (built 2026-10-20; spec approved incl. P1-P7 and N1-N4; the real email and the owner's hand check are still open)**. Covers Plan 3 coverage items 12 (order management, with 010) and 14 (new-order alerts) (`docs/roadmap.md`). Builds on the orders from 009, the status machine from 010 and the slips from 011. Tracking is 013, rate limits 014.

## Why
Since 010 staff can move an order through every status, but only one at a time from its own page. `/admin/orders` is a plain newest-first list with no filter, no search and no actions. Nothing tells staff that a new order has come in unless they reload the list, and there is no quick way to message the customer. The Milestone 3 demo needs "New-order alert by email and on the dashboard".

## Decisions (owner, 2026-10-20)
- D1: the new-order **email** goes out over **SMTP with a Gmail app password** (no provider HTTP API). It is sent by the server right after the order is saved, without making the customer wait. It goes to one address, the owner's email for now (open question 13).
- D2: the **dashboard** shows a "New orders" card (Pending orders and slips waiting for review, linking to the board). The "Online orders" item in the staff menu shows a **count badge**. The dashboard and the board **refresh by themselves every 60 seconds**. No sound and no live push.
- D3: the **board** is the existing `/admin/orders` list with **status tabs with counts**, a **branch filter**, **search by order number or phone**, and **one "next step" button per row** for the simple moves (→ Processing, → Ready, → Dispatched, → Completed). Confirm (it may need a branch or an approved slip) and Cancel (it may need a reason) stay on the order page.
- D4: a **WhatsApp click-to-chat link** to the customer (`wa.me`, not the WhatsApp Business API). The phone is reduced to its digits; a leading `0` becomes `92`, a leading `92` is kept, and any other number gets no link. The message is prefilled with the order number and its status. The link appears on the order page and on each board row.

## Proposed (owner to approve)
- P1: **no database change**: no migration, no new table or function. Counts, filters and search are read with the viewer's own login, so each role sees only the orders it may already see (009/010). The row buttons use the existing status change, which re-checks role, branch and move (010).
- P2: "New" means **Pending**. "Slips to review" means a Pending order whose slip is `submitted`. Nothing remembers who has already looked at an order.
- P3: the email contains the order number, time, customer name and phone, the pickup shop or "Delivery", the payment method, the total and a link to the order in the admin. It contains no product lines.
- P4: the email is **best effort**. If it cannot be sent, the order is still placed, the customer sees the normal confirmation, and the server logs the failure (never the password). With the mail settings missing nothing is sent and a warning is logged. A refused order or a bot (honeypot) sends nothing.
- P5: no email when a slip is uploaded; the dashboard card shows waiting slips. (Owner may ask for one.)
- P6: the badge is shown to owner, branch_manager and online_staff only. It counts the Pending orders that person can see and shows "99+" above 99.
- P7: who may press a row button follows the role table in `docs/domain.md`. A row that has moved since the page loaded gets the existing "This order has changed; reload the page" message.

## User stories
- As online_staff I see on the dashboard that 3 orders are Pending, open the board on the Pending tab and work through them.
- As a branch manager I filter the board to my shop and move Ready pickup orders to Completed with one click each.
- As the owner I get an email when a customer places an order, with a link that opens the order.
- As staff I tap the WhatsApp link on an order to message the customer about it.
- As staff I find an order by typing its number or the customer's phone.

## Acceptance criteria
- [x] The board has tabs Pending, Confirmed, Processing, Ready, Dispatched, Completed, Cancelled and All, each with the count the viewer can see; a branch filter (the viewer's branches) and a search by order number or phone; filters survive paging. (Unit tests; browser.)
- [x] Each row shows one button for the next simple move when the viewer may make it; Confirm and Cancel are only on the order page. A stale row gets the "has changed" message. (Unit tests; browser per role.)
- [x] owner, branch_manager (own shops, plus delivery orders with no branch) and online_staff see only their orders on the board, in the counts and in the badge; cashier is sent away. (Browser per role; existing orders RLS tests.)
- [x] The dashboard shows a "New orders" card for owner, branch_manager and online_staff; the card and the badge pick up a new order within about 60 seconds without a reload. (Browser.)
- [x] A WhatsApp link opens `wa.me/92…` with the order number and status for `03…`, `92…` and `+92 …` numbers; other numbers show no link. (Unit tests; browser.)
- [ ] Placing an order on the website sends one email to the alert address with the details in P3; with mail settings missing or a failing send, the order is still placed and the customer sees the normal confirmation. (Unit tests with a fake mail transport: done. One real email on staging, checked by the owner: **not done**, the SMTP settings are not in `.env.local` yet.)
- [ ] Hand check by the owner on staging.

## Out of scope
- WhatsApp Business API or any automatic WhatsApp / SMS message (out of Plan 3). Browser push notifications, sounds, live (Realtime) updates.
- Email on slip upload (P5), on status changes, or to the customer. Email for website inquiries (Q25). Staff invite emails.
- Several alert recipients or a recipient setting in the admin (Q13; the address is an env setting).
- The customer tracking page (013). Rate limits (014). A kanban view. Bulk actions on several orders.
