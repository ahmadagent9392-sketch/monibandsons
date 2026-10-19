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

// The online order golden path (009): a visitor fills a cart and places a COD
// pickup order and a bank-transfer delivery order; both arrive as Pending and
// the owner sees them in /admin/orders. Runs on staging. Everything it creates
// is removed here (order numbers used are not reused, by design).

const PREFIX = "rls-tmp-orders-e2e-";
const CUSTOMER = "rls-tmp-order-e2e-";
// created_by is NOT NULL (default auth.uid()); the service role has no auth.uid().
const ACTOR = "00000000-0000-0000-0000-000000000001";
const owner = SEED_USERS.find((u) => u.key === "owner")!;
const admin = adminClient();

async function cleanup() {
  await cleanupTestOrders(CUSTOMER);
  await cleanupTestProducts(PREFIX);
}

test.beforeAll(cleanup);
test.afterAll(cleanup);

/** Adds a product from its page. Retries until the page is hydrated: an earlier click does nothing. */
async function addToCart(page: Page, slug: string, quantity: string) {
  await page.goto(`/products/${slug}`);
  await expect(async () => {
    await page.getByLabel("Quantity").fill(quantity);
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

test("a visitor places a pickup and a delivery order; the owner sees both as Pending", async ({ page, browser }) => {
  const { shop } = await seedBranchIds();
  const pipe = await createTestProduct(PREFIX, "pipe", true, 1000);
  const tap = await createTestProduct(PREFIX, "tap", true, 500);
  const { error: stockError } = await admin.from("stock_movements").insert([
    { branch_id: shop, product_id: pipe, type: "purchase", quantity: 10, created_by: ACTOR },
    { branch_id: shop, product_id: tap, type: "purchase", quantity: 10, created_by: ACTOR },
  ]);
  if (stockError) throw new Error(stockError.message);
  const { data: rows } = await admin.from("products").select("id, slug, name").in("id", [pipe, tap]);
  const product = (id: string) => rows!.find((r) => r.id === id)! as { slug: string; name: string };

  const cartLink = page.getByRole("link", { name: /^Cart/ });
  const confirmation = page.getByRole("status").filter({ hasText: "Thank you, your order was received." });

  // --- Cart ---
  await addToCart(page, product(pipe).slug, "2");
  await addToCart(page, product(tap).slug, "1");
  await expect(cartLink).toHaveAttribute("aria-label", "Cart, 3 items");
  await page.goto("/cart");
  await expect(page.getByText("Total: Rs 25.00")).toBeVisible();
  await page.getByRole("link", { name: "Checkout" }).click();

  // --- COD pickup ---
  await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();
  await page.getByLabel("Your name").fill(`${CUSTOMER}pickup`);
  await page.getByLabel("Phone").fill("0300 1234567");
  await page.getByLabel("Pickup from a shop").check();
  const shopOption = await page.locator("#branchId option", { hasText: SHOP_NAME }).first().textContent();
  await page.getByLabel("Shop to collect from").selectOption({ label: shopOption! });
  await page.getByLabel("Cash on delivery").check();
  await page.getByRole("button", { name: "Place order" }).click();

  await expect(confirmation).toBeVisible();
  const pickupNumber = (await confirmation.locator("strong").textContent())!;
  expect(pickupNumber).toMatch(/^WEB-\d{4}-\d{6}$/);
  await expect(confirmation).toContainText("Total: Rs 25.00");
  await expect(confirmation).toContainText(`Pickup from ${SHOP_NAME}.`);
  await expect(cartLink).toHaveAttribute("aria-label", "Cart");

  // --- Bank-transfer delivery ---
  await addToCart(page, product(tap).slug, "3");
  await page.goto("/checkout");
  await page.getByLabel("Your name").fill(`${CUSTOMER}delivery`);
  await page.getByLabel("Phone").fill("0321 7654321");
  await page.getByLabel("Delivery", { exact: true }).check();
  await page.getByLabel("Delivery address").fill("House 5, Street 9\nLahore");
  await page.getByLabel("Bank transfer").check();
  await page.getByRole("button", { name: "Place order" }).click();

  await expect(confirmation).toBeVisible();
  const deliveryNumber = (await confirmation.locator("strong").textContent())!;
  await expect(confirmation).toContainText("Total: Rs 15.00");
  await expect(confirmation).toContainText("Please pay by bank transfer to:");

  // --- Stored as Pending, with database prices ---
  const { data: orders } = await admin
    .from("orders")
    .select("number, status, fulfilment, payment_method, branch_id, delivery_address, total_paisa, order_items(quantity)")
    .like("customer_name", `${CUSTOMER}%`)
    .order("created_at");
  expect(orders).toEqual([
    expect.objectContaining({
      number: pickupNumber,
      status: "pending",
      fulfilment: "pickup",
      payment_method: "cod",
      branch_id: shop,
      delivery_address: null,
      total_paisa: 2500,
    }),
    expect.objectContaining({
      number: deliveryNumber,
      status: "pending",
      fulfilment: "delivery",
      payment_method: "bank_transfer",
      branch_id: null,
      delivery_address: "House 5, Street 9\nLahore",
      total_paisa: 1500,
    }),
  ]);

  // --- The owner sees both ---
  const ownerPage = await signInAsOwner(browser);
  await ownerPage.goto("/admin/orders");
  for (const number of [pickupNumber, deliveryNumber]) {
    const row = ownerPage.locator("tr", { hasText: number });
    await expect(row).toContainText("Pending");
  }
  await expect(ownerPage.locator("tr", { hasText: pickupNumber })).toContainText(`Pickup: ${SHOP_NAME}`);
  await expect(ownerPage.locator("tr", { hasText: deliveryNumber })).toContainText("Bank transfer");

  // Next 16 keeps the list page mounted but hidden after the click: use the visible one.
  await ownerPage.getByRole("link", { name: deliveryNumber }).click();
  await expect(ownerPage.getByRole("heading", { name: deliveryNumber })).toBeVisible();
  await expect(ownerPage.locator("main:visible")).toContainText("House 5, Street 9");
  await expect(ownerPage.locator("main:visible")).toContainText(product(tap).name);
  await expect(ownerPage.locator("main:visible")).toContainText("Placed as Pending");
  await ownerPage.context().close();
});
