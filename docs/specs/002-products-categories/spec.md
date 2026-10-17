# 002 spec: Products and categories

Status: **done (approved by the owner 2026-10-17)**. Covers Plan 3 coverage item 2 (see `docs/roadmap.md`).

## Why
POS (004), stock (003) and the online catalogue (006) all need a product list with categories, units and a retail price.

## Decisions (owner, 2026-10-17)
- D1: Only the **owner** creates and edits products and categories. Every active staff member can read them.
- D2: **One retail price everywhere** (not per branch). Stored as integer paisa. Per-branch prices would be a later change if the client asks (domain.md open question 2).
- D3: `audit_log` is created in this feature. Price changes are written to it by a database trigger (domain invariant 4). Feature 003 reuses it for stock adjustments.

## User stories
- As the owner I create, edit and deactivate categories.
- As the owner I create, edit and deactivate products: name, description, category, unit, retail price (entered in rupees), one image.
- As any active staff member I can view the product list (read access in the database; the admin page for non-owners arrives with POS in 004).
- As the owner I can see that a price changed, from what, to what, by whom, and when.

## Acceptance criteria
- [ ] Owner can create, edit and deactivate a category; names are unique.
- [ ] Owner can create, edit and deactivate a product; names are unique; a product has exactly one category.
- [ ] Price is entered as rupees (e.g. `1,234.50`), stored as `bigint` paisa (`123450`); negative values and more than 2 decimals are rejected. No floats.
- [ ] Owner can upload one image per product (jpeg, png, webp, max 2 MB) to Supabase Storage and see it on the list and edit pages.
- [ ] A product price change (and a product's initial price) writes an `audit_log` row with actor, old and new values.
- [ ] Non-owner staff and anonymous visitors cannot insert or update categories, products or images; anonymous cannot read categories or products.
- [ ] Only the owner can read `audit_log`; nobody can write it directly.
- [ ] Nothing is deleted: categories and products are deactivated.
- [ ] RLS integration tests cover every new table and the storage bucket for each role plus anonymous.

## Out of scope
- Barcodes (bonus), SKU/product codes, multiple images, variants.
- Per-branch prices.
- Stock quantities (003), the public catalogue and SEO slugs (006), POS (004).
- Bulk/CSV import (domain.md open question 9).

## New open questions (added to `docs/domain.md`)
- Unit of measure: free text for now. Should it be a fixed list (pcs, box, kg, m ...)?
- Can quantities be fractional (kg, metres)? This decides the stock quantity type in 003.
- Do products need a product code / SKU besides the bonus barcode?
