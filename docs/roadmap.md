# Roadmap

Status: `todo` · `spec` (spec written) · `building` · `review` · `done` (merged + approved).
Rule: one feature at a time; N+1 starts only after N is `done`.

| # | Feature | Milestone | Status |
|---|---|---|---|
| 000 | Foundation: repo, Next.js, Supabase config, docs, test/lint/typecheck | 1 | review |
| 001 | Auth, roles, branches (RLS) | 1 | todo |
| 002 | Products: categories, units, prices, barcodes | 1 | todo |
| 003 | Stock ledger: receiving, adjustments, transfers | 1 | todo |
| 004 | POS billing: invoice RPC, receipt print, returns | 1 | todo |
| 005 | Reports: daily sales, stock on hand, low stock, cashier closing | 1 | todo |
| 006 | Public catalogue: SEO pages, search, product detail | 2 | todo |
| 007 | Company pages: about, branches/map, WhatsApp link | 2 | todo |
| 008 | Website content admin: banners, featured, image upload | 2 | todo |
| 009 | Cart + checkout (guest; COD / bank transfer) | 3 | todo |
| 010 | Order RPC: stock reservation, state machine | 3 | todo |
| 011 | Bank transfer proof upload + staff review | 3 | todo |
| 012 | Staff order board per branch | 3 | todo |
| 013 | Customer order tracking page | 3 | todo |
| 014 | Hardening: backups, rate limits, monitoring, performance | 3 | todo |
| 015 | Handover: accounts in client's name, training, user guide | 3 | todo |

Milestone payments (PKR): 1 = 48,000 · 2 = 36,000 · 3 = 36,000. Before each payment, a client demo on staging.

## Feature folder template
```
docs/specs/NNN-name/
  spec.md   what + why, user stories, acceptance criteria (checkboxes), out of scope   (owner: you)
  plan.md   migrations, RPCs, routes, files to touch                                 (Claude drafts, you approve)
  tasks.md  5–10 tasks, each with a "done when" line                                 (one task per session)
```

## Deferred from 000 (decide when first needed)
- shadcn/ui init: deferred to the first feature that needs UI components (001).
- Playwright: deferred to 004, when the first golden path (make a sale) exists.
- Claude Code hook that runs typecheck after edits: optional. Add it if type errors start slipping through.
