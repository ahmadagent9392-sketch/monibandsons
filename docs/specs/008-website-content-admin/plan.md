# 008 plan: Website content admin (bonus)

Status: **review (spec, plan and tasks approved by owner 2026-10-17, including P1-P8; built as below, with the differences listed under "As built")**.

## Approach
Same split as 006/007. The owner writes two small tables through RLS with the session Supabase client (single-table writes, so no RPC is needed). Anonymous visitors get **no new table access**: the home page reads through two read-only `SECURITY DEFINER` functions. Banner images use a new public bucket with owner-only write policies, copied from `product-images` (002).

## Schema (Drizzle, `src/db/schema/site.ts` → `pnpm db:generate`)
- Table `site_banners`, RLS enabled:
  - `id` uuid pk, `title` text not null, `subtitle` text null, `image_path` text not null, `link_url` text null, `sort_order` integer not null default 0, `is_active` boolean not null default true, `created_at`, `updated_at` timestamptz not null default now().
  - Checks: title 1..80 after trim; subtitle null or 1..200; `image_path` 1..300; `link_url` null, or `^/([^/].*)?$` (a site path, not `//`), or `^https://[^[:space:]]+$`, up to 500; `sort_order` between -1000 and 1000.
  - Index on (`is_active`, `sort_order`).
- Table `featured_products`, RLS enabled:
  - `product_id` uuid pk → `products.id` (on delete cascade; products are never deleted, so this only keeps test cleanup simple), `sort_order` integer not null default 0 (same range check), `created_at` timestamptz not null default now().
- Export from `src/db/schema/index.ts`; types via `InferSelectModel`.

## Hand-written SQL migration (`pnpm exec supabase migration new site_content`)
- RLS on `site_banners` and `featured_products`: SELECT, INSERT, UPDATE, DELETE policies for `private.is_owner()` only. `revoke all ... from anon`. Nobody else gets rows.
- `updated_at` trigger on `site_banners` (`private.set_updated_at`).
- Bucket `site-images`: public, 2 MB, JPEG/PNG/WebP; four owner-only policies on `storage.objects` for `bucket_id = 'site-images'`, as in `20261017075552_storage_product_images.sql`.
- `public.site_banners_public() returns table (id uuid, title text, subtitle text, image_path text, link_url text)`: active banners by `sort_order, created_at, id`, limit 5. `stable security definer set search_path = ''`. Execute: `anon`, `authenticated`.
- `public.catalog_featured() returns table` with the same columns as `catalog_product` minus `description` (id, slug, name, unit, retail_price_paisa, image_path, category_slug, category_name, in_stock): featured products that are active in an active category, by `sort_order, name, id`, limit 8; `in_stock` via `private.product_in_stock`. Execute: `anon`, `authenticated`.
- All functions: `revoke all ... from public`, explicit grants.

## App code
- `src/lib/site/content.ts` (+ tests): Zod schemas for a banner (P1, P2: link check matching the DB) and a featured entry; `bannerImagePath(bannerId, mime, uuid)` → `banners/<id>/<uuid>.<ext>`; `siteImageUrl(supabaseUrl, path)`; row mappers for the two public functions. Reuses `validateImageFile` and `IMAGE_EXTENSIONS` from `src/lib/catalog/images.ts`; make the bucket name a parameter there instead of copying the code (small refactor, product behaviour unchanged, its tests still pass).
- `src/lib/site/public-data.ts`: `getHomeContent()` with `'use cache'`, `cacheLife` (5 min) and `cacheTag("site-content")`, calling both functions via `src/lib/supabase/public.ts`. Before writing, read the Next.js 16 docs in `node_modules/next/dist/docs/` for `cacheTag`, `revalidateTag` / `updateTag` and server actions.
- `src/app/(site)/page.tsx`: banner row (P4) above the intro, featured products section after it, using the existing catalogue product card (extract it into a shared component if it lives inside a page). A failed read shows the page without those sections (like the 007 shop list), never an error page.
- Admin:
  - `src/lib/auth/permissions.ts`: `site` section, label "Website", href `/admin/site`, roles `["owner"]` (+ test).
  - `src/app/(admin)/admin/(app)/site/page.tsx`: `requireSection("site")`, banners table (image thumbnail, title, link, order, active) and featured list (name, order, a "hidden" note when the product or category is inactive).
  - `site/banners/new/page.tsx`, `site/banners/[id]/edit/page.tsx`, `banner-form.tsx`: image upload in the browser with the session client, like `products/product-image.tsx`.
  - `site/actions.ts`: owner role check, Zod, then the session client: create / update / delete banner (delete also removes the image file), add / reorder / remove featured product (unique-violation → "already featured"). Every successful save invalidates the `site-content` tag and revalidates `/admin/site`. Database messages are never shown to the user.

## RLS tests (`tests/rls/site_content.rls.test.ts`, existing `helpers.ts`)
Actors: anonymous, owner, branch_manager, cashier, online_staff, inactive user.
- Owner: insert, update, delete a banner; add, reorder, remove a featured product; table checks reject a bad link (`http://`, `javascript:`, `//host`), an empty or too-long title, an out-of-range order; a duplicate featured product is refused.
- Everyone else: no rows from either table, insert / update / delete refused.
- `site_banners_public`: active banners only, at most 5, in order, exactly the 5 public columns, for anon and staff.
- `catalog_featured`: hides an inactive product and a product in an inactive category, at most 8, in order, no stock quantity column.
- Storage `site-images`: owner can upload, replace and delete; other roles and anon cannot write; a file in the bucket is publicly readable; a wrong MIME type is rejected by the bucket.
- Anonymous still has no rows from `products`, `site_banners`, `featured_products`.
- Cleanup of `rls-tmp-` banners, featured entries, products, categories and storage objects in `afterAll`.

## Docs
`docs/domain.md` (access in 008, the two tables, the bucket, the functions, D1-D3, Q26), `docs/roadmap.md` status.

## Files touched
`src/db/schema/{site,index}.ts`, `supabase/migrations/*` (generated + `site_content`), `src/lib/catalog/images{,.test}.ts` (bucket parameter), `src/lib/site/{content,public-data}.ts` (+ tests), `src/app/(site)/page.tsx` and a shared product card component, `src/app/(admin)/admin/(app)/site/**`, `src/lib/auth/permissions{,.test}.ts`, `tests/rls/site_content.rls.test.ts`, optionally `e2e/*` (task 7), `docs/*`.

## As built (differences from the plan above)
- Link check: a backslash is refused too, because browsers read `/\host` as `//host` (owner OK'd). The database pattern is `^/([^/[:space:]][^[:space:]]*)?$` or `^https://[^/[:space:]][^[:space:]]*$`, plus no `chr(92)`, so a site path or address with a space is refused as well.
- `src/lib/catalog/images.ts` gained `imageExtension` and `publicImageUrl(url, bucket, path)` instead of a bucket parameter on the old functions; the product functions use them and behave as before.
- The featured-row mapper is `mapFeaturedRows` in `src/lib/catalog/public.ts` (it reuses the catalogue's private card mapper), not in `content.ts`. `content.ts` also has `isBannerImagePath` (a form can only point at its own banner's folder) and the admin-list helpers `mapFeaturedAdminRows` and `shownFeaturedIds`.
- The banner id is made with `crypto.randomUUID()` when the "new banner" page opens and is part of the form, so the image can be uploaded to `banners/<id>/` before the row exists.
- The browser uploads the file with the session client, then the action saves the path. If the save fails, the form removes the file it just uploaded.
- `getHomeContent()` became two cached reads, `getHomeBanners()` and `getFeaturedProducts()`, both tagged `site-content`, so one failing does not hide the other. A save calls `updateTag("site-content")` and `revalidatePath("/admin/site")`.
- The product card already was a shared component (`ProductCard`), so nothing was extracted. The banner row is `src/components/site/banner-row.tsx`. `next.config.ts` got a `site-images` entry in `images.remotePatterns`.
- `e2e/site-content.spec.ts` (task 7) was kept.

## Needs the owner
- Approval of 008 and a hand check on staging.
- Banner pictures and text for the demo (Q26).
