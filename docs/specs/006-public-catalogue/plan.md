# 006 plan: Public online catalogue

Status: **review (spec, plan and tasks approved by owner 2026-10-17, including P1-P6; built, waiting for owner approval)**. Design changes during the build: stop and propose an edit here.

## Approach
Anonymous visitors get **no new table access**. The public site reads through three read-only `SECURITY DEFINER` functions that return only public fields and an `in_stock` boolean. This keeps the existing rule "anonymous gets nothing from any table" true and keeps stock quantities in the database.

## Schema (Drizzle, `src/db/schema/catalog.ts` → `pnpm db:generate`)
- `categories.slug` and `products.slug`: `text`, **generated always as stored** from `name`:
  `trim(both '-' from regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g'))`, `unique`, plus a check `slug <> ''`.
  Generated, so existing rows get a slug in the migration and the owner never types one. A clash raises 23505 like a duplicate name (P2).
- No other column changes.

## Hand-written SQL migration (`pnpm exec supabase migration new catalog_public_functions`)
All three: `language sql` or `plpgsql`, `stable`, `security definer`, `set search_path = ''`, `revoke all from public; grant execute to anon, authenticated`. Only active products in active categories.
- Private helper `private.product_in_stock(p_product_id uuid) returns boolean`: `exists` over `sum(quantity) > 0` per active branch from `stock_movements` joined to `branches` (`is_active`). (D1; uses the existing `(branch_id, product_id)` index.)
- `public.catalog_categories() returns table (id, slug, name, product_count int)`: active categories with at least one public product, by name.
- `public.catalog_search(p_query text default null, p_category_slug text default null, p_limit int default 24, p_offset int default 0) returns table (id, slug, name, unit, retail_price_paisa bigint, image_path, category_slug, category_name, in_stock boolean, total_count bigint)`:
  - query trimmed, max 100 chars, `\`, `%` and `_` escaped, `ilike` on name or description (D4); null/empty query = all.
  - `p_limit` clamped to 1..48, `p_offset` >= 0 and <= 100000; otherwise `check_violation`.
  - `total_count` = `count(*) over ()` so one call gives the page and the total. Order by name, id.
- `public.catalog_product(p_slug text) returns table (... the search columns + description)`: zero or one row.
- No quantity, branch, timestamps or staff columns in any result.

## App code
- `src/lib/supabase/public.ts`: cookie-less Supabase client with the publishable key (anonymous), safe inside `'use cache'`.
- `src/lib/catalog/public.ts` (+ tests): Zod parse of `q` / `page` (junk → defaults), page ↔ offset maths, row mapping (image URL via existing `productImageUrl`), JSON-LD builder (pure).
- `src/lib/catalog/public-data.ts`: `'use cache'` + `cacheLife('minutes')` wrappers calling the three functions (P3). Errors throw to the route's `error.tsx`.
- `next.config.ts`: `images.remotePatterns` for the Supabase storage host (`/storage/v1/object/public/product-images/**`).
- Routes in `src/app/(site)/`:
  - `layout.tsx` (minimal header with search form + footer, P6), `products/page.tsx` (list + search + paging), `products/[slug]/page.tsx` (detail, `generateMetadata`, JSON-LD script, `notFound()`), `categories/[slug]/page.tsx`, `not-found.tsx`, `error.tsx`.
  - Shared: `product-card.tsx`, `stock-badge.tsx`, `pager.tsx`, `search-form.tsx` (plain GET form, no client JS needed).
- `src/app/sitemap.ts` and `src/app/robots.ts` (disallow `/admin`); base URL from a new optional env `NEXT_PUBLIC_SITE_URL` (added to `.env.example`, falls back to `http://localhost:3000`).
- Owner product form: the unique-violation message becomes "A product with this name, or a very similar one, already exists." (and the same for categories), with the existing tests updated.
- Read the Next.js 16 docs in `node_modules/next/dist/docs/` for `use cache`, `cacheLife`, `generateMetadata`, `sitemap`, `robots` and `next/image` before writing each.

## RLS tests (`tests/rls/catalog_public.rls.test.ts`, existing `helpers.ts`)
As anonymous, each staff role and an inactive user: functions callable and return only public rows; inactive product / inactive category hidden; in-stock cases (no movements, positive at shop, godown only, only at an inactive branch, sold down to 0); no quantity or branch in results; search ignores case, `%`/`_` literal, empty query, 101-char query rejected, limit/offset bounds; `catalog_product` of an inactive or unknown slug returns nothing; slug generation and clash (23505); anonymous still denied on `products`, `categories`, `stock_movements`. Cleanup in `afterAll`.

## Docs
`docs/domain.md` (access in 006, slugs, the functions, D1-D4, Q1 interim rule), `docs/roadmap.md` status.

## Files touched
`src/db/schema/catalog.ts`, `supabase/migrations/*` (generated + `catalog_public_functions`), `src/lib/supabase/public.ts`, `src/lib/catalog/public*.ts`, `src/app/(site)/**`, `src/app/{sitemap,robots}.ts`, `src/app/(admin)/admin/(app)/{products,categories}/actions{,.test}.ts` (message only), `next.config.ts`, `.env.example`, `tests/rls/catalog_public.rls.test.ts`, optionally `tests/e2e/*` (task 7), `docs/*`.

## Needs the owner
- Approval of this spec/plan/tasks, including P1-P6.
- Explicit "yes" this session before the `supabase db push` (task 1).
