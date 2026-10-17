import { expect, test } from "@playwright/test";
import { SEED_USERS } from "../scripts/seed-data";
import { adminClient, seedUserIds } from "../tests/rls/helpers";

// The website inquiry golden path (007): an anonymous visitor sends a message on
// /contact, the owner sees it in /admin/inquiries and marks it handled. Runs on
// staging as the seeded owner; the inquiry is created and removed here.

const PREFIX = "rls-tmp-web-e2e-";
const owner = SEED_USERS.find((u) => u.key === "owner")!;
const admin = adminClient();

const name = `${PREFIX}${Date.now()}`;
const message = "Do you deliver 1/2 inch pipe?\nPlease call after 5 pm.";

test.beforeAll(async () => {
  await admin.from("inquiries").delete().like("name", `${PREFIX}%`); // leftovers of a crashed run
});

test.afterAll(async () => {
  await admin.from("inquiries").delete().like("name", `${PREFIX}%`);
});

test("a visitor sends an inquiry and the owner marks it handled", async ({ browser }) => {
  // --- The visitor (no login) ---
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/contact");
  // Wait for hydration so the first interaction is not lost.
  await visitor.waitForLoadState("networkidle");

  // A first attempt with a bad phone shows the error and keeps what was typed.
  await visitor.locator("#name").fill(name);
  await visitor.locator("#phone").fill("abc");
  await visitor.locator("#message").fill(message);
  await visitor.getByRole("button", { name: "Send message" }).click();
  await expect(visitor.getByText(/Enter a phone number/)).toBeVisible();
  await expect(visitor.locator("#name")).toHaveValue(name);
  await expect(visitor.locator("#message")).toHaveValue(message);
  const { count: savedByBadInput } = await admin
    .from("inquiries")
    .select("id", { count: "exact", head: true })
    .eq("name", name);
  expect(savedByBadInput).toBe(0);

  // Fixed and sent.
  await visitor.locator("#phone").fill("0300 1234567");
  await visitor.locator("#topic").selectOption("solution_hub");
  await visitor.getByRole("button", { name: "Send message" }).click();
  await expect(visitor.getByText("Thank you, your message was sent.")).toBeVisible();

  const { data: saved, error } = await admin
    .from("inquiries")
    .select("id, phone, topic, message, handled_at")
    .eq("name", name)
    .single();
  expect(error).toBeNull();
  expect(saved).toMatchObject({
    phone: "0300 1234567",
    topic: "solution_hub",
    message,
    handled_at: null,
  });

  // --- The owner ---
  const ownerPage = await (await browser.newContext()).newPage();
  await ownerPage.goto("/admin/login");
  await ownerPage.waitForLoadState("networkidle");
  await ownerPage.getByLabel("Email").fill(owner.email);
  await ownerPage.getByLabel("Password").fill(process.env.RLS_TEST_PASSWORD ?? "");
  await ownerPage.getByRole("button", { name: "Sign in" }).click();
  await expect(ownerPage).toHaveURL(/\/admin\/?$/);

  await ownerPage.goto("/admin/inquiries");
  const card = ownerPage.locator("li", { has: ownerPage.getByRole("heading", { name, level: 2 }) });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("The Solution Hub");
  await expect(card).toContainText("0300 1234567");
  await expect(card).toContainText("Please call after 5 pm.");
  await expect(card.getByText("New", { exact: true })).toBeVisible();

  await card.getByRole("button", { name: "Mark as handled" }).click();
  await expect(card).toHaveCount(0); // gone from the New list

  await ownerPage.getByRole("link", { name: "Handled", exact: true }).click();
  await expect(ownerPage).toHaveURL(/show=handled/);
  const handled = ownerPage.locator("li", { has: ownerPage.getByRole("heading", { name, level: 2 }) });
  await expect(handled).toHaveCount(1);
  await expect(handled.getByRole("button", { name: "Mark as new" })).toBeVisible();

  const { data: after } = await admin
    .from("inquiries")
    .select("handled_at, handled_by")
    .eq("id", saved!.id)
    .single();
  expect(after!.handled_at).not.toBeNull();
  expect(after!.handled_by).toBe((await seedUserIds()).owner);
});

test("a visitor who is not signed in cannot open the inquiry list", async ({ page }) => {
  await page.goto("/admin/inquiries");
  await expect(page).toHaveURL(/\/admin\/login/);
});
