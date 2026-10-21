# 014 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes. Task 2 needs the owner's yes before `supabase db push` (dry run first, `STAGING_PROJECT_REF` only).

- [ ] **1. Spec, plan, tasks, roadmap `spec`.**
  Done when: the owner approves the spec and the limit numbers in P2.
- [ ] **2. Migration.** Drizzle `rate_limit_hits` (`pnpm db:generate`) and hand-written `rate_limits.sql` (RLS, `check_rate_limit`, revokes on the five functions).
  Done when: the migrations are on staging (`migration list`) and a direct call to `track_order` with the publishable key is refused.
- [ ] **3. RLS tests.** New `tests/rls/rate-limits.rls.test.ts`; existing RLS tests that call the five functions switched to the service role, with a refusal assertion per function.
  Done when: the full `pnpm test:rls` passes (or failures are shown to be staging time-outs and pass on rerun); test data removed.
- [ ] **4. Limiter and actions.** `src/lib/rate-limit.ts`, the four public actions, `RATE_LIMIT_SECRET`, e2e specs on the admin client, unit tests.
  Done when: unit tests cover the limits, the order-number key for a non-existing number, fail-open and no raw IP/phone stored; `pnpm check` and `pnpm test:e2e` pass; in a browser on a production build the limit message appears past the limit and normal use works.
- [ ] **5. Monitoring and error pages.** Sentry, scrubber, `global-error`, admin and track error pages.
  Done when: scrubber unit tests pass, the three error pages render in a browser, and (if the owner gave a DSN) a test event arrives without phone or name; otherwise listed as not verified.
- [ ] **6. Performance pass.** Advisors on staging, the `Date.now()` warning, Lighthouse.
  Done when: no ERROR advisor finding is left, the warning is gone, and scores plus explained WARNs are in plan.md "As built".
- [ ] **7. Backup runbook.** `docs/operations.md`, open questions Q28 and Q29.
  Done when: the runbook covers Free vs Pro, restore, manual dump and the storage buckets, and the owner can follow it.
- [ ] **8. Docs and close-out.** `docs/domain.md` 014 block, roadmap 014 = `review`, spec ticks, plan "As built" and "Not verified", handoff report.
  Done when: `pnpm check` passes; the report lists what was run and what was not verified.
