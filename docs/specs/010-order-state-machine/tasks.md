# 010 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes.

- [ ] **1. Schema column and transitions migration.** Drizzle enum `payment_proof_status` and `orders.payment_proof_status` with the COD check (`pnpm db:generate`); hand-written `order_transitions` SQL with `change_order_status` and its grants; push to staging (**owner says yes first**, dry run first).
  Done when: `supabase db push` succeeded against `STAGING_PROJECT_REF` only with only the new migrations; a throwaway smoke script as anonymous is refused and writes nothing; `pnpm check` passes.
- [ ] **2. RLS tests.** `tests/rls/order-transitions.rls.test.ts` as in plan.md; cleanup of order movements and audit rows in `helpers.ts`.
  Done when: `pnpm test:rls` passes against staging; every refusal leaves status, history, audit and stock unchanged; no `rls-tmp-` rows left.
- [ ] **3. Order library.** `nextActions`, action schema, new refusal messages, branch-choice mapper (+ unit tests).
  Done when: unit tests cover every move and role in P1 and P2 and the error map; `pnpm check` passes.
- [ ] **4. Detail page actions.** Server action `changeOrderStatus` (+ action tests), `order-actions.tsx` on `/admin/orders/<id>`, list page note removed.
  Done when: in a browser on staging each role sees only its allowed buttons; a COD delivery order is confirmed with a branch and stock drops; a cancel returns it; a Dispatched cancel needs a reason; a bank-transfer order shows "slip not approved yet".
- [ ] **5. Playwright check (optional, owner may drop).** Confirm a delivery order with a branch, take it to Completed; a pickup order Ready → Completed; a Dispatched cancel with a reason; stock checked before and after; the test cleans up.
  Done when: `pnpm test:e2e` passes against staging.
- [ ] **6. Docs and close-out.** `docs/domain.md`, roadmap status `review`, spec ticks, handoff report.
  Done when: `pnpm check` and `pnpm test:rls` pass; the report lists what was run and what was not verified.
