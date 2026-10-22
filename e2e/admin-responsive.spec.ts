import { config } from "dotenv";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { SEED_USERS } from "../scripts/seed-data";
import { sectionsFor, type StaffRole } from "../src/lib/auth/permissions";

// The staff admin on a phone and on a desktop (UI-01): every section opens without
// sideways scrolling at 390 px, the menu button opens a drawer that lists exactly the
// sections of the role, the desktop shows the sidebar instead, and the dashboard shows
// the blocks of the role (and none of the others). Read-only: it creates nothing.
// The new-orders badge is covered by order-board.spec.ts.

// The test password lives in .env.local (the other specs load it through tests/rls/helpers).
config({ path: ".env.local", quiet: true });

const ROLES: StaffRole[] = ["owner", "branch_manager", "cashier", "online_staff"];

async function signIn(browser: Browser, role: StaffRole): Promise<Page> {
  const user = SEED_USERS.find((u) => u.role === role && u.isActive)!;
  const page = await (await browser.newContext()).newPage();
  await page.goto("/admin/login");
  await expect(async () => {
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Password").fill(process.env.RLS_TEST_PASSWORD ?? "");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 15_000 });
  }).toPass({ timeout: 90_000 });
  return page;
}

/** Waits until every loading placeholder of the page is gone. */
async function settled(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForFunction(() => document.querySelectorAll('main [role="status"]').length === 0, null, {
    timeout: 30_000,
  });
}

const noSidewaysScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const role of ROLES) {
  test(`${role}: phone menu, desktop sidebar, no sideways scroll`, async ({ browser }) => {
    // Up to 11 pages, each compiled on first visit by the dev server.
    test.setTimeout(300_000);
    const page = await signIn(browser, role);
    const sections = sectionsFor(role);

    // --- Phone: every section fits the screen ---
    await page.setViewportSize({ width: 390, height: 800 });
    for (const section of sections) {
      await page.goto(section.href);
      await settled(page);
      expect(await noSidewaysScroll(page), `${section.href} scrolls sideways at 390 px`).toBe(true);
    }

    // --- Phone: the menu button opens a drawer with this role's sections, Escape closes it ---
    await page.goto("/admin");
    await settled(page);
    await page.getByRole("button", { name: "Open menu" }).click();
    const drawer = page.getByRole("dialog");
    await expect(drawer.getByRole("link")).toHaveCount(sections.length);
    for (const section of sections) {
      await expect(drawer.getByRole("link", { name: new RegExp(`^${section.label}`) })).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();

    // --- Desktop: sidebar instead of the button ---
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin");
    await settled(page);
    await expect(page.getByRole("button", { name: "Open menu" })).toBeHidden();
    await expect(page.getByRole("navigation", { name: "Staff sections" })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Dashboard$/ })).toHaveAttribute("aria-current", "page");

    await page.context().close();
  });

  test(`${role}: the dashboard shows the blocks of the role and no others`, async ({ browser }) => {
    const page = await signIn(browser, role);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/admin");
    await settled(page);

    const panel = (name: string) => page.getByRole("heading", { level: 2, name });
    const action = (name: string) => page.getByRole("main").getByRole("link", { name, exact: true });
    const sells = role !== "online_staff";
    const ordersRole = role !== "cashier";
    const receives = role === "owner" || role === "branch_manager";

    await expect(panel("Sales, last 30 days")).toHaveCount(sells ? 1 : 0);
    await expect(panel("Low stock")).toHaveCount(sells ? 1 : 0);
    await expect(panel("Online orders")).toHaveCount(ordersRole ? 1 : 0);
    await expect(page.getByText("Pending orders", { exact: true })).toHaveCount(ordersRole ? 1 : 0);
    await expect(page.getByText("Today's sales", { exact: true })).toHaveCount(sells ? 1 : 0);
    await expect(action("New sale")).toHaveCount(sells ? 1 : 0);
    await expect(action("Receive stock")).toHaveCount(receives ? 1 : 0);
    await expect(action("Order board")).toHaveCount(ordersRole ? 1 : 0);

    await page.context().close();
  });
}
