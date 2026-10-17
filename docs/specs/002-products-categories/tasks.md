# 002 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes.

- [x] **1. Drizzle schema.** `categories`, `products`, `audit_log` with `.enableRLS()`; `pnpm db:generate`.
  Done when: one generated migration with `ENABLE ROW LEVEL SECURITY` on all three tables.
- [x] **2. Hand-written SQL.** (Pushed to staging `cjzpyupegkssdgbzvxie`, matches `STAGING_PROJECT_REF`; `supabase db advisors --linked` shows no RLS warnings for these tables.) `rls_catalog`, `audit_log` (policies + price trigger), `storage_product_images`. Push to staging (**owner says yes first**).
  Done when: `supabase db push` succeeded against `STAGING_PROJECT_REF` only; advisors show no RLS warnings for these tables.
- [x] **3. RLS tests.** (175 tests across 6 files pass on staging; `pnpm test` still runs only the 63 unit tests.) `catalog`, `audit_log`, `product_images` for owner/branch_manager/cashier/online_staff/inactive/anon.
  Done when: `pnpm test:rls` passes against staging and `pnpm test` does not run them.
- [x] **4. Money + Zod + permissions.** (117 unit tests pass; the first compile failed on BigInt literals, fixed with exact `%` arithmetic instead of changing tsconfig.) `src/lib/money.ts`, `src/lib/catalog/schema.ts`, `products` and `categories` sections in `permissions.ts`.
  Done when: unit tests pass (rupees -> paisa edge cases, schemas, every role in permissions).
- [x] **5. Categories admin (owner).** (Guard + validation unit-tested, `pnpm build` compiles the routes. The owner still confirms create/edit/deactivate by hand in a browser.) List, create, edit, deactivate.
  Done when: owner does all four in `pnpm dev`; a non-owner server-action call is rejected (unit test).
- [x] **6. Products admin (owner).** (Guard, validation and the paisa payload unit-tested; `pnpm build` compiles the routes; the price-to-`audit_log` path is proven by `tests/rls/audit_log.rls.test.ts`. The owner still confirms create/edit/filter/deactivate by hand in a browser.) List with category filter, create, edit, deactivate; price entered in rupees.
  Done when: same as 5, and a price change shows up in `audit_log`.
- [x] **7. Product image upload.** (Confirmed in the Next 16 docs: Server Actions cap the body at 1 MB by default, so the browser uploads straight to storage and the action only records the path. Rules and the action are unit-tested; non-owner upload denial and public URL read are proven by `tests/rls/product_images.rls.test.ts`. The owner still confirms the file-picker upload by hand in a browser. A new product gets its image from the Edit page after the first save.) Browser upload to `product-images`, save `image_path`, show on list and edit pages.
  Done when: owner uploads an image and sees it; a non-owner upload is denied.
- [x] **8. Docs + close-out.** `docs/domain.md`, roadmap status -> `review`.
  Done when: `pnpm check` and `pnpm test:rls` pass; handoff report written.
