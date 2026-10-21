# UI-01 tasks

One task per session. Tick a task when its "done when" line is met and `pnpm check` passes. There is no database work, so there is no `db push` in this track.

- [x] **1.** (Spec approved by the owner 2026-10-21; P10 = fix for the whole app.) Spec, plan, tasks, audit, roadmap Design track. (The audit was run 2026-10-21 on a production build against staging: 4 roles, 36 page views, see spec "Audit".)
  Done when: the owner approves the spec, including P1 to P10.
- [x] **2. Theme.** (Built: `.admin-theme` tokens + status tokens in `globals.css`, font fixed, `buttonVariants` merged with `cn()`, theme class on the staff shell and login page. `pnpm check` 1148 tests, build ok. Browser, production build: admin and login in indigo/slate, font computed as Geist, website kept its colours with the font and outline borders fixed. **Not checked:** dark variant (no switch exists), every other page's look.) `.admin-theme` tokens, status tokens, and the P10 font and outline-button fixes.
  Done when: `pnpm check` passes, and in a browser the admin is indigo/slate in Geist while the website keeps its colours (and gains only the P10 fixes, if approved).
- [x] **3. Shell.** (Built: `src/components/admin/shell/{nav-items,nav-link,sidebar,mobile-nav}`, new `layout.tsx` and `loading.tsx`; base-ui Dialog for the drawer. `pnpm check` 1158 tests, build ok. Production build on port 3100, all 4 roles at 1440/768/390: sidebar at 1440 only, menu button below it, the drawer lists exactly the role's sections, closes on Escape and on a link tap, active link marked, 0 console errors; no sideways scroll on the dashboard or on the section pages tried, except owner `/admin/products` at 390 (609 px, its own wide table, fixed in task 7). e2e `order-board` passes (badge link at 1280 px). **Not verified:** the badge inside the drawer, tablet 768 px beyond the pages tried, keyboard focus order, real phones.) Sidebar, mobile drawer, active link, badge, skeleton fallback, login page look. Unit test for `nav-items`.
  Done when: no sideways scroll at 390 px for the owner, the drawer opens and closes, the badge shows, and the existing e2e `order-board` passes.
- [ ] **4. Shared components.** `page-header`, `data-table`, `status-badge`, `stat-card`, `empty-state`, `skeleton`.
  Done when: they are used on the dashboard and on one other page, and `pnpm check` passes.
- [ ] **5. Charts.** `src/lib/charts/scale.ts` with unit tests, and the area, bar and donut server components.
  Done when: the unit tests cover zero, single-point and normal data, and a test page or the dashboard renders all three in a browser.
- [ ] **6. Dashboard.** `src/lib/reports/dashboard.ts` with unit tests, `countOrdersByStatus`, and the P3 blocks per role with Suspense skeletons.
  Done when: each role sees the P3 blocks (browser), the figures match the daily and monthly reports for the same dates, and `pnpm check` passes.
- [ ] **7. Other pages.** `PageHeader`, `DataTable` and `StatusBadge` applied to every admin page, and the `ReportFrame` header.
  Done when: every admin page renders in the new look without sideways scroll at 390 px, report print preview is clean, and the existing e2e specs pass.
- [ ] **8. Tests and close-out.** `e2e/admin-responsive.spec.ts`, full `pnpm test:e2e`, `pnpm build`, Lighthouse on `/admin`, a browser check of every role at 3 widths, spec ticks, plan "As built" and "Not verified", roadmap Design track = `review`.
  Done when: `pnpm check` passes, and the report lists what was run and what was not verified.
