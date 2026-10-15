# Developer setup

## Prerequisites
| Tool | Version used | Needed for | Status on the main dev machine (2026-10-16) |
|---|---|---|---|
| Node.js | 24.x | everything | installed (24.19.0) |
| pnpm | 9.15.9 (pinned in `package.json`) | install/scripts | installed |
| Git | any recent | version control | installed (2.55) |
| Supabase CLI | 2.121.0 (project devDependency, run via `pnpm exec supabase`) | migrations, local DB, types | installed via pnpm |
| Docker Desktop | latest | `pnpm db:start` (local Postgres/Auth/Storage) | **NOT installed**: local Supabase is unverified |

## First-time setup
```sh
pnpm install
cp .env.example .env.local      # fill in values; never commit
pnpm check                      # typecheck + lint + unit tests
pnpm dev                        # http://localhost:3000
```
Routes: `/` (public site), `/admin` (staff), `/track` (order tracking). All are placeholders for now.

## Local Supabase (requires Docker)
```sh
pnpm db:start     # starts local stack; prints API URL + publishable/secret keys → put them in .env.local
pnpm db:reset     # re-applies all migrations in supabase/migrations + seed
pnpm db:types     # regenerates src/lib/database.types.ts
pnpm db:stop
```
New migration: `pnpm exec supabase migration new <name>`.

## Environments
| Env | Supabase | Vercel | Who touches it |
|---|---|---|---|
| local | Docker via CLI | `pnpm dev` | developer + Claude Code |
| staging | separate project (not created yet) | preview deploys | developer |
| production | client-owned project (not created yet) | production | developer only, manually. **Never Claude Code** |

## Secrets
- Real values live only in `.env.local` (local) and in the Vercel/Supabase dashboards.
- `.gitignore` ignores `.env*` except `.env.example`.
- `SUPABASE_SECRET_KEY` is server-only.

## CI
`.github/workflows/ci.yml` runs install → typecheck → lint → test → build on push/PR.
**It has not been run yet**: the repo has no GitHub remote.
