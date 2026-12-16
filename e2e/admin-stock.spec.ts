import { expect, test, type Page } from "@playwright/test";
import {
  adminClient,
  cleanupTestProducts,
  createTestProduct,
  GODOWN_NAME,
  seedBranchIds,
  SHOP_NAME,
} from "../tests/rls/helpers";
import { signIn } from "./helpers";

// QA-01 area C: stock through the real pages. The branch manager receives stock,
// adjusts it (a reason is required and is written to the movement and the audit
// log), cannot take it below zero, and sets a minimum that turns the row Low and
// puts it on the low-stock report. The manager only sees the own branch; the
// cashier sees stock read-only. Everything it creates is removed.

const PREFIX = "rls-tmp-e2e-stock-";
const admin = adminClient();

test.beforeAll(() => cleanupTestProducts(PREFIX));
test.afterAll(() => cleanupTestProducts(PREFIX));

async function onHand(branchId: string, productId: string): Promise<number> {
  const { data, error } = await admin
    .from("stock_movements")
    .select("quantity")
    .eq("branch_id", branchId)
    .eq("product_id", productId);
  if (error) throw new Error(error.message);
  return (data ?? []).reduce((sum, r) => sum + Number(r.quantity), 0);
}

const fieldError = (page: Page, text: string | RegExp) => page.locator("p.text-destructive", { hasText: text });
const row = (page: Page, text: string) => page.getByRole("row").filter({ hasText: text });

test("manager: receive, adjust with a reason, no negative stock, minimum and low stock", async ({ browser }) => {
  test.setTimeout(400_000);
  const { shop } = await seedBranchIds();
  const productId = await createProduct();
  const { data: product } = await admin.from("products").select("name").eq("id", productId).single();
  const name = product!.name as string;
  const page = await signIn(browser, "manager");

  // --- Receive: zero refused, then 10 received ---
  await page.goto(`/admin/stock/receive?branch=${shop}`);
  await page.getByLabel("Product").first().selectOption({ label: `${name} (kg)` });
  await page.getByLabel("Quantity").first().fill("0");
  await page.getByRole("button", { name: "Receive stock" }).click();
  await expect(fieldError(page, "above zero")).toBeVisible();
  await page.getByLabel("Quantity").first().fill("10");
  await page.getByLabel("Reference (optional)").fill(`${PREFIX}bill-1`);
  await page.getByRole("button", { name: "Receive stock" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/stock\\?branch=${shop}`));
  await expect(row(page, name)).toContainText("10");
  expect(await onHand(shop, productId)).toBe(10);

  // --- Adjust: blank reason refused, then -3 with a reason ---
  await page.goto(`/admin/stock/adjust?branch=${shop}`);
  await page.getByLabel("Product").selectOption({ label: `${name} (kg)` });
  await page.getByLabel("Change in quantity").fill("-3");
  await page.getByLabel("Reason").fill("   ");
  await page.getByRole("button", { name: "Adjust stock" }).click();
  await expect(fieldError(page, "A reason is required")).toBeVisible();
  await page.getByLabel("Reason").fill(`${PREFIX}damaged`);
  await page.getByRole("button", { name: "Adjust stock" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/stock\\?branch=${shop}`));
  expect(await onHand(shop, productId)).toBe(7);

  const { data: audit } = await admin
    .from("audit_log")
    .select("action, new_values")
    .eq("entity_id", productId);
  expect(JSON.stringify(audit), "adjustment written to the audit log").toContain(`${PREFIX}damaged`);

  await page.goto(`/admin/stock/movements?branch=${shop}`);
  await expect(row(page, `${PREFIX}damaged`).first()).toBeVisible();
  await expect(row(page, `${PREFIX}bill-1`).first()).toBeVisible();

  // --- Below zero is refused and nothing changes ---
  await page.goto(`/admin/stock/adjust?branch=${shop}`);
  await page.getByLabel("Product").selectOption({ label: `${name} (kg)` });
  await page.getByLabel("Change in quantity").fill("-100");
  await page.getByLabel("Reason").fill(`${PREFIX}too-much`);
  await page.getByRole("button", { name: "Adjust stock" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  expect(await onHand(shop, productId)).toBe(7);

  // --- Minimum: bad value refused, 8 makes the row Low ---
  await page.goto(`/admin/stock/thresholds?branch=${shop}`);
  const minimum = page.getByLabel(`Minimum for ${name}`);
  await minimum.fill("abc");
  await row(page, name).getByRole("button", { name: "Save" }).click();
  await expect(row(page, name).getByRole("alert")).toBeVisible();
  await minimum.fill("8");
  await row(page, name).getByRole("button", { name: "Save" }).click();
  await expect(row(page, name).getByRole("button", { name: "Clear" })).toBeVisible();

  await page.goto(`/admin/stock?branch=${shop}&low=1`);
  await expect(row(page, name)).toContainText("Low");
  await page.goto("/admin/reports/low-stock");
  await expect(page.getByText(name).first()).toBeVisible();

  // --- Received back above the minimum: OK again ---
  await page.goto(`/admin/stock/receive?branch=${shop}`);
  await page.getByLabel("Product").first().selectOption({ label: `${name} (kg)` });
  await page.getByLabel("Quantity").first().fill("2.5");
  await page.getByRole("button", { name: "Receive stock" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/stock\\?branch=${shop}`));
  await expect(row(page, name)).toContainText("OK");
  expect(await onHand(shop, productId)).toBe(9.5);

  // --- The manager cannot open the godown, even by URL ---
  const { godown } = await seedBranchIds();
  await page.goto(`/admin/stock?branch=${godown}`);
  await expect(page.getByLabel("Branch")).not.toContainText(GODOWN_NAME);
  await expect(page.getByLabel("Branch")).toContainText(SHOP_NAME);
});

test("cashier: sees stock of the own branch, read-only", async ({ browser }) => {
  test.setTimeout(200_000);
  const { shop } = await seedBranchIds();
  const productId = await createProduct();
  await admin.from("stock_movements").insert({
    branch_id: shop,
    product_id: productId,
    type: "purchase",
    quantity: 4,
    created_by: "00000000-0000-0000-0000-000000000001",
  });
  const { data: product } = await admin.from("products").select("name").eq("id", productId).single();

  const page = await signIn(browser, "cashier");
  await page.goto(`/admin/stock?branch=${shop}`);
  await expect(row(page, product!.name as string)).toContainText("4");
  for (const link of ["Receive stock", "Adjust", "Minimums", "Movements"]) {
    await expect(page.getByRole("link", { name: new RegExp(link, "i") })).toHaveCount(0);
  }
});

function createProduct(): Promise<string> {
  return createTestProduct(PREFIX, "tile", true, 50000);
}
