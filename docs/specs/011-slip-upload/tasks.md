# 011 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes.

- [x] **1. Schema and migration.** (Migrations `20261020154928_romantic_donald_blake.sql` (Drizzle: `payment_proofs`) and `20261020155000_payment_proofs.sql` (hand-written: grants, RLS, private bucket `payment-slips` + staff select policy, `private.normalise_phone`, `payment_slip_target`, `submit_payment_proof`, `review_payment_proof`) pushed to staging after the owner's yes. Linked ref matched `STAGING_PROJECT_REF`; the dry run listed only these two; a second dry run says "Remote database is up to date". `pnpm check` passes (939 tests, none new). Throwaway anonymous smoke script (not committed, writes nothing): select on `payment_proofs` and `review_payment_proof` refused (42501); `payment_slip_target` and `submit_payment_proof` with an unknown order give `order:slip_not_accepted`; bucket list as anonymous returns 0 rows. **Not verified: any successful upload, review, role/branch rule or storage read as staff (task 2); the Supabase advisors (no permission on staging).**) Drizzle table `payment_proofs` (`pnpm db:generate`); hand-written `payment_proofs` SQL (RLS, bucket `payment-slips` and its select policy, `private.normalise_phone`, `payment_slip_target`, `submit_payment_proof`, `review_payment_proof`, grants); push to staging (**owner says yes first**, dry run first).
  Done when: `supabase db push` succeeded against `STAGING_PROJECT_REF` only with only the new migrations; a throwaway smoke script as anonymous cannot read `payment_proofs` or the bucket and is refused by `review_payment_proof`; `pnpm check` passes.
- [ ] **2. RLS tests.** `tests/rls/payment-proofs.rls.test.ts` as in plan.md; cleanup of proofs, files and audit rows in `helpers.ts`.
  Done when: `pnpm test:rls` passes against staging; every refusal leaves proofs, flag, files and audit unchanged; no `rls-tmp-` rows or test files left.
- [ ] **3. Slip library.** `src/lib/orders/slip.ts`: file check (size, first bytes), upload and review schemas, `slipRefusal`, row mappers, `slipActions` (+ unit tests).
  Done when: unit tests cover every file type, the size limit, a renamed file, every refusal code and the buttons per role and flag; `pnpm check` passes.
- [ ] **4. Customer upload.** `uploadPaymentSlip` action (+ action tests), `/payment-slip` page, upload box on the checkout confirmation screen, server-action body limit, footer link if N3 is yes.
  Done when: in a browser on staging a slip is uploaded from both places and the flag is `submitted`; a wrong phone, a second upload and a renamed file are refused and leave no file in the bucket.
- [ ] **5. Staff review.** "Payment slip" section and Approve / Reject on `/admin/orders/<id>` (`reviewPaymentSlip` action + tests).
  Done when: in a browser on staging owner and manager approve and reject, online_staff sees the slip without buttons, cashier is sent away; after Approve the Confirm button works; after Reject the customer can upload again.
- [ ] **6. Playwright check (optional, owner may drop).** Place a bank-transfer order, upload a slip on the confirmation screen, approve it as the owner, confirm the order; the test cleans up.
  Done when: `pnpm test:e2e` passes against staging.
- [ ] **7. Docs and close-out.** `docs/domain.md`, roadmap status `review`, spec ticks, handoff report.
  Done when: `pnpm check` and `pnpm test:rls` pass; the report lists what was run and what was not verified.
