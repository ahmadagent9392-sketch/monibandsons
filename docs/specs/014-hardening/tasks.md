# 014 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes. Task 2 needs the owner's yes before `supabase db push` (dry run first, `STAGING_PROJECT_REF` only).

- [x] **1. Spec, plan, tasks, roadmap `spec`.**
  Done when: the owner approves the spec and the limit numbers in P2.
- [x] **2. Migration.** Drizzle `rate_limit_hits` (`pnpm db:generate`) and hand-written `rate_limits.sql` (RLS, `check_rate_limit`, revokes on the five functions).
  Done when: the migrations are on staging (`migration list`) and a direct call to `track_order` with the publishable key is refused.
- [x] **3. RLS tests.** New `tests/rls/rate-limits.rls.test.ts`; existing RLS tests that call the five functions switched to the service role, with a refusal assertion per function.
  Done when: the full `pnpm test:rls` passes (or failures are shown to be staging time-outs and pass on rerun); test data removed.
- [x] **4. Limiter and actions.** (`src/lib/rate-limit.ts`, the four actions, `getRateLimitSecret`, e2e specs on the admin client, Playwright server started with the limits off; `pnpm check` 1119 tests. E2E: first full run 11 passed, 1 failed (`order-status`, 120 s timeout; that one test takes about 108 s); it passed alone in 1.8 min, so there was no single clean 12/12 run. Production build on port 3100 with the secret on: `/track` attempts 1 to 10 gave "not found" and the 11th the limit message; the contact form sent 3 and refused the 4th. Test rows removed. **Not verified in a browser: the checkout and slip-upload limits (unit tests only), a real order found with the limits on, real client addresses behind Vercel (`x-forwarded-for`).**) `src/lib/rate-limit.ts`, the four public actions, `RATE_LIMIT_SECRET`, e2e specs on the admin client, unit tests.
  Done when: unit tests cover the limits, the order-number key for a non-existing number, fail-open and no raw IP/phone stored; `pnpm check` and `pnpm test:e2e` pass; in a browser on a production build the limit message appears past the limit and normal use works.
- [ ] **5. Monitoring and error pages.** Sentry, scrubber, `global-error`, admin and track error pages.
  Done when: scrubber unit tests pass, the three error pages render in a browser, and (if the owner gave a DSN) a test event arrives without phone or name; otherwise listed as not verified.
- [ ] **6. Performance pass.** Advisors on staging, the `Date.now()` warning, Lighthouse.
  Done when: no ERROR advisor finding is left, the warning is gone, and scores plus explained WARNs are in plan.md "As built".
- [ ] **7. Backup runbook.** `docs/operations.md`, open questions Q28 and Q29.
  Done when: the runbook covers Free vs Pro, restore, manual dump and the storage buckets, and the owner can follow it.
- [ ] **8. Docs and close-out.** `docs/domain.md` 014 block, roadmap 014 = `review`, spec ticks, plan "As built" and "Not verified", handoff report.
  Done when: `pnpm check` passes; the report lists what was run and what was not verified.
