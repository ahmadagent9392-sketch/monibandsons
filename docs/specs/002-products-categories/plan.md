# 002 plan: Products and categories

Status: **done (approved by the owner 2026-10-17)**. Built as planned; the one addition is `setProductImage` (a plain-argument server action that records the uploaded path) and an image-path check in `productImageSchema`. Design changes during build: stop and propose an edit here.

## Drizzle schema (`src/db/schema/`, all `.enableRLS()`)
`catalog.ts`
- `categories`: `id` uuid pk default random; `name` text not null unique; `is_active` bool not null default true; `created_at` / `updated_at` timestamptz not null default now().
- `products`: `id` uuid pk; `category_id` uuid not null -> categories (on delete restrict) + index; `name` text not null unique; `description` text; `unit` text not null; `retail_price_paisa` bigint (`mode: "number"`) not null with `check (retail_price_paisa >= 0)`; `image_path` text; `is_active` bool not null default true; `created_at` / `updated_at`.

`audit.ts`
- `audit_log`: `id` bigint identity pk; `occurred_at` timestamptz not null default now(); `actor_id` uuid (null = system); `entity` text not null; `entity_id` uuid; `action` text not null; `old_values` jsonb; `new_values` jsonb; index on (`entity`, `entity_id`).

Export from `index.ts`; types via `InferSelectModel` / `InferInsertModel`. `pnpm db:generate` writes one migration.

## Hand-written SQL migrations (`pnpm exec supabase migration new ...`)
Reuse `private.current_staff_role()` and `private.is_owner()` (`20261017053950_auth_helpers.sql`) and the `updated_at` trigger function (`20261017053959_updated_at_triggers.sql`). Style follows `20261017053955_rls_branches_staff.sql`.
1. `rls_catalog`
   - `revoke all ... from anon`; `revoke delete, truncate ... from authenticated` on categories, products.
   - select: `(select private.current_staff_role()) is not null`; insert/update: `(select private.is_owner())`; no delete policy.
   - `updated_at` triggers on both tables.
2. `audit_log`
   - `revoke all from anon`; `revoke insert, update, delete, truncate from authenticated`; select policy owner only.
   - `private.audit_product_price()` `security definer`, `set search_path = ''`: AFTER INSERT, and AFTER UPDATE when `retail_price_paisa` is distinct from old; inserts actor (`auth.uid()`), entity `products`, old/new price.
3. `storage_product_images`
   - Bucket `product-images`: public read, 2 MB limit, `image/jpeg`, `image/png`, `image/webp`. Public read is deliberate: these images are for the website (006).
   - `storage.objects` policies: insert/update/delete only for the owner on this bucket.

## App code
Follow the branches admin (`src/app/(admin)/admin/(app)/branches/*`, `src/lib/branches/schema.ts`): Zod schema, `requireRole("owner")` in every action, session Supabase client (RLS applies), `revalidatePath` + `redirect`.
- `src/lib/money.ts`: `parseRupeesToPaisa` (string parsing, no floats; rejects negatives, more than 2 decimals, junk) and `formatPaisa`. Unit tests.
- `src/lib/catalog/schema.ts` (+ tests): category and product create/update/active schemas.
- `src/lib/auth/permissions.ts`: add `products` section (`/admin/products`, owner) and `categories` (`/admin/categories`, owner); extend `permissions.test.ts`. Read-only views for other roles come with POS (004), pending domain.md question 14.
- Routes under `src/app/(admin)/admin/(app)/`: `categories/` and `products/` each with list, `new`, `[id]/edit`, `actions.ts`, `actions.test.ts` (guard rejects non-owner). Product list has a category filter.
- Image upload: the browser Supabase client uploads to `product-images/<productId>/<uuid>.<ext>` under the owner's session, then the server action saves `image_path`. This avoids the server-action body-size limit. **Confirm in `node_modules/next/dist/docs/` during task 7** (Next 16 differs from training data).

## RLS tests (`tests/rls/`, existing `helpers.ts`)
- `catalog.rls.test.ts`: every actor (owner, manager, cashier, online, inactive, anon) x select/insert/update/delete on both tables.
- `audit_log.rls.test.ts`: owner's price change creates a row; only owner reads; nobody can insert/update/delete directly.
- `product_images.rls.test.ts`: owner uploads; other roles and anon denied; public URL readable.
- Test rows are cleaned up with the owner/admin client in `afterAll`. Audit rows from tests are removed with the admin client.

## Docs
`docs/domain.md` (entities implemented, Q2 decided, Q14 partly, new open questions), `docs/roadmap.md` status, `docs/setup.md` only if a step changes.

## Files touched
`src/db/schema/{catalog,audit,index}.ts`, `supabase/migrations/*`, `src/lib/{money,catalog/*}.ts`, `src/lib/auth/permissions*.ts`, `src/app/(admin)/admin/(app)/{categories,products}/**`, `tests/rls/{catalog,audit_log,product_images}.rls.test.ts`, `docs/*`.

## Needs the owner
- Approval of this spec/plan/tasks before task 1.
- Explicit "yes" this session before the first `supabase db push` (task 2).
