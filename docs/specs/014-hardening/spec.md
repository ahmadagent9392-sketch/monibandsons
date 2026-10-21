# 014 spec: Hardening (rate limits, monitoring, backups, performance)

Status: **done (approved by the owner 2026-10-21; no hand check was recorded with the approval)**. Spec approved 2026-10-21 with the limit numbers in P2. Covers Plan 3 coverage item 15 in part (setup, backup; `docs/roadmap.md`) and closes the "rate limits come with 014" gaps left by 007, 009, 011 and 013. Handover (accounts, training) is 015.

## Why
- The public forms (checkout, contact, slip upload, tracking) have only a hidden trap field. Someone who knows an order number can try many phone numbers (013 P7).
- The five public database functions are callable by `anon`, and the publishable key is public, so anyone can call `/rest/v1/rpc/...` directly. A limit inside Next.js alone would be skipped.
- Nobody is told when the site throws an error.
- There is no backup plan, and Milestone 3 needs "Backup in place".
- Known leftovers: the dev warning "Date.now() while prerendering /admin/orders", and no error page outside the public site.

## Decisions (owner, 2026-10-21)
- D1: rate limits are enforced **in the database**. `place_order`, `submit_inquiry`, `track_order`, `payment_slip_target` and `submit_payment_proof` become **server-only** (no longer callable by `anon` or `authenticated`). The server actions call them with the secret key after a rate-limit check.
- D2: backups: **recommend Supabase Pro** for the client's production project (their cost, settled in 015) and write a backup and restore runbook with a manual off-site dump. No scheduled job.
- D3: error monitoring: **Sentry, free plan**; the account moves to the client in 015.
- D4: performance pass = Supabase advisors on staging, Lighthouse on a production build, the known `Date.now()` warning, and the missing error pages.

## Proposed (owner to approve)
- P1: one new table `rate_limit_hits` (bucket, hashed key, time) and one function `check_rate_limit(bucket, key_hash, limit, window_seconds)` callable by the service role only. RLS on, no policies. Rows older than a day are deleted by the function itself. The key is an HMAC of the visitor's IP (new secret `RATE_LIMIT_SECRET`), so no raw IP is stored. For tracking and slip upload there is a second key: the order number as typed, counted whether or not it exists, so the limit never reveals an order.
- P2: limits (a visitor over the limit sees "Too many tries. Please wait a few minutes and try again."):
  - place order: 5 per 10 minutes per IP
  - inquiry: 3 per 10 minutes per IP
  - track: 10 per 10 minutes per IP and 20 per hour per order number
  - slip upload: 5 per hour per IP and 10 per hour per order number
- P3: **fail open**. If the limiter itself errors, the request goes through (a broken limiter must not block real orders) and the error goes to monitoring. A filled trap field still answers first and counts nothing.
- P4: Sentry through `@sentry/nextjs`, off when `NEXT_PUBLIC_SENTRY_DSN` is empty. Before sending, a scrubber drops request bodies, cookies and form data and masks phone-like digit runs, so no customer phone, name or address leaves the site. No source-map upload. If the package does not support this Next.js version, stop and propose a fallback instead.
- P5: new error pages for the admin area, the tracking page and a global one, in the style of `src/app/(site)/error.tsx`.
- P6: performance: security and performance advisors on staging (every ERROR fixed; every WARN fixed or explained), Lighthouse mobile on `/`, the catalogue, a product page and `/track` (scores recorded, easy fixes only), and the `Date.now()` warning fixed.
- P7: `docs/operations.md`: Supabase Free versus Pro backups, how to restore, a manual `pg_dump` for an off-site copy, how to copy the storage buckets (`payment-slips`, `product-images`, `site-images`, which database backups do not include), and who does what at handover. Claude never runs anything against production.

## User stories
- As the owner I am emailed by Sentry when a page throws, without customer details in the report.
- As the owner, if someone floods the order form or guesses phone numbers on `/track`, they are stopped and real customers still get through.
- As the client I have a written way to restore the database and keep a copy outside Supabase.

## Acceptance criteria
- [x] The five functions refuse `anon`, `authenticated` and every staff role when called directly with the publishable key. (RLS tests for all five, 843/843 in the full run; a direct `curl` with the publishable key was refused with `42501` for `track_order` and `payment_slip_target`; `place_order`, `submit_inquiry` and `submit_payment_proof` are covered by the RLS tests only.)
- [x] `check_rate_limit` counts per bucket and key, resets after the window, only the service role can call it, and old rows are cleaned. (RLS tests, including 8 parallel calls against a limit of 5 letting exactly 5 through.)
- [ ] Checkout, contact, slip upload and tracking each stop at the P2 limit with the limit message, and work normally below it. (Unit tests for all four. Browser on a production build: `/track` allowed 10 tries and refused the 11th; the contact form sent 3 and refused the 4th. **Checkout and slip upload were not tried past their limit in a browser**, so this stays open.)
- [x] Tracking: the order-number limit applies to a number that does not exist exactly as to one that does. (Unit tests: the key is the typed number, taken before any lookup.)
- [x] A limiter database error lets the request through. (Unit tests: database error, odd answer, exception and missing secret all let it through.)
- [x] No raw IP, phone or name is stored by the limiter or sent to Sentry. (Unit tests of the hashing and the scrubber. Events captured by a fake local Sentry receiver, from the server and from the browser, held no phone, query string, cookie, header or login email. **Not sent to a real Sentry project (no DSN yet), and a name written inside an error message is not recognised.**)
- [ ] Error pages exist for admin, track and global. (Browser: the tracking and staff error pages rendered with a working "Try again"; the staff menu stayed. **The global error page was not shown in a browser**, so this stays open.)
- [ ] Advisors: no ERROR finding left on staging; WARNs listed in plan.md. Lighthouse scores recorded. The `Date.now()` warning is gone. (Lighthouse recorded and the warning gone: 33 to 0 in the full e2e run. **The official Supabase advisors could not be run** (the connector had no access to staging); read-only catalog queries found no ERROR-class item, see plan.md. The owner should check the dashboard Advisors page, so this stays open.)
- [x] `docs/operations.md` exists and the open questions are in `docs/domain.md`. (Questions 28 to 30.)
- [ ] Hand check by the owner on staging.

## Out of scope
- Scheduled backups or a GitHub Action, point-in-time recovery, a restore drill on production.
- Source-map upload, uptime monitoring, Vercel WAF rules, CAPTCHA.
- Limits on logged-in staff actions and on the login page (Supabase Auth has its own).
- Anything in the roadmap's out-of-scope list.
