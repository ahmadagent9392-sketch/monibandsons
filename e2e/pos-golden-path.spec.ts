import { expect, test } from "@playwright/test";
import { SEED_BRANCHES, SEED_USERS } from "../scripts/seed-data";
import {
  adminClient,
  cleanupTestProducts,
  createTestProduct,
  seedBranchIds,
} from "../tests/rls/helpers";

// The POS golden path (004): a cashier signs in, sells one item, and sees the
// invoice, the 80 mm receipt and the A4 PDF. Runs on staging as the seeded
// cashier; the product, its stock and the invoice are created and removed here.

const PREFIX = "rls-tmp-e2e-";
const SHOP_CODE = SEED_BRANCHES[0].code;
// created_by is NOT NULL (default auth.uid()); the service role has no auth.uid().
const ACTOR = "00000000-0000-0000-0000-000000000001";

const cashier = SEED_USERS.find((u) => u.key === "cashier")!;
const admin = adminClient();

let shop: string;
let productId: string;
let productName: string;

test.beforeAll(async () => {
  ({ shop } = await seedBranchIds());
  await cleanupTestProducts(PREFIX); // leftovers of a crashed run
  await admin.from("invoice_counters").delete().eq("branch_id", shop);

  productId = await createTestProduct(PREFIX, "golden", true, 1500); // Rs 15.00
  const { data, error } = await admin.from("products").select("name").eq("id", productId).single();
  if (error) throw new Error(error.message);
  productName = data.name;

  const stock = await admin
    .from("stock_movements")
    .insert({ branch_id: shop, product_id: productId, type: "purchase", quantity: 10, created_by: ACTOR });
  if (stock.error) throw new Error(stock.error.message);
});

test.afterAll(async () => {
  await cleanupTestProducts(PREFIX);
  await admin.from("invoice_counters").delete().eq("branch_id", shop);
});

const onHand = async () => {
  const { data } = await admin
    .from("stock_movements")
    .select("quantity")
    .eq("branch_id", shop)
    .eq("product_id", productId);
  return (data ?? []).reduce((sum, r) => sum + Number(r.quantity), 0);
};

test("a cashier sells one item and gets the invoice, receipt and PDF", async ({ page }) => {
  // Sign in as the seeded cashier.
  await page.goto("/admin/login");
  // Wait for hydration: typing or clicking before React attaches loses the input.
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email").fill(cashier.email);
  await page.getByLabel("Password").fill(process.env.RLS_TEST_PASSWORD ?? "");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin\/?$/);

  // Open the POS and add the product.
  await page.goto("/admin/pos");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "POS billing" })).toBeVisible();
  await expect(page.getByLabel("Discount (Rs, optional)")).toHaveCount(0); // cashiers cannot discount

  await page.getByLabel("Add a product").fill(productName);
  await page.getByRole("button", { name: new RegExp(productName) }).click();
  await page.getByLabel(`Quantity of ${productName}`).fill("2");

  // 2 x Rs 15.00 = Rs 30.00; Rs 100 cash gives Rs 70.00 change.
  await page.getByLabel("Cash received (Rs)").fill("100");
  await expect(page.getByText("Rs 30.00")).toBeVisible();
  await expect(page.getByText("Change: Rs 70.00")).toBeVisible();

  await page.getByRole("button", { name: "Complete sale" }).click();

  // The invoice page: first invoice of the year for the shop.
  await expect(page).toHaveURL(/\/admin\/pos\/invoices\/[0-9a-f-]{36}$/);
  const number = new RegExp(`^${SHOP_CODE}-\\d{4}-000001$`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(number);
  await expect(page.getByText("Rs 30.00")).toBeVisible();
  expect(await onHand()).toBe(8);

  // The 80 mm receipt.
  await page.getByRole("link", { name: "Print receipt" }).click();
  await expect(page).toHaveURL(/\/receipt$/);
  const receipt = page.getByRole("article");
  await expect(receipt).toContainText("Munzir and Sons");
  await expect(receipt).toContainText("TOTAL (Rs)");
  await expect(receipt).toContainText("30.00");
  await expect(receipt).toContainText("Change");
  await expect(receipt).toContainText("70.00");

  // The A4 PDF, fetched with the signed-in session.
  const pdfUrl = page.url().replace(/\/receipt$/, "/pdf");
  const response = await page.request.get(pdfUrl);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("application/pdf");
  expect(response.headers()["content-disposition"]).toContain(".pdf");
  expect((await response.body()).subarray(0, 5).toString("latin1")).toBe("%PDF-");
});
