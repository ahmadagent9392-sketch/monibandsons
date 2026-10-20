import { expect, test, type Browser, type Page } from "@playwright/test";
import { SEED_USERS } from "../scripts/seed-data";
import {
  adminClient,
  cleanupTestOrders,
  cleanupTestProducts,
  createTestProduct,
  seedBranchIds,
  SHOP_NAME,
} from "../tests/rls/helpers";

// Bank-transfer slip golden path (011): a visitor places a pickup order paid by
// bank transfer, uploads the slip on the confirmation screen (a renamed text file
// is refused first), the owner rejects it, the visitor uploads a second slip from
// the "Upload payment slip" page, the owner approves it and confirms the order,
// and the stock goes down. Runs on staging. Everything it creates is removed here.

const PREFIX = "rls-tmp-slip-e2e-";
const CUSTOMER = "rls-tmp-slip-e2e-";
// created_by is NOT NULL (default auth.uid()); the service role has no auth.uid().
const ACTOR = "00000000-0000-0000-0000-000000000001";
const PHONE = "0300 1234567";
const owner = SEED_USERS.find((u) => u.key === "owner")!;
const admin = adminClient();
// A real 1x1 PNG, so the browser can draw it.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function cleanup() {
  await cleanupTestOrders(CUSTOMER); // also removes the slip rows and files
  await cleanupTestProducts(PREFIX);
}

test.beforeAll(cleanup);
test.afterAll(cleanup);

/** Adds a product from its page. Retries until the page is hydrated: an earlier click does nothing. */
async function addToCart(page: Page, slug: string) {
  await page.goto(`/products/${slug}`);
  await expect(async () => {
    await page.getByLabel("Quantity").fill("1");
    await page.getByRole("button", { name: "Add to cart" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Added" })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
}

async function signInAsOwner(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/admin/login");
  await expect(async () => {
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel("Password").fill(process.env.RLS_TEST_PASSWORD ?? "");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 15_000 });
  }).toPass({ timeout: 90_000 });
  return page;
}

async function onHand(branch: string, product: string) {
  const { data, error } = await admin.from("stock_movements").select("quantity").eq("branch_id", branch).eq("product_id", product);
  if (error) throw new Error(error.message);
  return (data ?? []).reduce((sum, r) => sum + Number(r.quantity), 0);
}

test("slip upload, rejection, second upload, approval and confirm", async ({ page, browser }) => {
  const { shop } = await seedBranchIds();
  const pipe = await createTestProduct(PREFIX, "pipe", true, 1000);
  const { error: stockError } = await admin
    .from("stock_movements")
    .insert({ branch_id: shop, product_id: pipe, type: "purchase", quantity: 10, created_by: ACTOR });
  if (stockError) throw new Error(stockError.message);
  const { data: row } = await admin.from("products").select("slug").eq("id", pipe).single();

  // --- Place a pickup order paid by bank transfer ---
  await addToCart(page, row!.slug);
  await page.goto("/checkout");
  await page.getByLabel("Your name").fill(`${CUSTOMER}buyer`);
  await page.getByLabel("Phone").fill(PHONE);
  await page.getByLabel("Pickup from a shop").check();
  const shopOption = await page.locator("#branchId option", { hasText: SHOP_NAME }).first().textContent();
  await page.getByLabel("Shop to collect from").selectOption({ label: shopOption! });
  await page.getByLabel("Bank transfer").check();
  await page.getByRole("button", { name: "Place order" }).click();
  const confirmation = page.getByRole("status").filter({ hasText: "Thank you, your order was received." });
  await expect(confirmation).toBeVisible();
  const number = (await confirmation.locator("strong").textContent())!;

  const { data: order } = await admin.from("orders").select("id, payment_proof_status").eq("number", number).single();
  expect(order!.payment_proof_status).toBeNull();
  const slipFiles = async () => (await admin.storage.from("payment-slips").list(order!.id)).data!.length;

  // --- Upload on the confirmation screen: a renamed text file is refused, a PNG goes through ---
  await expect(page.getByLabel("Order number")).toHaveValue(number);
  await page.getByLabel("Payment slip").setInputFiles({ name: "slip.png", mimeType: "image/png", buffer: Buffer.from("<html>no</html>") });
  await page.getByRole("button", { name: "Upload slip" }).click();
  await expect(page.getByText("Please upload a JPEG, PNG, WebP or PDF file.")).toBeVisible();
  expect(await slipFiles()).toBe(0);

  await page.getByLabel("Payment slip").setInputFiles({ name: "slip.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Upload slip" }).click();
  await expect(page.getByText("Thank you. We have your payment slip.")).toBeVisible();
  expect(await slipFiles()).toBe(1);
  const { data: afterUpload } = await admin.from("orders").select("status, payment_proof_status").eq("id", order!.id).single();
  expect(afterUpload).toEqual({ status: "pending", payment_proof_status: "submitted" });

  // --- The owner sees it, cannot confirm yet, and rejects it ---
  const ownerPage = await signInAsOwner(browser);
  await ownerPage.goto(`/admin/orders/${order!.id}`);
  const main = ownerPage.locator("main:visible");
  await expect(ownerPage.getByRole("heading", { name: "Payment slip" })).toBeVisible();
  await expect(ownerPage.getByAltText("Payment slip")).toBeVisible();
  await expect(ownerPage.getByRole("button", { name: "Confirm order" })).toBeDisabled();
  await ownerPage.getByRole("button", { name: "Reject slip" }).click();
  await ownerPage.getByLabel("Reason (optional, staff only)").fill("Amount does not match");
  await ownerPage.getByRole("button", { name: "Yes, reject" }).click();
  await expect(main).toContainText("Rejected");
  await expect(ownerPage.getByRole("button", { name: "Confirm order" })).toBeDisabled();

  // --- A second slip from the "Upload payment slip" page (number + phone written differently) ---
  await page.goto("/payment-slip");
  await page.getByLabel("Order number").fill(number.toLowerCase());
  await page.getByLabel("Phone number you gave when ordering").fill("0300-1234567");
  await page.getByLabel("Payment slip").setInputFiles({ name: "slip2.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Upload slip" }).click();
  await expect(page.getByText("Thank you. We have your payment slip.")).toBeVisible();
  expect(await slipFiles()).toBe(2);

  // --- The owner approves it and confirms the order: stock goes down ---
  expect(await onHand(shop, pipe)).toBe(10);
  await ownerPage.reload();
  await expect(main).toContainText("Earlier slips (1)");
  await ownerPage.getByRole("button", { name: "Approve slip" }).click();
  await ownerPage.getByRole("button", { name: "Yes, approve" }).click();
  await expect(main).toContainText("Approved");
  const confirmButton = ownerPage.getByRole("button", { name: "Confirm order" });
  await expect(confirmButton).toBeEnabled();
  await confirmButton.click();
  await expect(main).toContainText("Confirmed");

  expect(await onHand(shop, pipe)).toBe(9);
  const { data: final } = await admin.from("orders").select("status, payment_proof_status").eq("id", order!.id).single();
  expect(final).toEqual({ status: "confirmed", payment_proof_status: "approved" });
  const { data: proofs } = await admin.from("payment_proofs").select("status, review_reason").eq("order_id", order!.id).order("created_at");
  expect(proofs).toEqual([
    { status: "rejected", review_reason: "Amount does not match" },
    { status: "approved", review_reason: null },
  ]);
  // Upload x2 and review x2 and the Confirm: 5 audit rows.
  const { data: audit } = await admin.from("audit_log").select("action").eq("entity_id", order!.id).order("id");
  expect(audit!.map((a) => a.action)).toEqual([
    "payment_proof_submit",
    "payment_proof_review",
    "payment_proof_submit",
    "payment_proof_review",
    "order_status_change",
  ]);
});
