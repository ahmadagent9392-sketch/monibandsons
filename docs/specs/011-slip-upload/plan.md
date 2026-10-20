# 011 plan: Bank-transfer slip upload and review

Status: **built, waiting for the owner's approval (see "As built" at the end).**

## Approach
Same split as 009/010. The database decides; the pages are a convenience.
- A new insert-only-by-function table `payment_proofs` holds every slip and its decision. `orders.payment_proof_status` (010) always mirrors the newest slip.
- Files go to a **private** bucket `payment-slips`. Staff read them through a short signed URL made with their own session client, so storage RLS decides who sees what.
- The customer has no login. One public server action (used by the confirmation screen and the `/payment-slip` page) checks the file, asks the database whether the order may take a slip, uploads the file with the server-only secret-key client, then records it through an anonymous-callable function that re-checks everything. See "Needs the owner" N1 about the secret-key client.
- Review is one `security definer` function, `review_payment_proof`, with the same role and branch checks as `change_order_status`.

## Schema (Drizzle: `src/db/schema/orders.ts` → `pnpm db:generate`)
- `payment_proofs`: `id` uuid pk, `order_id` → `orders` (not null, on delete restrict), `storage_path` text unique, `content_type` text (check: the 4 types), `size_bytes` integer (check 1 to 5 242 880), `status` `payment_proof_status` (reuses the 010 enum; default `submitted`), `review_reason` text (≤ 500), `reviewed_by` uuid → auth users (null until reviewed), `reviewed_at`, `created_at`. Index on `(order_id, created_at desc)`.
- No change to `orders`. Existing bank-transfer orders keep a null flag (= no slip yet).

## Hand-written migration (`payment_proofs`)
Read first: `20261019051625_order_functions.sql` (`private.can_read_order`, phone column), `20261019154400_order_transitions.sql` (role/branch checks, lock, refusal codes), `20261017164739_site_content.sql` (bucket + storage policies pattern).

- RLS on `payment_proofs`; select for authenticated where `private.can_read_order(order.branch_id)` (owner, online_staff, own-branch manager, any manager for a delivery order without a branch). No insert/update/delete grants for anon or authenticated.
- Bucket `payment-slips`: `public = false`, 5 MB, mime types `image/jpeg`, `image/png`, `image/webp`, `application/pdf`. One select policy on `storage.objects` for `bucket_id = 'payment-slips'` where the first folder is an order id and `private.can_read_order` allows it. No insert/update/delete policies (only the secret key writes).
- `private.normalise_phone(text)`: digits only.
- `public.payment_slip_target(p_number text, p_phone text) returns uuid` (security definer, anon + authenticated): the order id when the order is bank transfer, Pending, the phone digits match and the flag is null or `rejected`; otherwise raises `order:slip_not_accepted` (one code for every miss, P2).
- `public.submit_payment_proof(p_number text, p_phone text, p_path text, p_content_type text, p_size bigint)` (security definer, anon + authenticated): locks the order, repeats the target checks, checks that `p_path` starts with `<order id>/` and that the object exists in `storage.objects` with that bucket and size, inserts the proof (`submitted`), sets `orders.payment_proof_status = 'submitted'`, inserts `audit_log` (entity `orders`, action `payment_proof_submit`, number, path, proof id; actor null = customer). Refusals: `order:slip_not_accepted`, `order:bad_slip`.
- `public.review_payment_proof(p_order_id uuid, p_decision payment_proof_status, p_reason text default null)` (security definer, authenticated only): role owner or branch_manager else 42501 (`is distinct from`, the 004 trap); lock the order; `not_found` as in 010; manager branch rule as in 010; order must be Pending bank transfer and the newest proof `submitted`, else `order:bad_transition` (also the stale page); `p_decision` must be `approved` or `rejected`, else `order:bad_decision`; reason trimmed, blank = null, > 500 `order:bad_reason`; update the proof (status, reason, reviewer, time) and the flag; `audit_log` action `payment_proof_review` with decision, reason, proof id.
- `change_order_status` is unchanged.

## App code
- `src/lib/orders/slip.ts` (+ tests): file check (size, first-bytes sniff for JPEG/PNG/WebP/PDF, extension from the sniffed type), Zod schemas for the upload (number `WEB-YYYY-NNNNNN`, phone as in checkout) and the review, `slipRefusal` error map (plain text, never database text), mappers for the proof rows, `slipActions(order, role, branchIds)` for the buttons.
- `src/app/(site)/payment-slip/actions.ts`: `uploadPaymentSlip` public action: honeypot (`isHoneypotFilled`), Zod, file check, `payment_slip_target` with `createPublicClient`, upload with the secret-key client to `<orderId>/<uuid>.<ext>`, `submit_payment_proof` with the public client; on any refusal after the upload, remove the file. Never cached.
- `src/app/(site)/payment-slip/page.tsx` + form: number, phone, file; `noindex`, not in the sitemap. Linked from the confirmation screen text, and from the site footer if the owner agrees (N3).
- `src/app/(site)/checkout/checkout-form.tsx`: in the bank-transfer confirmation block, an upload box using the same action, with number and phone filled from the placed order.
- `src/app/(admin)/admin/(app)/orders/[id]/`: `page.tsx` loads the proofs (session client) and a signed URL (about 5 minutes) for the newest; new `slip-review.tsx` (Approve / Reject with an optional reason; picture or "Open PDF"); `actions.ts` gets `reviewPaymentSlip` (`requireRole` owner, branch_manager, then Zod, then `rpc("review_payment_proof")`, `revalidatePath`).
- `next.config` body size: server actions default to 1 MB; raise `serverActions.bodySizeLimit` to about 6 MB (check the Next.js 16 docs in `node_modules/next/dist/docs/` first).
- Before writing, read the Next.js 16 docs for server actions with files and `useActionState`.

## RLS tests (`tests/rls/payment-proofs.rls.test.ts`, existing `helpers.ts`)
Actors: anonymous, owner, branch_manager (own and other shop), online_staff, cashier, inactive. Orders made through `place_order`; files uploaded with the service role as the action would.
- `payment_slip_target` / `submit_payment_proof`: accepted for a Pending bank-transfer order with the right digits; one refusal code for wrong number, wrong phone, COD, each non-Pending status, `submitted`, `approved`; re-upload after `rejected`; a path in another order's folder, a missing object, a wrong size refused; flag and audit row written; no history row.
- `review_payment_proof`: allowed for owner and the right managers; refused for online_staff, cashier, inactive, anonymous, other-branch manager; only the newest `submitted` slip; bad decision and reason rules; a second review refused; Confirm works after approve and not after reject (010 function).
- Reads: proof rows and storage objects per role; anonymous and cashier read nothing; nobody inserts/updates proofs, the flag or storage objects directly.
- Cleanup: remove test proofs, files and audit rows (`helpers.ts`).

## Docs
`docs/domain.md` (011 implemented block, slip table, invariants), `docs/roadmap.md` status, `tasks.md` ticks.

## Files touched
`src/db/schema/orders.ts`, `supabase/migrations/*` (generated + `payment_proofs`), `src/lib/orders/slip.ts` (+ tests), `src/app/(site)/payment-slip/**`, `src/app/(site)/checkout/checkout-form.tsx`, `src/app/(admin)/admin/(app)/orders/[id]/**`, `next.config.*`, `tests/rls/payment-proofs.rls.test.ts`, `tests/rls/helpers.ts`, `e2e/*`, `docs/*`.

## Needs the owner
- N1 (approved): the upload uses the **secret-key client** (`src/lib/supabase/admin.ts`) from a public action, only to put the file into `payment-slips` after `payment_slip_target` said yes. Today that file's comment limits it to Auth admin work, so the comment would change. The alternative (an anonymous storage insert policy) would let anyone upload into the bucket, which is worse. OK?
- N2 (approved): raise the server-action body limit to about 6 MB for the 5 MB file (D4).
- N3 (approved): a "Upload payment slip" link in the site footer as well as on the confirmation screen? (Proposed: yes, footer link.)
- The push of task 1 needs the owner's yes, dry run first, `STAGING_PROJECT_REF` only.

## As built (differences from the plan above)
- The Drizzle migration is `20261020154928_romantic_donald_blake.sql` and the hand-written one `20261020155000_payment_proofs.sql`; both are on staging.
- `review_payment_proof` returns `(changed_order_id, new_proof_status)`, not `(order_id, ...)`: the same clash with table columns as in 009 and 010.
- `submit_payment_proof` returns the new proof id. It checks the stored file's size from `storage.objects.metadata`.
- `payment_slip_target` and `submit_payment_proof` are executable by anonymous and authenticated; `review_payment_proof` by authenticated only.
- `src/lib/orders/slip.ts` also holds `slipPermissions` (who sees the section and the buttons), `proofStatusLabel` and the file sniffing. `PHONE_PATTERN` in `order.ts` is now exported. The checkout result carries the typed phone so the confirmation box can be filled in.
- The upload form is one shared client component, `src/components/site/slip-upload-form.tsx`; the checkout page passes the server action in as a prop. The body limit is set in `next.config.ts` as `experimental.serverActions.bodySizeLimit: "6mb"`.
- Staff: `orders/[id]/slip-review.tsx` plus the proofs read and signed links in `page.tsx`; `reviewPaymentSlip` is in the existing `actions.ts`.
- Tests: 49 RLS tests (`tests/rls/payment-proofs.rls.test.ts`), unit tests for the library and both actions, `e2e/payment-slip.spec.ts`.

## Not verified
- A real phone photo or bank-app PDF; a ~5 MB upload through the server action on staging or Vercel (Vercel's own request-size limit is not checked); a PDF slip in the staff view; a manager linked to several shops; narrow-screen layout of the new screens; the Supabase advisors (no permission on staging); the owner's hand check. The `Date.now()` admin dev warning is still there.
