# 007 plan: Business website

Status: **done (approved by owner 2026-10-17)**. Spec, plan and tasks were approved by the owner on 2026-10-17, including P1-P6. Design changes during the build: stop and propose an edit here.

## Approach
Static content pages come from one content file (D4), so they need no database. The two dynamic parts follow the 006 pattern: anonymous visitors get **no new table access**. They read the shop list and submit inquiries only through `SECURITY DEFINER` functions. The owner reads inquiries through RLS with the session client.

## Schema (Drizzle, new `src/db/schema/site.ts` → `pnpm db:generate`)
- Enum `inquiry_topic`: `general`, `associates`, `solution_hub`, `social_media`, `products`.
- Table `inquiries`, RLS enabled:
  - `id` uuid pk, `name` text not null, `phone` text not null, `email` text null, `topic` inquiry_topic not null default `general`, `message` text not null, `created_at` timestamptz not null default now(), `handled_at` timestamptz null, `handled_by` uuid null (→ `auth.users`).
  - Checks: name 1..100 after trim; phone `^[0-9+\- ]{7,20}$`; email null or up to 200 with a simple `@` pattern; message 1..2000; `handled_at` and `handled_by` both null or both set.
  - Index on `created_at desc` (admin list).
- Export from `src/db/schema/index.ts`; types via `InferSelectModel`.

## Hand-written SQL migration (`pnpm exec supabase migration new site_inquiries_functions`)
All functions: `security definer`, `set search_path = ''`, `revoke all ... from public`, explicit grants.
- `public.submit_inquiry(p_name text, p_phone text, p_email text, p_topic public.inquiry_topic, p_message text) returns uuid`: trims, turns an empty email into null, inserts, returns the id. Bad input fails on the table checks (check_violation). Execute: `anon`, `authenticated`.
- `public.set_inquiry_handled(p_id uuid, p_handled boolean) returns void`: raises insufficient_privilege unless the caller is an active owner. The check is written so a null role is refused (the 004 trap). Sets `handled_at = now(), handled_by = auth.uid()` or clears both. Unknown id → no_data_found. Execute: `authenticated`.
- RLS on `inquiries`: one SELECT policy for the active owner (reuse the existing role helper from 001). No INSERT, UPDATE or DELETE policies; table grants only `select` to `authenticated`. Deleting is left to the service role, only for RLS test cleanup.
- `public.site_branches() returns table (name text, address text, phone text)`: active branches with `kind = 'shop'`, by name. `stable`. Execute: `anon`, `authenticated`.

## App code
- `src/content/site.ts`: site name, tagline, home and about text, the 3 divisions (slug, name, summary, body paragraphs, services list), WhatsApp number and prefilled text. Placeholder copy marked `PLACEHOLDER` (D4).
- `src/lib/site/inquiry.ts` (+ tests): Zod schema matching the DB checks (P2), honeypot field name, topic labels.
- `src/lib/site/links.ts` (+ tests): `whatsappLink(number, text)` (digits only, `encodeURIComponent`), `mapsLink(address)` (`https://www.google.com/maps/search/?api=1&query=...`).
- `src/lib/site/public-data.ts`: `'use cache'` + `cacheLife` (as in `src/lib/catalog/public-data.ts`) around `site_branches`, via `src/lib/supabase/public.ts`; Zod-checks the rows.
- Routes in `src/app/(site)/`:
  - `layout.tsx`: nav (P1) and a footer with the WhatsApp link and contact link.
  - `page.tsx` (home: intro, 3 division cards, link to products, link to contact), `about/page.tsx`, `divisions/[slug]/page.tsx` (`generateStaticParams` for the 3 slugs, `dynamicParams = false` or `notFound()`, `generateMetadata`), `contact/page.tsx` (shop list + form).
  - `contact/inquiry-form.tsx` (client, `useActionState`), `contact/actions.ts` (server action: honeypot → Zod → `submit_inquiry` with the anonymous client, never cached; returns field errors or success).
- Admin:
  - `src/lib/auth/permissions.ts`: `inquiries` section, roles `["owner"]` (+ test).
  - `src/app/(admin)/admin/(app)/inquiries/page.tsx`: `requireSection("inquiries")`, list via the session Supabase client, newest first, `?show=new|handled|all` (default `new`), 50 per page.
  - `inquiries/actions.ts`: owner role check, then `set_inquiry_handled` RPC with the session client; revalidates the page.
- `src/app/sitemap.ts`: add `/`, `/about`, the 3 division pages and `/contact`.
- Before writing each part, read the Next.js 16 docs in `node_modules/next/dist/docs/` for server actions / forms, `useActionState`, `generateStaticParams`, metadata and `use cache`.

## RLS tests (`tests/rls/site_inquiries.rls.test.ts`, existing `helpers.ts`)
Actors: anonymous, owner, branch_manager, cashier, online_staff, inactive user.
- `submit_inquiry` works for every actor; empty name, a bad phone, a too-long message and a bad email are rejected; an empty email becomes null.
- Only the owner can select from `inquiries`; others get no rows; nobody can insert, update or delete directly.
- `set_inquiry_handled`: owner sets and clears it (sets `handled_by`); manager, cashier, online_staff, inactive and anon are refused; an unknown id raises.
- `site_branches`: returns active shops only (temp godown and inactive shop excluded); only `name`, `address`, `phone` columns.
- Anonymous still has no rows from `branches` and `inquiries`.
- Cleanup of `rls-tmp-` inquiries and branches in `afterAll`.

## Docs
`docs/domain.md` (access in 007, `inquiries` entity, the functions, D1-D4, Q24-Q25), `docs/roadmap.md` status.

## Files touched
`src/db/schema/{site,index}.ts`, `supabase/migrations/*` (generated + `site_inquiries_functions`), `src/content/site.ts`, `src/lib/site/*`, `src/app/(site)/**`, `src/app/(admin)/admin/(app)/inquiries/*`, `src/lib/auth/permissions{,.test}.ts`, `src/app/sitemap.ts`, `tests/rls/site_inquiries.rls.test.ts`, optionally `e2e/*` (task 7), `docs/*`.

## As built (differences from this plan)
- A third migration, `20261017145900_submit_inquiry_trim_whitespace.sql`, was needed: the RLS tests showed that `btrim` with no argument left a message of spaces and a line break non-empty. `submit_inquiry` now trims spaces, tabs and line breaks.
- `inquiries.handled_by` is a plain `uuid` (like `stock_movements.created_by`), not a foreign key to `auth.users`.
- Extra files: `src/lib/site/{pages,public,public-data,inquiries-admin}.ts` (+ tests) and `e2e/website-inquiry.spec.ts`. `telLink` was added to `links.ts` for phone links.
- The form reader turns the browser's CRLF line breaks into `
`, so the 2000-character limit matches what the visitor typed (found by the Playwright test).
- `/admin/inquiries` redirects to page 1 when the page is past the end (PostgREST answers `PGRST103`; found in a browser run).
- The contact page shows a message, not an error page, if the shop list cannot be read, so the form still works.
- Known, not fixed, outside 007: on a 390 px screen the existing staff shell nav (`src/app/(admin)/admin/(app)/layout.tsx`) overflows sideways on every admin page.

## Needs the owner
- Approval of this spec, plan and tasks, including P1-P6.
- An explicit "yes" this session before the `supabase db push` (task 1).
- The real website text and WhatsApp number (Q24), before the demo.
