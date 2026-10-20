import { expect, test, type Browser, type Page } from "@playwright/test";
import { SEED_USERS } from "../scripts/seed-data";
import {
  adminClient,
  cleanupTestOrders,
  cleanupTestProducts,
  clientAs,
  createTestProduct,
  seedBranchIds,
  SHOP_NAME,
} from "../tests/rls/helpers";

// Order status buttons (010): a delivery order is confirmed with a branch and
// taken to Completed, a pickup order goes Ready then Completed, a Dispatched
// order is cancelled with a reason, and stock is checked before and after.
// Runs on staging; the orders are placed through place_order as the website
// does it. Everything it creates is removed here.

const PREFIX = "rls-tmp-status-e2e-";
const CUSTOMER = "rls-tmp-status-e2e-";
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

/** Click a status button and wait until the page shows the new status. */
async function move(page: Page, button: string, now: string) {
  await page.getByRole("button", { name: button, exact: true }).click();
  await expect(page.getByText(`· ${now}`, { exact: false }).first()).toBeVisible({ timeout: 30_000 });
}

test("delivery to Completed, pickup to Completed, Dispatched cancel with a reason; stock follows", async ({ browser }) => {
  const { shop } = await seedBranchIds();
  const product = await createTestProduct(PREFIX, "pipe", true, 1000);
  const { error: stockError } = await admin
    .from("stock_movements")
    .insert({ branch_id: shop, product_id: product, type: "purchase", quantity: 10, created_by: ACTOR });
  if (stockError) throw new Error(stockError.message);
  const onHand = async () => {
    const { data, error } = await admin
      .from("stock_movements")
      .select("quantity")
      .eq("branch_id", shop)
      .eq("product_id", product);
    if (error) throw new Error(error.message);
    return (data ?? []).reduce((sum, row) => sum + Number(row.quantity), 0);
  };

  const anon = await clientAs("anon");
  const place = async (fulfilment: "pickup" | "delivery", tag: string) => {
    const { data, error } = await anon.rpc("place_order", {
      p_customer: {
        name: `${CUSTOMER}${tag}`,
        phone: "0300 1234567",
        fulfilment,
        payment_method: "cod",
        ...(fulfilment === "pickup" ? { branch_id: shop } : { delivery_address: "House 1, Street 2, Lahore" }),
      },
      p_lines: [{ product_id: product, quantity: 3 }],
    });
    expect(error).toBeNull();
    return (data as { order_id: string }[])[0].order_id;
  };

  const page = await signInAsOwner(browser);

  // --- Delivery: Pending -> Confirmed (branch) -> Processing -> Ready -> Dispatched -> Completed ---
  const delivery = await place("delivery", "delivery");
  await page.goto(`/admin/orders/${delivery}`);
  await expect(page.getByText("Now: Pending")).toBeVisible();
  expect(await onHand()).toBe(10);

  await page.getByRole("button", { name: "Confirm order" }).click();
  await page.getByLabel("Deduct stock from").selectOption({ label: SHOP_NAME });
  await page.getByRole("button", { name: "Confirm order" }).click();
  await expect(page.getByText("Now: Confirmed")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(`Fulfilled from ${SHOP_NAME}.`)).toBeVisible();
  expect(await onHand()).toBe(7);

  await move(page, "Start processing", "Processing");
  await move(page, "Mark ready", "Ready");
  await expect(page.getByRole("button", { name: "Mark completed" })).toHaveCount(0); // delivery goes Dispatched first
  await move(page, "Mark dispatched", "Dispatched");
  await move(page, "Mark completed", "Completed");
  await expect(page.getByRole("button", { name: /Cancel order|Confirm order/ })).toHaveCount(0);
  expect(await onHand()).toBe(7);

  // --- Pickup: Pending -> Confirmed -> Processing -> Ready -> Completed ---
  const pickup = await place("pickup", "pickup");
  await page.goto(`/admin/orders/${pickup}`);
  await move(page, "Confirm order", "Confirmed");
  expect(await onHand()).toBe(4);
  await move(page, "Start processing", "Processing");
  await move(page, "Mark ready", "Ready");
  await expect(page.getByRole("button", { name: "Mark dispatched" })).toHaveCount(0); // pickup is never dispatched
  await move(page, "Mark completed", "Completed");
  expect(await onHand()).toBe(4);

  // --- Dispatched delivery order cancelled with a reason: stock comes back ---
  const lost = await place("delivery", "lost");
  await page.goto(`/admin/orders/${lost}`);
  await page.getByRole("button", { name: "Confirm order" }).click();
  await page.getByLabel("Deduct stock from").selectOption({ label: SHOP_NAME });
  await page.getByRole("button", { name: "Confirm order" }).click();
  await expect(page.getByText("Now: Confirmed")).toBeVisible({ timeout: 30_000 });
  expect(await onHand()).toBe(1);
  await move(page, "Start processing", "Processing");
  await move(page, "Mark ready", "Ready");
  await move(page, "Mark dispatched", "Dispatched");

  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByLabel("Reason (required)")).toHaveAttribute("required", "");
  await page.getByLabel("Reason (required)").fill("lost in transit");
  await page.getByRole("button", { name: "Yes, cancel order" }).click();
  // The reason also sits in the textarea, so wait for the form to go before reading the history.
  await expect(page.getByRole("button", { name: "Yes, cancel order" })).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByRole("listitem").filter({ hasText: "lost in transit" })).toBeVisible();
  expect(await onHand()).toBe(4);

  // --- The database kept the trail: history, audit rows and the movements ---
  const { data: history } = await admin.from("order_status_history").select("to_status").eq("order_id", lost);
  expect((history ?? []).map((row) => row.to_status)).toEqual(
    expect.arrayContaining(["pending", "confirmed", "processing", "ready", "dispatched", "cancelled"]),
  );
  const { data: audit } = await admin
    .from("audit_log")
    .select("id")
    .eq("action", "order_status_change")
    .in("entity_id", [delivery, pickup, lost]);
  expect(audit).toHaveLength(5 + 4 + 5);
});
