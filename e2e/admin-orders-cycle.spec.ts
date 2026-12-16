import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  adminClient,
  cleanupTestOrders,
  cleanupTestProducts,
  createTestProduct,
  seedBranchIds,
  SHOP_NAME,
} from "../tests/rls/helpers";
import { signIn } from "./helpers";

// QA-01 area F, by role. The owner's full cycles are in order-status.spec.ts and
// order-board.spec.ts; this spec covers what the other roles may and may not do:
// online staff run a pickup order to Completed and a delivery order to Dispatched
// but cannot cancel after Confirm; the branch manager cancels the Dispatched order
// with a reason (stock comes back) and cancels a Confirmed order; a bank-transfer
// order cannot be confirmed until a manager approves the slip; online staff can
// see a slip but not review it. Orders are placed through place_order as the
// website does. Everything it creates is removed.

const PREFIX = "rls-tmp-e2e-ord-";
const CUSTOMER = "rls-tmp-e2e-ord-";
const PHONE = "0300 7654321";
const ACTOR = "00000000-0000-0000-0000-000000000001";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const admin = adminClient();

async function cleanup() {
  await cleanupTestOrders(CUSTOMER);
  await cleanupTestProducts(PREFIX);
}
test.beforeAll(cleanup);
test.afterAll(cleanup);

let shop: string;
let product: string;

async function onHand() {
  const { data } = await admin.from("stock_movements").select("quantity").eq("branch_id", shop).eq("product_id", product);
  return (data ?? []).reduce((sum, r) => sum + Number(r.quantity), 0);
}

async function place(
  tag: string,
  fulfilment: "pickup" | "delivery",
  payment: "cod" | "bank_transfer" = "cod",
): Promise<{ id: string; number: string }> {
  const { data, error } = await admin.rpc("place_order", {
    p_customer: {
      name: `${CUSTOMER}${tag}`,
      phone: PHONE,
      fulfilment,
      payment_method: payment,
      ...(fulfilment === "pickup" ? { branch_id: shop } : { delivery_address: "House 1, Street 2, Lahore" }),
    },
    p_lines: [{ product_id: product, quantity: 2 }],
  });
  if (error) throw new Error(error.message);
  const row = (data as { order_id: string; order_number: string }[])[0]!;
  return { id: row.order_id, number: row.order_number };
}

async function move(page: Page, button: string, now: string) {
  await page.getByRole("button", { name: button, exact: true }).click();
  await expect(page.getByText(`Now: ${now}`)).toBeVisible({ timeout: 30_000 });
}

async function confirmDelivery(page: Page) {
  await page.getByRole("button", { name: "Confirm order" }).click();
  await page.getByLabel("Deduct stock from").selectOption({ label: SHOP_NAME });
  await page.getByRole("button", { name: "Confirm order" }).click();
  await expect(page.getByText("Now: Confirmed")).toBeVisible({ timeout: 30_000 });
}

test.beforeAll(async () => {
  ({ shop } = await seedBranchIds());
  product = await createTestProduct(PREFIX, "basin", true, 2000);
  const { error } = await admin
    .from("stock_movements")
    .insert({ branch_id: shop, product_id: product, type: "purchase", quantity: 20, created_by: ACTOR });
  if (error) throw new Error(error.message);
});

test.describe.configure({ mode: "serial" });

let dispatched: string;

test("online staff: pickup to Completed, delivery to Dispatched, no cancel after Confirm", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signIn(browser, "online");
  const start = await onHand();

  const pickup = await place("online-pickup", "pickup");
  await page.goto(`/admin/orders/${pickup.id}`);
  await expect(page.getByText("Now: Pending")).toBeVisible();
  await move(page, "Confirm order", "Confirmed");
  expect(await onHand()).toBe(start - 2);
  await expect(page.getByRole("button", { name: "Cancel order" })).toHaveCount(0);
  await move(page, "Start processing", "Processing");
  await move(page, "Mark ready", "Ready");
  await move(page, "Mark completed", "Completed");

  const delivery = await place("online-delivery", "delivery");
  dispatched = delivery.id;
  await page.goto(`/admin/orders/${delivery.id}`);
  await confirmDelivery(page);
  await move(page, "Start processing", "Processing");
  await move(page, "Mark ready", "Ready");
  await move(page, "Mark dispatched", "Dispatched");
  await expect(page.getByRole("button", { name: "Cancel order" })).toHaveCount(0);
  expect(await onHand()).toBe(start - 4);

  // Online staff may cancel a Pending order.
  const unwanted = await place("online-cancel", "pickup");
  await page.goto(`/admin/orders/${unwanted.id}`);
  await page.getByRole("button", { name: "Cancel order" }).click();
  await page.getByRole("button", { name: "Yes, cancel order" }).click();
  await expect(page.getByText("Now: Cancelled")).toBeVisible({ timeout: 30_000 });
  expect(await onHand()).toBe(start - 4);
});

test("manager: Dispatched cancel needs a reason and returns stock; Confirmed cancel returns stock", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signIn(browser, "manager");
  const start = await onHand();

  await page.goto(`/admin/orders/${dispatched}`);
  await expect(page.getByText("Now: Dispatched")).toBeVisible();
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByLabel("Reason (required)")).toHaveAttribute("required", "");
  await page.getByLabel("Reason (required)").fill(`${PREFIX}returned by courier`);
  await page.getByRole("button", { name: "Yes, cancel order" }).click();
  await expect(page.getByText("Now: Cancelled")).toBeVisible({ timeout: 30_000 });
  expect(await onHand()).toBe(start + 2);

  const confirmed = await place("manager-confirmed", "pickup");
  await page.goto(`/admin/orders/${confirmed.id}`);
  await move(page, "Confirm order", "Confirmed");
  expect(await onHand()).toBe(start);
  await page.getByRole("button", { name: "Cancel order" }).click();
  await page.getByRole("button", { name: "Yes, cancel order" }).click();
  await expect(page.getByText("Now: Cancelled")).toBeVisible({ timeout: 30_000 });
  expect(await onHand()).toBe(start + 2);
});

test("bank transfer: no Confirm before the slip is approved; online staff cannot review; manager approves", async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const order = await place("bank", "pickup", "bank_transfer");

  // --- No slip yet: Confirm is blocked for everyone ---
  const online = await signIn(browser, "online");
  await online.goto(`/admin/orders/${order.id}`);
  await expect(online.getByRole("button", { name: "Confirm order" })).toBeDisabled();

  // --- The customer uploads a slip (as the website does) ---
  const path = `${order.id}/${randomUUID()}.png`;
  const upload = await admin.storage.from("payment-slips").upload(path, PNG, { contentType: "image/png" });
  if (upload.error) throw new Error(upload.error.message);
  const { error } = await admin.rpc("submit_payment_proof", {
    p_number: order.number,
    p_phone: PHONE,
    p_path: path,
    p_content_type: "image/png",
    p_size: PNG.length,
  });
  if (error) throw new Error(error.message);

  // --- Online staff see the slip but have no review buttons, and still cannot confirm ---
  await online.goto(`/admin/orders/${order.id}`);
  await expect(online.getByRole("img", { name: "Payment slip" })).toBeVisible();
  await expect(online.getByRole("button", { name: "Approve slip" })).toHaveCount(0);
  await expect(online.getByRole("button", { name: "Confirm order" })).toBeDisabled();

  // --- The manager approves it, then Confirm works ---
  const manager = await signIn(browser, "manager");
  await manager.goto(`/admin/orders/${order.id}`);
  await manager.getByRole("button", { name: "Approve slip" }).click();
  await manager.getByRole("button", { name: /^(Yes, )?approve/i }).click();
  await expect(manager.getByRole("button", { name: "Confirm order" })).toBeEnabled({ timeout: 30_000 });
  const start = await onHand();
  await move(manager, "Confirm order", "Confirmed");
  expect(await onHand()).toBe(start - 2);
});

test("cashier cannot reach the orders at all", async ({ browser }) => {
  const page = await signIn(browser, "cashier");
  const order = await place("cashier", "pickup");
  await page.goto(`/admin/orders/${order.id}`);
  await expect(page).toHaveURL(/\/admin\/not-allowed/);
});
