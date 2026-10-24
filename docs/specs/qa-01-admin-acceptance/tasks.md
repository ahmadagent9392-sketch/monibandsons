# QA-01 tasks

One task per session. Tick a task when its "done when" line is met and `pnpm check` passes.

- [ ] **1. Spec and baseline.** Spec, plan, tasks, roadmap QA row, baseline runs (`pnpm check`, `pnpm test:rls`, `pnpm build`, `pnpm test:e2e`).
  Done when: the owner approves the spec and the baseline results are recorded here.
- [ ] **2. Access matrix e2e** (`e2e/admin-access.spec.ts`). Done when: every role x URL result matches the matrix.
- [ ] **3. Catalogue and setup e2e** (`e2e/admin-catalogue.spec.ts`). Done when: area B passes, temp data removed.
- [ ] **4. Stock e2e** (`e2e/admin-stock.spec.ts`). Done when: area C passes.
- [ ] **5. POS and reports e2e** (`e2e/admin-pos-reports.spec.ts`). Done when: areas D and E pass.
- [ ] **6. Orders full cycle e2e** (`e2e/admin-orders-cycle.spec.ts`). Done when: area F passes.
- [ ] **7. Manual browser sweep** (areas G and H, all roles, 1280 and 390 px). Done when: the findings table is filled.
- [ ] **8. Fix bugs** from tasks 2 to 7, each with a regression test. Done when: no open bug in the findings table; any `db push` was approved by the owner first.
- [ ] **9. Close-out report.** Full `pnpm test:rls`, `pnpm test:e2e`, `pnpm build`; roadmap QA-01 = `review`. Done when: the report lists what ran, what was fixed, the limitations list and what was not verified.

## Baseline results (task 1)
_Filled in when the runs finish._
