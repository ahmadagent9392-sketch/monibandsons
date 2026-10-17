# 008 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes.

- [x] **1. Schema, policies, bucket and public functions migration.** (Migrations `20261017164720_free_shaman.sql` (Drizzle: `site_banners`, `featured_products`) and `20261017164739_site_content.sql` (hand-written: owner-only RLS on both tables, `updated_at` trigger, `site-images` bucket and its 4 owner policies, `site_banners_public`, `catalog_featured`, grants) pushed to staging after the owner's yes. `supabase projects list` showed `cjzpyupegkssdgbzvxie` as the linked project; the dry run listed only these two migrations; a second dry run afterwards says "Remote database is up to date". `pnpm check` passes, 656 unit tests (no new ones in this task). One tightening of P2 in the link check: a backslash is refused too, because browsers read `/\host` as `//host` (written as `chr(92)` so the template string cannot eat it). **Not verified: none of the new policies, functions or the bucket has been called yet (task 2); the link regex is untested against real input; the Supabase advisors were not checked.**) Drizzle `site_banners` and `featured_products` in `src/db/schema/site.ts` (`pnpm db:generate`), hand-written `site_content` SQL (RLS, trigger, `site-images` bucket and policies, `site_banners_public`, `catalog_featured`, grants); push to staging (**owner says yes first**, dry run first).
  Done when: `supabase db push` succeeded against `STAGING_PROJECT_REF` only with only the new migrations; `pnpm check` passes.
- [ ] **2. RLS tests.** `tests/rls/site_content.rls.test.ts` as in plan.md, including the storage bucket.
  Done when: `pnpm test:rls` passes against staging; anonymous still denied on every table; no `rls-tmp-` rows or files left.
- [ ] **3. Content library.** `src/lib/site/content.ts` (+ tests): banner and featured Zod schemas, link rule, image path and URL, row mappers; bucket parameter in `src/lib/catalog/images.ts` (product tests unchanged and passing).
  Done when: unit tests cover every link case in P2, the length and order limits, and the mappers; `pnpm check` passes.
- [ ] **4. Admin: banners.** `site` section in `permissions.ts` (+ test), `/admin/site` page (banner part), new / edit forms with image upload, create / update / delete / active actions (+ action tests: non-owner rejected before any database call, bad input, database text hidden, tag invalidated).
  Done when: as the owner on staging a banner is added with an image, edited with a new image (old file gone from the bucket), switched off and on, and deleted (row and file gone); other roles have no nav link and get "not allowed".
- [ ] **5. Admin: featured products.** Featured part of `/admin/site`: add from the active products, change order, remove, "hidden" note (+ action tests).
  Done when: as the owner on staging a product is featured, a second add is refused with a message, the order changes, and it is removed.
- [ ] **6. Home page.** `getHomeContent()` with `cacheTag`, banner row and featured section on `/`, shared product card.
  Done when: `pnpm build` passes; in a browser on staging the home page shows active banners and visible featured products in order, hides inactive ones, shows no empty sections with none, has no horizontal scroll at 390 px and 1280 px; a save in `/admin/site` shows on the next home page load.
- [ ] **7. Playwright check (optional, owner may drop).** The owner adds a banner (with a test image) and features a product; an anonymous visitor sees both on the home page; the test cleans up its rows and file.
  Done when: `pnpm test:e2e` passes against staging.
- [ ] **8. Docs + close-out.** `docs/domain.md` (008 access rules, tables, bucket, functions, D1-D3, Q26), roadmap status `review`, handoff report.
  Done when: `pnpm check` and `pnpm test:rls` pass; report lists what was run and what was not verified.
