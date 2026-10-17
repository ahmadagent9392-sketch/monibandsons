# 006 spec: Public online catalogue

Status: **review (spec, plan and tasks approved by owner 2026-10-17, including P1-P6; built, waiting for owner approval)**. Covers Plan 3 coverage item 9 (online product catalogue). See `docs/roadmap.md`. First feature of Milestone 2; the cart (009) builds on it.

## Why
Customers must be able to find the shop's products on the web (Google included), see the price and whether it is available, before the cart and order form arrive in 009.

## Decisions (owner, 2026-10-17)
- D1: a product shows **"In stock"** when its stock on hand is above 0 at **any active branch** (shops and godowns). Otherwise **"Out of stock"**. The quantity is never shown or sent to the browser. This holds until open question 1 (which branch fulfils online orders) is answered.
- D2: **every active product in an active category** is public. No per-product "show online" flag.
- D3: the public catalogue shows the **retail price** (the one price everywhere, 002 D2).
- D4: search is a simple **case-insensitive "contains"** match on product name and description, with a category filter. No full-text search.

## Proposed, approved by owner (2026-10-17)
- P1: URLs: `/products` (all products, search, paging), `/categories/<slug>` (one category), `/products/<slug>` (product detail). Slugs come from the name automatically (lower case, letters and digits joined by `-`); the owner does not type them. Renaming a product changes its URL (no redirects from old URLs).
- P2: two products whose names give the same slug (e.g. "Pipe 1/2" and "Pipe 1-2") cannot both exist; the owner's product form says so.
- P3: the catalogue pages are cached for a short time, so a price, product or stock change can take **up to about 5 minutes** to show on the public site. The staff side is not cached.
- P4: 24 products per page, sorted by name. Out-of-stock products are still listed (marked "Out of stock"), not hidden.
- P5: a product with no image shows a neutral placeholder.
- P6: 006 adds only a minimal public header (name, Products link, search box) and footer. The home, about, division and contact pages are 007.

## User stories
- As a visitor I open `/products`, browse by category, search by name, and page through results.
- As a visitor I open a product and see its name, image, description, unit, price and "In stock" / "Out of stock".
- As the owner I want Google to index the product and category pages (titles, descriptions, sitemap).

## Acceptance criteria
- [x] Anonymous visitors see only active products in active categories; an inactive product or a product in an inactive category shows the "not found" page with a `noindex` tag and appears in no list, search or sitemap. (Owner accepted 2026-10-17: the HTTP status can be 200 on the first request for a new unknown address and 404 afterwards, because Next.js streams the page shell first.) (RLS tests; curl on staging with a deactivated demo product: not-found page, gone from list and category page.)
- [x] "In stock" / "Out of stock" follows D1, including: no movements = out of stock; stock only at an inactive branch = out of stock; stock at a godown only = in stock. (RLS tests.)
- [x] No stock quantity, branch, cost or staff data reaches the browser (checked in the RLS tests on the function results and in the page HTML). (RLS tests on the function results; page HTML on staging and in the Playwright test.)
- [x] Anonymous still cannot read any table directly (`products`, `categories`, `stock_movements`, ...); the catalogue reads only through the new catalogue functions. (RLS tests.)
- [x] Search matches name or description, ignores case, treats `%` and `_` as plain characters, and handles empty, very long and odd input without an error. (RLS tests; the app also cuts the text to 100 characters.)
- [ ] Paging works past 24 results; a junk or out-of-range `?page=` falls back safely. (Database paging, limits and offsets: RLS tests. Junk `?page=` and `?page=999`: unit tests and browser. **The pager buttons were never clicked with more than 24 products** (staging has 13), so this stays open.)
- [x] Each product and category page has its own title, description and canonical URL; product pages carry Product structured data (price in PKR, availability); `/sitemap.xml` lists every public product and category; `/robots.txt` disallows `/admin`. (curl on staging after a build; the product list also has a canonical URL that ignores `?q=` and `?page=`. Google's structured-data test was not run.)
- [x] Prices are shown from integer paisa with the existing `formatPaisa`. (Unit tests, browser.)
- [x] RLS integration tests cover every new function as anonymous, each staff role and an inactive user. (`tests/rls/catalog_public.rls.test.ts`, 52 tests. Not covered: an authenticated user with no staff profile at all.)
- [ ] Hand check by the owner on staging with the demo data (`pnpm db:seed:demo`). (Open: waiting for the owner.)

## Out of scope
- Cart, order form, checkout (009). Website pages: home, about, divisions, branches, contact (007). Banners and featured products (008, bonus).
- Showing quantities or per-branch availability, filters by price, sorting options, product variants, reviews, related products, Urdu, barcodes.

## Open questions
- Q1 stays open (which branch fulfils online orders). D1 is the interim rule; when Q1 is answered, only the stock function changes.
