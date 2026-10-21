# 015 spec: Handover (accounts, go-live runbook, user guide, training)

Status: **spec (waiting for the owner's approval)**. Covers Plan 3 coverage item 15 in part (setup, training, handover; `docs/roadmap.md`) and the Milestone 3 line "accounts handed over, training done". Backups were 014 (`docs/operations.md`).

## Why
- Everything runs on the staging project only. There is no production Supabase project, no Vercel project, no domain and no git remote.
- The client must own every account (Supabase, Vercel, domain, Sentry, GitHub repo), and the developer's access must end cleanly.
- A fresh production database has no staff login, and the app has no sign-up page, so the first owner login has to be made some other way.
- Staff have no written guide, and Milestone 3 needs training done.
- Claude never connects to production, so the go-live steps are run by the owner or the client from a written runbook.

## Decisions (owner, 2026-10-21)
- D1: the user guide is Markdown, `docs/user-guide.md`, one section per role.
- D2: the first production owner login is made by a script, `pnpm bootstrap:owner`, tested on staging only. The owner or the client runs it against production.
- D3: the code is handed over in a GitHub repo. The owner creates it and pushes `main`.
- D4: training is a session checklist per role, `docs/training.md`, with a sign-off list.

## Proposed (owner to approve)
- P1: `docs/handover.md`, the go-live runbook, in this order:
  1. GitHub repo (owner's or client's account, open question) and a push of `main`.
  2. Production Supabase project in the client's name (plan: Q28, Pro recommended; region near Pakistan).
  3. `supabase link --project-ref <production ref>` and `db push`, run by the owner or the client. Never by Claude.
  4. Auth settings: sign-ups off, leaked-password protection on, Site URL set to the real domain.
  5. `pnpm bootstrap:owner` (P2), then sign in and add branches and staff in `/admin`.
  6. Vercel project connected to the repo; every variable in `.env.example` with where its value comes from and whether it is server-only; `NEXT_PUBLIC_SITE_URL` = the real domain. `STAGING_PROJECT_REF`, `DATABASE_URL` and `RLS_TEST_PASSWORD` are marked "not needed on Vercel".
  7. Domain and DNS records for Vercel.
  8. Sentry project and DSN (Q29), SMTP values and `ORDER_ALERT_EMAIL` (Q13).
  9. Go-live smoke check: staff sign in, one POS sale with receipt and A4 invoice, one test order from the website, track it, the new-order email arrives, `/sitemap.xml` shows the real domain, then the test sale and order are cancelled or noted.
  10. Account ownership table (account, owner, who has access, developer removed on date), and the developer's access removed at the end.
  Backups are linked to `docs/operations.md`, not repeated.
- P2: `scripts/bootstrap-owner.ts`:
  - Arguments: `--env <file>` (a git-ignored `.env.*.local` with the target project's URL and secret key), `--project-ref <ref>` (must match the URL host, as the guard in `scripts/seed-staging.ts`), `--email`, `--name`.
  - The password is typed at a hidden prompt (twice, at least 12 characters). It is never an argument and never printed.
  - Creates one auth user (email confirmed) and an active `owner` staff profile. Creates no branch.
  - Refuses if the email already has a login. Prints only the project ref and the email.
- P3: `docs/user-guide.md`: plain English, no screenshots (they go out of date). One section per role (owner, branch manager, cashier, online staff), covering what that role can do: signing in; products and categories; receiving and adjusting stock; a POS sale with a discount, the receipt and the A4 invoice; reports; website content; the order board, slip approval, every status and a cancel with its reason; how customers track an order; what to do when something looks wrong. Every step is done once in a browser on staging while writing it.
- P4: `docs/training.md`: one session per role on staging with the demo data (`pnpm db:seed:demo`), the steps the trainee does by hand, and a sign-off table (name, role, date, sessions done, signed) that the owner fills in.
- P5: new open questions in `docs/domain.md`: which GitHub account owns the repo; the domain name's registrar and who holds it; the Vercel plan (Hobby is for non-commercial use, Pro is paid) and who pays.

## User stories
- As the owner I can hand the client a runbook and they can go live without the developer touching production.
- As the client I own every account, and I can remove the developer's access.
- As the client's first owner I can sign in on day one and add my branches and staff myself.
- As a cashier, manager or online staff member I have a short guide for my own work, and I was trained on it.

## Acceptance criteria
- [ ] `pnpm bootstrap:owner` on staging creates an owner who can sign in at `/admin/login`; a second run with the same email refuses; a wrong `--project-ref` refuses; the test user is removed afterwards.
- [ ] Unit tests for the script's argument parsing and guards.
- [ ] `docs/handover.md` covers every variable in `.env.example` and steps 1 to 10 of P1.
- [ ] Every step in `docs/user-guide.md` was done once in a browser on staging, or is listed as not checked.
- [ ] `docs/training.md` exists with the sign-off table.
- [ ] Open questions in `docs/domain.md`; README or `docs/setup.md` points to the new docs.
- [ ] Nothing was run against production.
- [ ] Hand check by the owner.

## Out of scope
- Running anything on production, creating the client's accounts, buying the domain.
- Urdu guide, video training, an in-app help page.
- New features or schema changes (no migration planned in 015).
- Anything in the roadmap's out-of-scope list.
