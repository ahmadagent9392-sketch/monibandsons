# Operations: backups and restore

For the owner and whoever looks after the production system after handover (015). Written in feature 014.
Facts about Supabase were read from its documentation and pricing page on 2026-10-21. Plans and prices change, so check them again before relying on a number.

Marks used below: **checked** = run on the staging project during 014; **from the docs** = read in Supabase's documentation, not run; **not checked** = nobody has run it.

## 1. What has to be protected

| What | Where it lives | Covered by a Supabase database backup? |
|---|---|---|
| Orders, invoices, the stock ledger, products, branches, inquiries, staff profiles | Postgres tables | Yes |
| Staff logins (email and password hash) | Supabase Auth (`auth` schema, same database) | Yes (from the docs: the whole database) |
| Payment slips (customer photos and PDFs) | Storage bucket `payment-slips` (private) | **No** |
| Product pictures, website banners | Storage buckets `product-images`, `site-images` (public) | **No** |
| The code and every database change | Git repository and `supabase/migrations/` | Not a Supabase matter: keep the repository somewhere safe |
| Passwords and keys (`SUPABASE_SECRET_KEY`, `DATABASE_URL`, SMTP password, `RATE_LIMIT_SECRET`, Sentry DSN) | Vercel and Supabase dashboards | No. Keep a copy in a password manager. Losing `RATE_LIMIT_SECRET` is harmless: make a new one |

Supabase says it plainly: a database backup holds only the *record* of each stored file, not the file, and restoring an old backup does not bring back files deleted after it was taken. So the three storage buckets need their own copy (section 5).

## 2. Plans (from the docs, 2026-10-21)

| | Free | Pro |
|---|---|---|
| Price | no charge | from $25 per month |
| Automatic backups | **none** ("not included") | daily, kept for **7 days** |
| Download or restore a backup in the dashboard | not offered | yes (Database > Backups) |
| Inactivity | paused after 1 week without use | not paused |
| Point-in-time recovery (PITR) | no | add-on: about $100 per month for 7 days, needs at least a Small compute add-on; turning it on **stops the daily backups** |

**Recommendation for the client's production project: Pro, switched on before the shop starts using the system.**
- On Free there is no backup at all: a mistake or a failure loses everything, and a project nobody opens for a week is paused.
- PITR is not needed for a shop of this size. Daily backups lose at most one day of orders. PITR can lose about two minutes, at roughly four times the cost, so keep it for later if the client asks.
- The client pays and owns the Supabase account (015). This is open question 28 in `docs/domain.md`.

## 3. Restoring from a Pro daily backup (from the docs, not run)

1. Tell the shop first. **While the restore runs the project is not reachable**, and nobody can sell or take orders. The time depends on the size of the database; Supabase does not give a number.
2. Supabase dashboard, the production project: **Database > Backups**. Pick the newest backup made *before* the mistake. Everything entered after that backup is lost (up to a day), so write down what has to be entered again (invoices, orders, stock).
3. Confirm. Wait until the dashboard says it is finished.
4. Check, in this order:
   - sign in at `/admin/login` as the owner;
   - open the dashboard and `/admin/orders`: the numbers look like the day of the backup;
   - `pnpm exec supabase migration list` against the production project shows every migration as applied (owner only; never run by Claude Code);
   - place one test order on the website and track it, then cancel it.
5. **Files are not restored.** If payment slips or pictures were deleted, copy them back from your own copy (section 5).
6. Order and invoice numbers continue from the restored counters. A number issued after the backup and before the restore can be reused; check the last invoice number against paper copies before selling again.

A restore replaces the whole database. It cannot bring back one deleted row; for that, ask a developer to read the old backup into a spare project and copy the row.

## 4. Your own copy of the database (off-site, weekly)

A Pro backup lives inside Supabase. If the account is lost, locked or deleted, so are the backups, so keep a second copy somewhere else (section 6).

**Result of the check on 2026-10-21:** on the developer PC, `supabase db dump` stopped with `DockerRunError` ("docker: command not found"). The Supabase CLI runs `pg_dump` inside a container, so it **needs Docker Desktop (or Podman)**. `pg_dump` itself is not installed on that PC either. Neither route below could be run there. Run one of them once on the *staging* project and open the file before trusting it.

**A. With Docker Desktop installed (from the docs, not run):**
```sh
pnpm exec supabase link --project-ref <production ref>      # owner only
pnpm exec supabase db dump --linked -f backup/schema.sql
pnpm exec supabase db dump --linked --data-only --use-copy -f backup/data.sql
```
Check that the data file contains the staff logins (`auth.users`). If it does not, the default leaves Supabase's own schemas out; add `--schema auth` to a third dump and keep that file too.

**B. Without Docker, with PostgreSQL client tools version 17 or newer (not run):** Supabase's database is Postgres 17.11, and `pg_dump` must not be older than the server.
```sh
pg_dump "postgresql://postgres.<ref>:<DATABASE PASSWORD>@<pooler host>:5432/postgres" \
  --no-owner --no-privileges -Fc -f backup/database.dump
```
Take the pooler host from the project's connection settings in the Supabase dashboard (the session-mode pooler, port 5432). The direct host `db.<ref>.supabase.co` only works on a network with IPv6. Port 5432 was blocked from the developer's network during 014, so this may need another network.

Both files hold customer names, phone numbers and addresses. Treat them as confidential (section 6).

## 5. Your own copy of the files (checked)

Run from the project folder, with the production project linked. The path to save to must be **relative** (a `C:/…` path is refused), and `--experimental` is required.
```sh
pnpm exec supabase storage cp -r ss:///payment-slips ./backup/files --linked --experimental
pnpm exec supabase storage cp -r ss:///product-images ./backup/files --linked --experimental
pnpm exec supabase storage cp -r ss:///site-images ./backup/files --linked --experimental
```
Checked on staging with a test picture: it was downloaded into `backup/files/<bucket>/…` and the bytes were identical to the original. An empty bucket gives an empty folder and no error, so also look at the number of files after each run. `ss:///` lists the buckets (`supabase storage ls ss:/// --linked --experimental`).

## 6. Weekly routine for the owner (suggested)

1. Run section 5 (and section 4 if Docker or `pg_dump` is available) into a new folder named with the date.
2. Zip it and move it to a place that is not the shop PC: an encrypted drive or a private cloud folder only the owner can open.
3. Keep the last four weekly copies and delete older ones, because they contain customer data.
4. Once a month, open the newest database file and check it looks right (the tables are there, the latest invoice number is in it).

## 7. If something goes wrong

| Problem | What to do |
|---|---|
| The site shows errors, nothing was deleted | Open the Sentry project (if set up) for the error; check the Vercel deployment log; redeploy the last good version in Vercel |
| The project is paused (Free plan only) | Open the project in the Supabase dashboard: it offers to restore it. Move to Pro so it does not happen |
| Many orders or invoices were deleted or changed by mistake | Section 3, quickly: every day that passes adds to what is lost |
| Someone has the secret key or the database password | In the Supabase dashboard reset the database password and replace the API keys, then update the values in Vercel and redeploy |
| Spam on the forms | Limits are built in (feature 014): 5 orders, 3 inquiries, 10 tracking tries per 10 minutes per visitor, 5 slip uploads per hour. They need `RATE_LIMIT_SECRET` set in Vercel; without it the limits do nothing |

## 8. Error alerts (Sentry)

Set `NEXT_PUBLIC_SENTRY_DSN` in Vercel (production) to the DSN of the client's Sentry project. Without it nothing is sent. Customer phone numbers, names, request bodies and cookies are removed before sending; a name that appears inside an error *message* cannot be recognised. The code is written not to put names into messages, but that was not checked line by line. Who receives the alert emails is open question 29.

## 9. Who does what at handover (015)

| Task | Owner / client | Developer |
|---|---|---|
| Create the production Supabase project in the client's name, choose Pro | yes | helps |
| Set the variables in Vercel (`RATE_LIMIT_SECRET`, Sentry DSN, SMTP) | yes | guides |
| First backup check: restore a Pro backup into a spare project and open it | yes | helps |
| Install Docker Desktop or `pg_dump` and run section 4 once | yes | guides |
| Weekly routine (section 6) | yes (or a named person) | no |

## 10. Not checked

- A restore from a Pro backup, on staging or production. Staging is on the Free plan, which has no backups.
- Section 4 (both ways): needs Docker or `pg_dump`, neither installed on the developer PC.
- That the dump contains the staff logins.
- The time a restore takes on the production database.
- Production itself: nothing in this document has been run against it. Claude Code never touches production.
