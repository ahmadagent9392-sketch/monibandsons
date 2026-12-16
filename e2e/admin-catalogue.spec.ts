import { expect, test, type Page } from "@playwright/test";
import { TEST_EMAIL_DOMAIN } from "../scripts/seed-data";
import { adminClient, cleanupTestProducts, SHOP_NAME } from "../tests/rls/helpers";
import { signIn } from "./helpers";

// QA-01 area B: the owner sets up the catalogue and the shop. Categories,
// products (price typed in rupees, stored as integer paisa, with an image),
// branches and staff are created, edited and deactivated through the real forms,
// and the forms refuse bad input with a message. Non-owners are kept out by
// admin-access.spec.ts and the action unit tests. Everything it creates is removed.

const PREFIX = "rls-tmp-e2e-cat-";
const STAMP = Date.now().toString(36);
const CATEGORY = `${PREFIX}category-${STAMP}`;
const PRODUCT = `${PREFIX}product-${STAMP}`;
const BRANCH = `${PREFIX}branch-${STAMP}`;
const BRANCH_CODE = `QA${STAMP.slice(-4).toUpperCase()}`;
const STAFF_EMAIL = `${PREFIX}staff-${STAMP}@${TEST_EMAIL_DOMAIN}`;
const STAFF_PASSWORD = `Qa-${STAMP}-pass`;
const admin = adminClient();

// A valid 1x1 PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function cleanup() {
  // Product images left in storage by a failed run.
  const { data: products } = await admin.from("products").select("id, image_path").like("name", `${PREFIX}%`);
  const paths = (products ?? []).map((p) => p.image_path as string | null).filter((p): p is string => !!p);
  for (const p of products ?? []) {
    const { data: files } = await admin.storage.from("product-images").list(p.id as string);
    for (const f of files ?? []) paths.push(`${p.id}/${f.name}`);
  }
  if (paths.length > 0) await admin.storage.from("product-images").remove(paths);
  await cleanupTestProducts(PREFIX);

  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of users?.users ?? []) {
    if (u.email?.startsWith(PREFIX)) {
      await admin.from("audit_log").delete().eq("entity_id", u.id);
      await admin.auth.admin.deleteUser(u.id);
    }
  }
  const { data: branches } = await admin.from("branches").select("id").like("name", `${PREFIX}%`);
  const branchIds = (branches ?? []).map((b) => b.id as string);
  if (branchIds.length > 0) {
    await admin.from("audit_log").delete().in("entity_id", branchIds);
    await admin.from("branches").delete().in("id", branchIds);
  }
}

test.beforeAll(cleanup);
test.afterAll(cleanup);

const fieldError = (page: Page, text: string | RegExp) => page.locator("p.text-destructive", { hasText: text });
const row = (page: Page, text: string) => page.getByRole("row").filter({ hasText: text });

test("owner: categories and products, with validation and an image", async ({ browser }) => {
  test.setTimeout(400_000);
  const page = await signIn(browser, "owner");

  // --- Category: blank name refused, create, duplicate refused, rename ---
  await page.goto("/admin/categories/new");
  await page.getByLabel("Name").fill("   ");
  await page.getByRole("button", { name: /create|save|add/i }).click();
  await expect(fieldError(page, "Name is required")).toBeVisible();

  await page.getByLabel("Name").fill(CATEGORY);
  await page.getByRole("button", { name: /create|save|add/i }).click();
  await expect(page).toHaveURL(/\/admin\/categories$/);
  await expect(row(page, CATEGORY)).toBeVisible();

  await page.goto("/admin/categories/new");
  await page.getByLabel("Name").fill(CATEGORY.toUpperCase());
  await page.getByRole("button", { name: /create|save|add/i }).click();
  await expect(fieldError(page, "already exists")).toBeVisible();

  await page.goto("/admin/categories");
  await row(page, CATEGORY).getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Name").fill(`${CATEGORY}-renamed`);
  await page.getByRole("button", { name: /save/i }).click();
  await expect(page).toHaveURL(/\/admin\/categories$/);
  await expect(row(page, `${CATEGORY}-renamed`)).toBeVisible();

  // --- Product: bad prices refused, rupees stored as paisa ---
  await page.goto("/admin/products/new");
  await page.getByLabel("Name").fill(PRODUCT);
  await page.getByLabel("Category").selectOption({ label: `${CATEGORY}-renamed` });
  await page.getByLabel("Unit").fill("pcs");
  for (const bad of ["-5", "12.345", "abc"]) {
    await page.getByLabel("Retail price (Rs)").fill(bad);
    await page.getByRole("button", { name: /create|save|add/i }).click();
    await expect(fieldError(page, "Enter a price in rupees"), `price "${bad}"`).toBeVisible();
  }
  await page.getByLabel("Retail price (Rs)").fill("1,250.50");
  await page.getByRole("button", { name: /create|save|add/i }).click();
  await expect(page).toHaveURL(/\/admin\/products/);
  await expect(row(page, PRODUCT)).toContainText("1,250.50");
  const { data: saved } = await admin.from("products").select("id, retail_price_paisa").eq("name", PRODUCT).single();
  expect(Number(saved!.retail_price_paisa)).toBe(125050);
  const productId = saved!.id as string;

  // Same name again is refused.
  await page.goto("/admin/products/new");
  await page.getByLabel("Name").fill(PRODUCT);
  await page.getByLabel("Category").selectOption({ label: `${CATEGORY}-renamed` });
  await page.getByLabel("Unit").fill("pcs");
  await page.getByLabel("Retail price (Rs)").fill("10");
  await page.getByRole("button", { name: /create|save|add/i }).click();
  await expect(fieldError(page, "already exists")).toBeVisible();

  // --- Product edit: price and image ---
  await page.goto(`/admin/products/${productId}/edit`);
  await page.getByLabel("Retail price (Rs)").fill("99");
  await page.getByRole("button", { name: /save/i }).click();
  await expect(page).toHaveURL(/\/admin\/products/);
  const { data: edited } = await admin.from("products").select("retail_price_paisa").eq("id", productId).single();
  expect(Number(edited!.retail_price_paisa)).toBe(9900);

  await page.goto(`/admin/products/${productId}/edit`);
  await page.locator("#image").setInputFiles({ name: "tile.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Upload image" }).click();
  await expect(page.getByRole("button", { name: "Replace image" })).toBeVisible({ timeout: 30_000 });
  const { data: withImage } = await admin.from("products").select("image_path").eq("id", productId).single();
  expect(withImage!.image_path).toMatch(new RegExp(`^${productId}/`));

  // A wrong file type is refused in the browser.
  await page.locator("#image").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await page.getByRole("button", { name: "Replace image" }).click();
  await expect(page.getByRole("alert")).toBeVisible();

  await page.getByRole("button", { name: "Remove image" }).click();
  await expect(page.getByText("No image yet.")).toBeVisible({ timeout: 30_000 });

  // --- Deactivate and reactivate the product ---
  await page.goto("/admin/products");
  await row(page, PRODUCT).getByRole("button", { name: "Deactivate" }).click();
  await expect(row(page, PRODUCT)).toContainText("Deactivated");
  await row(page, PRODUCT).getByRole("button", { name: "Reactivate" }).click();
  await expect(row(page, PRODUCT)).toContainText("Active");
});

test("owner: branches and staff, with validation, and the new staff member can sign in", async ({ browser }) => {
  test.setTimeout(400_000);
  const page = await signIn(browser, "owner");

  // --- Branch: bad code refused, create, duplicate code refused, edit ---
  await page.goto("/admin/branches/new");
  await page.getByLabel("Name").fill(BRANCH);
  await page.getByLabel("Code").fill("a b");
  await page.getByRole("button", { name: /create|save|add/i }).click();
  await expect(fieldError(page, "2 to 8 letters or digits")).toBeVisible();

  await page.getByLabel("Code").fill(BRANCH_CODE);
  await page.getByRole("button", { name: /create|save|add/i }).click();
  await expect(page).toHaveURL(/\/admin\/branches$/);
  await expect(row(page, BRANCH)).toContainText(BRANCH_CODE);

  await page.goto("/admin/branches/new");
  await page.getByLabel("Name").fill(`${BRANCH}-2`);
  await page.getByLabel("Code").fill(BRANCH_CODE);
  await page.getByRole("button", { name: /create|save|add/i }).click();
  await expect(fieldError(page, "code already exists")).toBeVisible();

  await page.goto("/admin/branches");
  await row(page, BRANCH).getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Phone").fill("call me");
  await page.getByRole("button", { name: /save/i }).click();
  await expect(fieldError(page, "Enter a phone number")).toBeVisible();
  await page.getByLabel("Phone").fill("0300 1234567");
  await page.getByRole("button", { name: /save/i }).click();
  await expect(page).toHaveURL(/\/admin\/branches$/);
  await expect(row(page, BRANCH)).toContainText("0300 1234567");

  // --- Staff: rules refused, then a cashier is created ---
  await page.goto("/admin/staff/new");
  await page.getByLabel("Email").fill(STAFF_EMAIL);
  await page.getByLabel("Full name").fill(`${PREFIX}cashier`);
  await page.getByLabel("Initial password").fill("short");
  await page.getByLabel("Role").selectOption({ label: "Cashier" });
  await page.getByRole("button", { name: /create|save|add/i }).click();
  await expect(fieldError(page, "at least 8 characters")).toBeVisible();
  await expect(fieldError(page, "exactly one branch")).toBeVisible();

  await page.getByLabel("Initial password").fill(STAFF_PASSWORD);
  await page.getByRole("checkbox", { name: new RegExp(SHOP_NAME) }).check();
  await page.getByRole("button", { name: /create|save|add/i }).click();
  await expect(page).toHaveURL(/\/admin\/staff$/);
  await expect(row(page, STAFF_EMAIL)).toContainText("Cashier");

  // Same email again is refused.
  await page.goto("/admin/staff/new");
  await page.getByLabel("Email").fill(STAFF_EMAIL);
  await page.getByLabel("Full name").fill(`${PREFIX}cashier-2`);
  await page.getByLabel("Initial password").fill(STAFF_PASSWORD);
  await page.getByLabel("Role").selectOption({ label: "Cashier" });
  await page.getByRole("checkbox", { name: new RegExp(SHOP_NAME) }).check();
  await page.getByRole("button", { name: /create|save|add/i }).click();
  await expect(fieldError(page, "already exists")).toBeVisible();

  // --- The new cashier signs in and sees POS but not Products ---
  const cashier = await (await browser.newContext()).newPage();
  await cashier.goto("/admin/login");
  await cashier.getByLabel("Email").fill(STAFF_EMAIL);
  await cashier.getByLabel("Password").fill(STAFF_PASSWORD);
  await cashier.getByRole("button", { name: "Sign in" }).click();
  await expect(cashier).toHaveURL(/\/admin\/?$/, { timeout: 30_000 });
  await cashier.goto("/admin/products");
  await expect(cashier).toHaveURL(/\/admin\/not-allowed/);
});
