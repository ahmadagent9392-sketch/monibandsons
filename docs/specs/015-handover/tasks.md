# 015 tasks

One task per session. Tick when its "done when" line is met and `pnpm check` passes. Nothing in 015 runs against production.

- [ ] **1. Spec, plan, tasks, roadmap `spec`.**
  Done when: the owner approves the spec.
- [ ] **2. Bootstrap script.** `scripts/bootstrap-owner.ts`, its lib and unit tests, `bootstrap:owner` in `package.json`.
  Done when: `pnpm check` passes; one staging run made a test owner who signed in at `/admin/login`; a second run with the same email and a run with a wrong ref both refused; the test user was removed.
- [ ] **3. Go-live runbook.** `docs/handover.md`, pointer from `docs/operations.md` section 9.
  Done when: every `.env.example` name and steps 1 to 10 of spec P1 are covered, and the owner can follow it.
- [ ] **4. User guide.** `docs/user-guide.md`, walked through in a browser on staging per role.
  Done when: every step was done once or is listed as not checked.
- [ ] **5. Training checklist.** `docs/training.md` with the sign-off table.
  Done when: each role has a session and the table exists.
- [ ] **6. Docs and close-out.** `docs/domain.md` 015 block and open questions, README and `docs/setup.md` pointers, roadmap 015 = `review`, spec ticks, handoff report.
  Done when: `pnpm check` passes; the report lists what was run and what was not verified.
