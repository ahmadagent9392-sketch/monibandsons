# 013 plan: Customer order tracking page

Status: **approved and built; feature done (owner approved 2026-10-21).**

## Approach
Same split as 009 to 012. The database decides; the page is a convenience.
- One anonymous-callable `security definer` function, `track_order`, finds the order by number + phone and returns only the public fields (spec P2) as one JSON object. Every miss is the same refusal (P1).
- One public server action calls it with the public client (`createPublicClient`), checks the result with Zod and hands it to the page. No login, so there is no role to check. Never cached.
- No table, column, policy or Drizzle change.

## Hand-written migration (`track_order`)
Read first: `20261019051625_order_functions.sql` (orders, lines, history columns), `20261019154400_order_transitions.sql` (history rows written by status changes), `20261020155000_payment_proofs.sql` (`private.normalise_phone`, `payment_slip_target` refusal pattern).

- `public.track_order(p_number text, p_phone text) returns jsonb`, `language plpgsql`, `stable`, `security definer`, `set search_path = ''`.
  - Trim the number; a phone with no digits is a miss. Find the order where `number = p_number` and `private.normalise_phone(customer_phone) = private.normalise_phone(p_phone)`.
  - No row: `raise exception 'order:track_not_found' using errcode = '23514'` (one code for every miss).
  - Returns `{ number, status, fulfilment, payment_method, payment_proof_status, created_at, total_paisa, pickup_shop, lines: [{ name, unit, unit_price_paisa, quantity, line_total_paisa }], history: [{ status, at }] }`.
    - `pickup_shop`: the branch name when `fulfilment = 'pickup'`, else null.
    - `lines` from `order_items` snapshots, in insert order (by name if there is no order column).
    - `history` from `order_status_history`: `to_status` and `created_at` only, oldest first.
  - `revoke all … from public`; `grant execute … to anon, authenticated`.
- `private.normalise_phone` is reused, not changed.

## App code
- `src/lib/orders/track.ts` (+ tests):
  - `trackInputSchema` (number upper-cased then `WEB-YYYY-NNNNNN`, phone as `PHONE_PATTERN` in `order.ts`); `readTrackValues(formData)`.
  - `trackResultSchema` (Zod for the JSON; money as integer paisa).
  - `trackRefusal(error)`: `order:track_not_found` and any other error → plain text; never database text.
  - `customerStatusText(status, fulfilment, pickupShop)` (P3) and `slipHint(result)` (link to `/payment-slip` for a Pending bank transfer with no slip or `rejected`).
  - Reuse `statusLabel`, `formatPaisa` and the label helpers from `order.ts`; move the order-number pattern from `slip.ts` to `order.ts` and export it if both need it.
- `src/app/(track)/track/actions.ts`: `trackOrder(prev, formData)` public action: honeypot (`isHoneypotFilled`) → the same "not found" state; Zod (a badly typed number also gives the same "not found", P1; an empty field gets a field error); `rpc("track_order")` with `createPublicClient`; Zod-parse the result; never logs the phone.
- `src/app/(track)/track/page.tsx` (reads `searchParams.number` for P5; `metadata` with `robots: noindex`), `track-form.tsx` (client, `useActionState`, trap field as on the other forms), `track-result.tsx` (status, sentence, timeline, lines, total, shop or "Delivery", payment method, slip state and hint).
- `src/components/site/site-shell.tsx`: header and footer moved out of `src/app/(site)/layout.tsx` unchanged; `(site)/layout.tsx` keeps its `metadata` and uses the shell; new `src/app/(track)/layout.tsx` uses the shell with the same `metadataBase` and title template.
- Links: footer "Track your order" (in the shell, next to "Upload payment slip"); on the checkout confirmation (`src/app/(site)/checkout/checkout-form.tsx`) a "Track your order" link to `/track?number=<number>`.
- P6 if approved: one line in the message built by `whatsappLink` in `src/lib/orders/board.ts` (`getSiteUrl()` + `/track`), with its tests updated.
- Before writing: read the Next.js 16 docs in `node_modules/next/dist/docs/` for `searchParams` in pages, layouts in route groups and `useActionState`.

## RLS tests (`tests/rls/track-order.rls.test.ts`, existing `helpers.ts`)
Actors: anonymous, owner, branch_manager, online_staff, cashier, inactive (the function is open to all). Orders made through `place_order`, moved with `change_order_status` as the owner.
- A right number + phone returns the order, for anonymous and for a logged-in user; phone forms `0300-1234567`, `0300 1234567` match `03001234567`; `+92…` does not match `03…`.
- One refusal (`23514`, `order:track_not_found`) for an unknown number, a wrong phone, an empty phone, a badly typed number.
- The result has exactly the keys of P2; no name, phone, email, address, note, reason or actor anywhere in it; the history is to-status + time, oldest first, and grows after Confirm and Processing; a cancel with a reason does not show the reason.
- Pickup returns the shop name; delivery returns null for the shop even after Confirm with a branch.
- Bank transfer: `payment_proof_status` follows the slip (null, then `submitted`, set with the service role).
- Anonymous still reads no row of `orders`, `order_items`, `order_status_history` directly.
- Cleanup: remove test orders and their rows (`helpers.ts`).

## Docs
`docs/domain.md` (013 implemented block, decisions D1 to D4), `docs/roadmap.md` status, `tasks.md` ticks, "As built" and "Not verified" here.

## Files touched
`supabase/migrations/*_track_order.sql`, `src/lib/orders/track.ts` (+ tests), `src/lib/orders/order.ts` / `slip.ts` (shared number pattern, if moved), `src/app/(track)/**`, `src/components/site/site-shell.tsx`, `src/app/(site)/layout.tsx`, `src/app/(site)/checkout/checkout-form.tsx`, `src/lib/orders/board.ts` (P6 only), `tests/rls/track-order.rls.test.ts`, `e2e/order-tracking.spec.ts`, `docs/*`.

## Needs the owner
- Approve P1 to P7 in the spec (P6 may be dropped).
- The push of task 1 needs the owner's yes, dry run first, `STAGING_PROJECT_REF` only.

## As built (differences from the plan above)
- Migration `20261021120000_track_order.sql` only (no Drizzle migration); on staging.
- `track_order` orders the lines by product name then id, and the history by time then id. It returns `pickup_shop` only for a pickup order that has a branch.
- `src/lib/orders/track.ts` also holds `initialTrackNumber` (P5: only a well-formed `WEB-YYYY-NNNNNN` from the link is used), `trackHref`, `formatTrackTime` (Pakistan time, same format as the inquiries list), `slipText` and `summarise`. The input schema only checks "not empty, at most 40 characters"; a badly typed number is simply "not found" because the database says so.
- The order-number pattern was **not** moved out of `slip.ts`; `track.ts` has its own copy for the link prefill.
- `searchParams` is read inside a `Suspense` child of the page, because `cacheComponents` is on.
- `site-shell.tsx` exports `SiteShell` and `siteMetadata`; both layouts use them. The footer link "Track your order" sits above "Upload payment slip".
- The action returns the same "not found" text for a filled trap field and for a miss; an unexpected error or an odd answer gives a different "please try again" text.
- Tests: 8 RLS tests (`tests/rls/track-order.rls.test.ts`), 29 new unit tests, `e2e/order-tracking.spec.ts`.
- P6 built (owner OK 2026-10-21: only text in the wa.me link, no API, no cost): `whatsappLink` in `src/lib/orders/board.ts` takes an optional `trackUrl`; the board and the order page pass `getSiteUrl()/track`. Not checked in a browser beyond the existing board e2e (its link pattern still matches).

## Not verified
- The browser check ran through Playwright on the `pnpm dev` server, not on a production build on port 3100 as `tasks.md` task 4 asked.
- The confirmation-screen "Track your order" link in a browser (only `trackHref` is unit tested); the footer link and `/track?number=` prefill were checked.
- Narrow-screen layout and dark mode of `/track`; a real phone; the Supabase advisors (no permission on staging); the owner's hand check.
- The check that `.env.local`'s `STAGING_PROJECT_REF` equals the linked project `cjzpyupegkssdgbzvxie` (`.env.local` could not be read; the RLS helpers refuse to run unless the URL matches that ref, and they ran).
