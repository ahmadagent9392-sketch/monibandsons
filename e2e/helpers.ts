import { expect, type Browser, type Page } from "@playwright/test";
import { SEED_USERS, type SeedUser } from "../scripts/seed-data";
// Importing the RLS helpers also loads .env.local (test password, service key).
import "../tests/rls/helpers";

// Shared by the QA-01 admin specs. Older specs keep their own copy of signIn.

export type UserKey = SeedUser["key"];

export function seedUser(key: UserKey): SeedUser {
  return SEED_USERS.find((u) => u.key === key)!;
}

/** Signs in as a seeded user in a fresh browser context and waits for the dashboard. */
export async function signIn(browser: Browser, key: UserKey): Promise<Page> {
  const user = seedUser(key);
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

/** Waits until the page heading shows and every loading placeholder is gone. */
export async function settled(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForFunction(() => document.querySelectorAll('main [role="status"]').length === 0, null, {
    timeout: 30_000,
  });
}
