# 007 spec: Business website

Status: **done (approved by owner 2026-10-17; no hand check was recorded with the approval)**. Spec, plan and tasks were approved by the owner on 2026-10-17, including P1-P6. Covers Plan 3 coverage item 8 (business website with 3 division pages and contact/inquiry). See `docs/roadmap.md`. Second feature of Milestone 2; builds on the public layout from 006.

## Why
The business needs a public face beyond the catalogue: who they are, their three divisions, where the shops are and how to reach them. Visitors must be able to send an inquiry that staff can read in the admin.

## Decisions (owner, 2026-10-17)
- D1: only the **owner** can read inquiries (`/admin/inquiries`).
- D2: an inquiry has a **new / handled** flag (`handled_at`, `handled_by`). Inquiries are never edited or deleted in any other way.
- D3: the public site lists **active shops only** (godowns hidden) with name, address and phone, plus an "Open in Google Maps" link built from the address. No map API key, no new branch column.
- D4: all website text (home, about, the 3 divisions) and the WhatsApp number live in **one file, `src/content/site.ts`**, with clear placeholder copy. The owner replaces it with the client's real text before the demo. Content admin stays in 008 (bonus).

## Proposed (owner to approve)
- P1: URLs: `/` home, `/about`, `/divisions/associates` (Munzir and Sons Associates), `/divisions/solution-hub` (The Solution Hub), `/divisions/social-media` (Munzir and Sons Social Media Services), `/contact` (branches + inquiry form). Header nav: Home, Products, Divisions, About, Contact; the search box from 006 stays.
- P2: inquiry fields: name (required, up to 100 characters), phone (required, 7 to 20 characters of digits, spaces, `+` or `-`), email (optional, valid format, up to 200), topic (General, Associates, Solution Hub, Social Media, Products), message (required, up to 2000 characters).
- P3: spam: a hidden honeypot field, server-side Zod checks and database length checks. Real rate limits stay in 014 (hardening). Accepted risk: spam can reach the inquiry list until then.
- P4: WhatsApp: a `https://wa.me/<number>?text=...` click-to-chat link in the footer and on the contact page. Not the WhatsApp Business API.
- P5: the public branch list is cached for about 5 minutes, like the catalogue (a branch change can take that long to show).
- P6: no email alert for new inquiries (not in Plan 3); recorded as an open question.

## User stories
- As a visitor I open the home page, read about the business and its 3 divisions, and go to the catalogue.
- As a visitor I open a division page and read what that division does.
- As a visitor I find the shops' addresses and phone numbers, open a shop in Google Maps, and start a WhatsApp chat.
- As a visitor I send an inquiry and see a confirmation.
- As the owner I see the inquiries, newest first, filter new / handled, and mark one handled or back to new.

## Acceptance criteria
- [x] Home, about, the 3 division pages and the contact page render for an anonymous visitor, each with its own title, description and canonical URL; an unknown `/divisions/<x>` shows the not-found page with `noindex`. (curl and browser on staging, tasks 3, 4 and 6. As in 006 the HTTP status of a first request for a new unknown address is 200 and 404 from the second on.)
- [x] The contact page lists active shops only (no godown, no inactive branch) with name, address, phone and a Google Maps link; no other branch column (code, id, timestamps) reaches the browser. (RLS tests on `site_branches`: exactly name, address, phone; browser run: the list equals the active shops in the database, no godown.)
- [x] The WhatsApp link opens `wa.me` with the configured number and a prefilled message. (Unit tests and the footer and contact links in the browser. The number is a **placeholder**; no real WhatsApp chat was opened.)
- [x] An anonymous visitor can submit a valid inquiry and sees a confirmation; invalid input shows field errors and saves nothing; a filled honeypot saves nothing but looks successful. (Unit tests, browser runs on staging and `e2e/website-inquiry.spec.ts`.)
- [x] Anonymous still cannot read any table directly (`branches`, `inquiries`, ...); inquiries are written only through `submit_inquiry`. (RLS tests.)
- [x] Only an active owner can read inquiries and mark them handled / new; branch_manager, cashier, online_staff, an inactive user and anonymous cannot (RLS tests).
- [x] `/admin/inquiries` is in the nav for the owner only; other roles get the "not allowed" page. (Unit tests on the permission map and the action; browser run as manager, cashier and online_staff.)
- [x] The sitemap lists the new static pages. (curl on staging, task 6.)
- [x] RLS integration tests cover every new table and function as anonymous, each staff role and an inactive user. (`tests/rls/site_inquiries.rls.test.ts`, 56 tests. Not covered: an authenticated user with no staff profile at all.)
- [ ] Hand check by the owner on staging. (Open: waiting for the owner.)

## Out of scope
- Content admin, banners, featured products, image upload (008, bonus). Urdu. A chat widget or the WhatsApp Business API. An embedded map. File attachments on inquiries. Email alerts for inquiries. Replying to inquiries from the admin. Rate limits (014).

## Open questions
- Q24: the real text for home, about and the 3 divisions, and the WhatsApp number (placeholders until then).
- Q25: should new inquiries send an email alert, and to whom? (Not in Plan 3.)
