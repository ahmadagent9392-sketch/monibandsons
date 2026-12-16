import { expect, test, type Page } from "@playwright/test";
import { canAccess, type SectionKey, type StaffRole } from "../src/lib/auth/permissions";
import { adminClient, seedBranchIds } from "../tests/rls/helpers";
import { seedUser, signIn, type UserKey } from "./helpers";

// QA-01 area A: every admin page x every role. An allowed page opens on its own
// URL with its heading; a refused one lands on /admin/not-allowed; an anonymous
// visitor goes to /admin/login; a deactivated staff member gets the no-access
// notice. Expected results come from the permission map (permissions.ts) plus the
// stock write pages, which use requireRole("owner", "branch_manager").
// Read-only: it creates nothing. Detail pages use an existing row of the seeded
// shop branch; a page with no such row on staging is skipped and annotated.

type Rule = SectionKey | "stockWrite";
type Target = { path: string; rule: Rule };

const STATIC_PAGES: Target[] = [
  { path: "/admin", rule: "dashboard" },
  { path: "/admin/pos", rule: "pos" },
  { path: "/admin/pos/invoices", rule: "pos" },
  { path: "/admin/orders", rule: "orders" },
  { path: "/admin/stock", rule: "stock" },
  { path: "/admin/stock/receive", rule: "stockWrite" },
  { path: "/admin/stock/adjust", rule: "stockWrite" },
  { path: "/admin/stock/thresholds", rule: "stockWrite" },
  { path: "/admin/stock/movements", rule: "stockWrite" },
  { path: "/admin/reports", rule: "reports" },
  { path: "/admin/reports/daily", rule: "reports" },
  { path: "/admin/reports/monthly", rule: "reports" },
  { path: "/admin/reports/stock", rule: "reports" },
  { path: "/admin/reports/low-stock", rule: "reports" },
  { path: "/admin/reports/branches", rule: "reports" },
  { path: "/admin/products", rule: "products" },
  { path: "/admin/products/new", rule: "products" },
  { path: "/admin/categories", rule: "categories" },
  { path: "/admin/categories/new", rule: "categories" },
  { path: "/admin/branches", rule: "branches" },
  { path: "/admin/branches/new", rule: "branches" },
  { path: "/admin/staff", rule: "staff" },
  { path: "/admin/staff/new", rule: "staff" },
  { path: "/admin/inquiries", rule: "inquiries" },
  { path: "/admin/site", rule: "site" },
  { path: "/admin/site/banners/new", rule: "site" },
];

function allowed(role: StaffRole, rule: Rule): boolean {
  return rule === "stockWrite" ? role === "owner" || role === "branch_manager" : canAccess(role, rule);
}

/** One existing row per detail page, or null when staging has none. */
async function detailPages(): Promise<{ targets: Target[]; missing: string[] }> {
  const admin = adminClient();
  const { shop } = await seedBranchIds();
  const first = async (table: string, column = "id", filter?: [string, string]) => {
    let query = admin.from(table).select(column).limit(1);
    if (filter) query = query.eq(filter[0], filter[1]);
    const { data, error } = await query;
    if (error) throw new Error(`${table}: ${error.message}`);
    const row = (data?.[0] ?? null) as unknown as Record<string, string> | null;
    return row?.[column] ?? null;
  };
  const rows: [string | null, (id: string) => Target][] = [
    [await first("products"), (id) => ({ path: `/admin/products/${id}/edit`, rule: "products" })],
    [await first("categories"), (id) => ({ path: `/admin/categories/${id}/edit`, rule: "categories" })],
    [shop, (id) => ({ path: `/admin/branches/${id}/edit`, rule: "branches" })],
    [await first("staff_profiles", "user_id"), (id) => ({ path: `/admin/staff/${id}/edit`, rule: "staff" })],
    [await first("site_banners"), (id) => ({ path: `/admin/site/banners/${id}/edit`, rule: "site" })],
    [await first("invoices", "id", ["branch_id", shop]), (id) => ({ path: `/admin/pos/invoices/${id}`, rule: "pos" })],
    [
      await first("invoices", "id", ["branch_id", shop]),
      (id) => ({ path: `/admin/pos/invoices/${id}/receipt`, rule: "pos" }),
    ],
    [await first("orders", "id", ["branch_id", shop]), (id) => ({ path: `/admin/orders/${id}`, rule: "orders" })],
  ];
  const targets: Target[] = [];
  const missing: string[] = [];
  for (const [id, make] of rows) {
    if (id) targets.push(make(id));
    else missing.push(make(":id").path);
  }
  return { targets, missing };
}

async function check(page: Page, target: Target, expectOpen: boolean) {
  // A first visit compiles the page on the dev server; a stuck one fails here instead of using up the test.
  await page.goto(target.path, { timeout: 120_000 });
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toBeVisible({ timeout: 60_000 });
  const path = new URL(page.url()).pathname.replace(/\/$/, "") || "/";
  if (expectOpen) {
    expect(path, `${target.path} should open`).toBe(target.path);
    await expect(heading, `${target.path} shows the not-allowed page`).not.toHaveText("Not allowed");
  } else {
    expect(path, `${target.path} should be refused`).toBe("/admin/not-allowed");
  }
}

const ROLES: UserKey[] = ["owner", "manager", "cashier", "online"];

for (const key of ROLES) {
  test(`${key}: every admin page gives the access matrix result`, async ({ browser }) => {
    // About 34 pages, each compiled by the dev server on its first visit.
    test.setTimeout(900_000);
    const { targets, missing } = await detailPages();
    for (const path of missing) test.info().annotations.push({ type: "skipped page", description: path });

    const role = seedUser(key).role;
    const page = await signIn(browser, key);
    for (const target of [...STATIC_PAGES, ...targets]) {
      await check(page, target, allowed(role, target.rule));
    }
  });
}

test("anonymous visitor is sent to the login page from every admin page", async ({ browser }) => {
  test.setTimeout(600_000);
  const { targets } = await detailPages();
  const page = await (await browser.newContext()).newPage();
  for (const target of [...STATIC_PAGES, ...targets, { path: "/admin/not-allowed", rule: "dashboard" as const }]) {
    await page.goto(target.path);
    await expect(page, `${target.path} should go to login`).toHaveURL(/\/admin\/login(\?|$)/, { timeout: 60_000 });
  }
});

test("a record that does not exist shows Not found inside the staff area", async ({ browser }) => {
  const page = await signIn(browser, "owner");
  for (const path of [
    "/admin/products/00000000-0000-0000-0000-000000000000/edit",
    "/admin/orders/not-a-uuid",
    "/admin/pos/invoices/00000000-0000-0000-0000-000000000000",
  ]) {
    await page.goto(path, { timeout: 120_000 });
    await expect(page.getByRole("heading", { level: 1 }), path).toHaveText("Not found");
    await expect(page.getByRole("navigation", { name: "Staff sections" }), path).toBeVisible();
  }
});

test("deactivated staff member cannot get in", async ({ browser }) => {
  const user = seedUser("inactive");
  const page = await (await browser.newContext()).newPage();
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(process.env.RLS_TEST_PASSWORD ?? "");
  await page.getByRole("button", { name: "Sign in" }).click();
  // Whichever way the login refuses, the account must not reach the dashboard.
  await page.goto("/admin/pos");
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
});
