# Domain model: Munzir and Sons

Single source of truth for vocabulary and invariants. Tables are **planned**; none exist yet.
Update this file whenever a feature changes the model.

## Glossary
| Term | Meaning |
|---|---|
| Branch | A location that holds stock: a shop or a godown (warehouse). Shops and godowns are distinguished by a `kind` field. |
| Product | An item the business sells. |
| Stock movement | One immutable ledger row that changes the quantity of a product at a branch. |
| Stock on hand | Sum of movements for a (branch, product). Derived, never stored as the source of truth. |
| Invoice | A counter (POS) sale at a branch. |
| Online order | A customer order placed on the website. |
| Paisa | 1/100 PKR. All money is stored as integer paisa. |

## Roles (feature 001)
- **owner**: everything, all branches.
- **branch_manager**: their branch(es) only.
- **cashier**: billing at their branch only.
The exact permissions for each role are **to be confirmed** (see open questions).

## Planned entities
- `branches`, `staff_profiles` (user → role, branch)
- `products`, `categories`; units, barcodes and price lists are TBC
- `stock_movements`: type ∈ {purchase, sale, transfer_out, transfer_in, adjustment, online_order, return}
- `invoices`, `invoice_items`
- `orders`, `order_items`, `payment_proofs`
- `audit_log`

## Invariants
1. Stock movements are insert-only. Corrections are new `adjustment` rows that carry a reason.
2. A transfer is two movements (`transfer_out` + `transfer_in`) written in one transaction.
3. Stock on hand must not go negative unless a rule explicitly allows it (**TBC**).
4. Money is `bigint` paisa. Totals are computed in the DB function, not trusted from the client.
5. Every change to a price, a stock adjustment or an order status writes to `audit_log`.

## Online order states
```
pending ──► confirmed ──► packed ──► dispatched ──► delivered
   │            │            │
   ▼            ▼            ▼
payment_review (bank transfer only, before confirmed)    cancelled (from any non-final state)
```
- COD: `pending → confirmed`.
- Bank transfer: `pending → payment_review → confirmed`, or `→ cancelled` if the payment is rejected.
- Which roles may move an order to each state is **TBC**.

## Open questions (ask the client; do not invent answers)
1. How many branches and godowns are there? Which branch fulfils online orders?
2. Are prices per branch or per customer type (retail/wholesale)? Are credit (udhaar) ledgers needed?
3. Receipt format (thermal 58/80mm or A4)? Barcode scanners?
4. GST/tax on invoices? Who may give discounts, and how large?
5. Delivery areas, charges, courier vs own rider?
6. Is negative stock ever allowed (e.g. selling before receiving is recorded)?
7. How will existing data be imported (product list, opening stock per branch)?
8. Language: English only, or English + Urdu?
9. Who approves bank-transfer payments, and who may cancel orders?
10. Can staff self-sign-up? (Default assumption: no; the owner invites staff.)
