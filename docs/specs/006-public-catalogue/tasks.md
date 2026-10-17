# 006 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes.

- [ ] **1. Slugs + catalogue functions migration.** Drizzle generated `slug` columns (`pnpm db:generate`), hand-written `catalog_public_functions` SQL; push to staging (**owner says yes first**). Product/category form message for a slug clash.
  Done when: `supabase db push` succeeded against `STAGING_PROJECT_REF` only; existing rows have slugs; advisors show only the expected SECURITY DEFINER warnings for the new functions; `pnpm check` passes.
- [ ] **2. RLS tests for the catalogue functions.** `tests/rls/catalog_public.rls.test.ts` as in plan.md.
  Done when: `pnpm test:rls` passes against staging; anonymous still denied on the tables; no test rows left.
- [ ] **3. Public data layer.** `src/lib/supabase/public.ts`, `src/lib/catalog/public.ts` (+ tests), `public-data.ts` with `'use cache'`, `next.config.ts` image host, `NEXT_PUBLIC_SITE_URL` in `.env.example`.
  Done when: unit tests cover param parsing (junk, bounds), paging maths, row mapping, JSON-LD; `pnpm check` passes.
- [ ] **4. Site layout + product list, search, categories.** `(site)/layout.tsx`, `/products`, `/categories/[slug]`, card, stock badge, pager, search form, `not-found` / `error`.
  Done when: `pnpm build` compiles the routes; in a browser on staging (demo data) an anonymous visitor browses, searches and pages; an inactive category gives 404.
- [ ] **5. Product detail page.** `/products/[slug]` with `generateMetadata`, image, description, price, stock badge, JSON-LD.
  Done when: an inactive or unknown product gives 404; page HTML has the title, canonical URL and Product JSON-LD and no quantity; route compiles.
- [ ] **6. SEO: sitemap and robots.** `src/app/sitemap.ts`, `src/app/robots.ts`, default site metadata.
  Done when: `/sitemap.xml` lists exactly the public products and categories; `/robots.txt` disallows `/admin`; `pnpm build` passes.
- [ ] **7. Playwright check (optional, owner may drop).** Anonymous golden path: open `/products`, search, open a product, see price and stock badge.
  Done when: `pnpm test:e2e` passes against staging.
- [ ] **8. Docs + close-out.** `docs/domain.md`, roadmap status `review`, handoff report.
  Done when: `pnpm check` and `pnpm test:rls` pass; report lists what was run and what was not verified.
