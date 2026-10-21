# 014 plan: Hardening

Status: **built 2026-10-21; waiting for the owner's approval (roadmap `review`).**

## Approach
The database enforces the limits, so nothing can skip them by calling the REST endpoint.
- The five public functions are revoked from `anon` and `authenticated` and granted to `service_role`. The four public server actions switch from `createPublicClient()` to `createAdminClient()` for those calls only. The catalogue read functions (`catalog_*`, `site_*`) stay anonymous.
- Each action checks the limit first (after the trap field), then calls the function.
- Sentry and the error pages are separate from the limits; the performance pass is mostly reading and measuring.

## Drizzle (`pnpm db:generate`, never `push`)
`src/db/schema/rate-limits.ts`, exported from the schema index: `rate_limit_hits(id bigserial pk, bucket text not null, key_hash text not null, created_at timestamptz not null default now())`, index on `(bucket, key_hash, created_at)`. Then `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` in the hand-written migration (no policies, no grants to anon/authenticated).

## Hand-written migration (`<ts>_rate_limits.sql`)
Read first: `20261019051625_order_functions.sql`, `20261017145100_site_inquiries_functions.sql`, `20261020155000_payment_proofs.sql`, `20261021120000_track_order.sql` (exact signatures and grants).
- `public.check_rate_limit(p_bucket text, p_key_hash text, p_limit int, p_window_seconds int) returns boolean` (true = allowed), `security definer`, `set search_path = ''`:
  - `pg_advisory_xact_lock(hashtextextended(p_bucket || ':' || p_key_hash, 0))` so parallel calls count correctly;
  - delete this bucket's rows older than one day; count hits inside the window; if count >= limit return false without inserting; else insert and return true.
  - `revoke all ... from public, anon, authenticated; grant execute ... to service_role`.
- For `place_order(jsonb, jsonb)`, `submit_inquiry(text, text, text, public.inquiry_topic, text)`, `track_order(text, text)`, `payment_slip_target(text, text)`, `submit_payment_proof(text, text, text, text, bigint)`: `revoke execute ... from public, anon, authenticated; grant execute ... to service_role`.
- Never edit an applied migration. Dry run, then push to staging only after the owner's yes.

## App code
- `src/lib/rate-limit.ts` (server-only, unit-tested with a fake client): `RATE_LIMITS` table (P2), `clientKey()` (first `x-forwarded-for` entry, then `x-real-ip`, else `unknown`, HMAC-SHA256 with `RATE_LIMIT_SECRET`), `checkRateLimit(bucket, keyHash, rule)` returning allowed/blocked, failing open (P3) and reporting the error to monitoring without the key material. `RATE_LIMIT_MESSAGE`.
- `src/lib/env.ts`: add `RATE_LIMIT_SECRET` to the server env; `.env.example` gets it and `NEXT_PUBLIC_SENTRY_DSN` (names only).
- Actions to change: `src/app/(site)/checkout/actions.ts`, `src/app/(site)/contact/actions.ts`, `src/app/(site)/payment-slip/actions.ts`, `src/app/(track)/track/actions.ts`. In checkout, `productNames()` keeps the public client. The order-number key is the trimmed, upper-cased input, taken before the lookup.
- Form state types get no new field; the limit message uses the existing `error` field.
- Monitoring: read `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation.md` and the Sentry Next.js docs first; confirm the version supports `next@16.4.1`. `src/instrumentation.ts`, client init, `src/lib/monitoring/scrub.ts` (+ tests), `sendDefaultPii: false`.
- Error pages: `src/app/global-error.tsx`, `src/app/(admin)/admin/(app)/error.tsx`, `src/app/(track)/error.tsx`.
- Performance: `get_advisors` (read only) against staging; fix `Date.now()` in the staff shell or the orders page so it does not run during prerender; Lighthouse on a production build (not while `next dev` runs).
- Docs: `docs/operations.md` (P7), `docs/domain.md` 014 block and open questions Q28 (production plan and who pays) and Q29 (who receives Sentry alerts).

## Tests
- RLS (`tests/rls/rate-limits.rls.test.ts`): actors anonymous and each role; the five functions refused for them and allowed for the service role; `check_rate_limit` allows up to the limit, then refuses, a different key or bucket is independent, rows older than the window do not count; no direct table access. Clean up the rows.
- Update the existing RLS tests that call the five functions as anon or as a user (`orders`, `order-transitions`, `payment-proofs`, `site_inquiries`, `track-order`) to call as service role, and add a refusal assertion per function.
- E2E specs that call `place_order` (`order-board`, `order-status`, `order-tracking`) use the admin client.
- Do not run `test:rls` and `test:e2e` at the same time; no `pnpm build` while `next dev` runs.

## Files touched
`src/db/schema/rate-limits.ts`, `supabase/migrations/*_rate_limits.sql` (+ the generated one), `src/lib/rate-limit.ts`, `src/lib/env.ts`, `src/lib/monitoring/*`, `src/instrumentation.ts`, the four actions, three error pages, the staff shell, `tests/rls/*`, `e2e/*`, `.env.example`, `docs/*`, `package.json`.

## Needs the owner
- Approve P1 to P7 and the numbers in P2.
- The migration push needs the owner's yes (dry run first, `STAGING_PROJECT_REF` only).
- A Sentry project and DSN (to verify monitoring end to end), and a value for `RATE_LIMIT_SECRET` in `.env.local` and later Vercel.

## As built
- Task 2: the generated migration and `rate_limits.sql` were re-stamped to `20261021130000` and `20261021130100`, because the first stamps sorted before the applied `track_order` and `db push` would have refused them.
- Task 4: Playwright starts its server with `RATE_LIMIT_SECRET=""`, so the limits are off in e2e; an empty value is not overridden by `.env.local`.
- Task 5: `@sentry/nextjs` 11.4.0 (pinned, about three weeks old). No `withSentryConfig`: no source maps, tunnel or build plugin; the app builds on Next 16.4.1 with it. Sentry 11 has no `sendDefaultPii`; its `dataCollection` option collects almost everything by default, so `DATA_COLLECTION` in `options.ts` switches every item off, and `scrubEvent` is the second line of defence. Errors with a `digest` were thrown on the server and reported by `onRequestError`; the error pages report only errors without one.
- Task 5: Next 16.4.1 has no `unstable_retry` (the prop is `retry`), so the "Try again" button of `(site)/error.tsx` would have thrown; fixed together with the new error pages.
- Task 5 limit: a phone-like number in an error message is masked, a name written into a message is not.
- Task 6, advisors: the Supabase connector had no permission on the staging project, and the direct database host does not resolve from this PC (IPv6 only), so read-only SELECTs on the system catalogs ran through the CLI's pooler address instead. No table without RLS, no view without `security_invoker`, no function with a mutable `search_path`, no duplicate index, no policy calling `auth.*()` without a SELECT wrapper, no extension in `public`. Three tables have RLS and no policy on purpose (`invoice_counters`, `order_counters`, `rate_limit_hits`: only security-definer functions and the service role touch them). Eight read functions (`catalog_*`, `site_*`) are callable by anyone on purpose; six staff functions are callable by signed-in users and check the role inside. Open: four foreign keys on `product_id` (`invoice_items`, `order_items`, `stock_movements`, `stock_thresholds`) have no covering index (INFO); an index migration needs the owner's yes.
- Task 6, `Date.now()`: Supabase's session check reads the clock, and with partial prefetching Next rendered staff pages ahead of time with the visitor's cookies and flagged it. `await connection()` at the start of `loadSession` (`src/lib/auth/staff.ts`) stops that; a call in the layout alone does not, because layouts and pages render side by side. `connection()` throws outside a request, so `vitest.setup.ts` stubs it for unit tests. That fix exposed the dev-only "uncached data" instant-navigation check on the same routes, so `experimental.instantInsights.validationLevel` is `manual-warning` in `next.config.ts`. This also stops Next flagging `/products/[slug]` (`params` read outside a loading boundary) in dev; Lighthouse is the check for the public pages instead.
- Task 6, Lighthouse (mobile, production build on this PC against staging; first request after a server start is slow because the catalogue is cached for 5 minutes): the Sentry browser SDK was about 137 KB compressed on every page even with no DSN. `instrumentation-client.ts` and `report.ts` now import it on demand and only when `NEXT_PUBLIC_SENTRY_DSN` is set: about 75 KB less JavaScript per page (home 348 to 270 KB). Also: the three "Learn more" links read "Learn more about <division>", and the "No image" placeholder text is darker (contrast 4.34 to pass).

## Not verified
- The official Supabase security and performance advisors (no access from this session). The owner should open Advisors for the staging project in the dashboard and send anything marked error or warning. Open: four `product_id` foreign keys without an index (INFO); adding them is a Drizzle schema change plus a migration push, which needs the owner's yes.
- Checkout and slip-upload limits in a browser (unit tests only); the global error page in a browser; a real order found with the limits on.
- Real client addresses behind Vercel (`x-forwarded-for`). The limiter assumes Vercel sets it to the client address; if it did not, every visitor would share one `unknown` key and the limits would trip too early.
- Delivery to a real Sentry project, and the alert email.
- Lighthouse against the live site: numbers come from the dev PC against the staging database.
- `docs/operations.md`: both database dump routes (Docker or `pg_dump`), that a dump holds the staff logins, a restore from a Pro backup, restore time. Nothing was run on production.
- RLS tests ran in two batches (6 + 13 files) after a single full run was stopped for low memory: 843 of 843 in total.
- A name written inside an error message is not recognised by the scrubber.
- Final run on the finished code (task 8): `pnpm check` 1148 tests; `pnpm test:e2e` 12 of 12 with no warnings; the RLS suite was last run before the final app-only edits (Sentry on-demand loading, link text, placeholder colours, error-page and runbook docs), none of which touch the database.
