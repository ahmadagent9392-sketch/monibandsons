# 013 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes. Task 1 needs the owner's yes before `supabase db push` (dry run first, `STAGING_PROJECT_REF` only).

- [ ] **1. Migration `track_order`.** Hand-written `supabase/migrations/<timestamp>_track_order.sql` as in plan.md; dry run, then push to staging after the owner's yes.
  Done when: the migration is on staging (`migration list` shows it) and a manual call as anonymous returns an order for the right pair and `order:track_not_found` for a wrong phone.
- [ ] **2. RLS tests.** `tests/rls/track-order.rls.test.ts` as in plan.md.
  Done when: the new file passes against staging and the full `pnpm test:rls` passes (or failures are shown to be staging time-outs and pass on rerun); test data removed.
- [ ] **3. Library and action.** `src/lib/orders/track.ts` (input and result schemas, refusal map, status sentences, slip hint) and `src/app/(track)/track/actions.ts` (`trackOrder`) + unit tests.
  Done when: unit tests cover every status x pickup/delivery sentence, the slip hint cases, every refusal path (trap field, bad input, not found, odd result) giving the same "not found" text, and that the phone is never logged; `pnpm check` passes.
- [ ] **4. Page, shared site shell and links.** `/track` page, form and result view; `site-shell.tsx` used by `(site)` and `(track)` layouts; footer and confirmation links (P5); P6 if approved.
  Done when: in a browser on staging (production build, port 3100) a placed order is found by number + phone, its timeline grows after staff move it, a wrong phone shows "not found", the confirmation link fills the number, the footer link works, `/track` has the site header and footer and is `noindex`; test data removed.
- [ ] **5. Playwright check (optional, owner may drop).** `e2e/order-tracking.spec.ts`: place an order through `place_order`, track it, confirm and move it as the owner, see the new timeline, check a wrong phone; the test cleans up.
  Done when: the spec passes against staging.
- [ ] **6. Docs and close-out.** `docs/domain.md` (013 block, decisions), roadmap 013 = `review`, spec ticks, plan "As built" and "Not verified", handoff report.
  Done when: `pnpm check` passes; the report lists what was run and what was not verified.
