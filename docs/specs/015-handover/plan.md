# 015 plan: Handover

Status: **draft (waiting for the owner's approval of the spec)**.

## Approach
015 adds no feature and no migration. It is one small script and four documents. Claude writes and tests everything against staging only; the go-live steps are for the owner and the client.

## Script (`scripts/bootstrap-owner.ts`, `pnpm bootstrap:owner`)
- Follow `scripts/seed-staging.ts`: `dotenv` with the file from `--env` (not `.env.local` by default), `createClient` with the secret key, `fail()` on any error.
- Split the pure parts into `scripts/bootstrap-owner-lib.ts` for unit tests: `parseArgs(argv)` (all four required, email shape checked with Zod, name trimmed and not empty), `checkProjectRef(url, ref)` (host must be `<ref>.supabase.co`), `checkPassword(a, b)` (same, 12+ characters).
- Hidden prompt with `node:readline` (muted output); no new dependency.
- Existing-email check: page through `auth.admin.listUsers` as the seed does; refuse if found.
- Insert `staff_profiles` (`role = 'owner'`, `is_active = true`). If the insert fails, delete the auth user just made so a rerun works.
- `package.json`: `"bootstrap:owner": "tsx scripts/bootstrap-owner.ts"`.
- Tests: `tests/scripts/bootstrap-owner.test.ts` (or next to the existing script tests, if any), part of `pnpm check`.
- Staging check: run with `--env .env.local --project-ref $STAGING_PROJECT_REF` and a test email, sign in in a browser, rerun to see the refusal, try a wrong ref, delete the test user and profile.

## Documents
- `docs/handover.md` (spec P1). Variable table built from `.env.example`. Links to `docs/operations.md` sections for backups and to `docs/setup.md` for the CLI. The handover table in `docs/operations.md` section 9 points to it.
- `docs/user-guide.md` (spec P3). Written while walking each screen with `pnpm dev` against staging as each seeded test user (`owner@`, `manager@`, `cashier@`, `online@rls-test.example.com`), with the demo data. Not while e2e runs.
- `docs/training.md` (spec P4).
- `docs/domain.md`: 015 block and the open questions in spec P5. `README.md` and `docs/setup.md`: pointers.

## Files touched
`scripts/bootstrap-owner.ts`, `scripts/bootstrap-owner-lib.ts`, its test, `package.json`, `docs/handover.md`, `docs/user-guide.md`, `docs/training.md`, `docs/operations.md`, `docs/domain.md`, `docs/setup.md`, `README.md`, `docs/roadmap.md`, this spec folder.

## Needs the owner
- Approve the spec (P1 to P5).
- Later, outside this session: the client's accounts, the domain, and running the runbook on production.
