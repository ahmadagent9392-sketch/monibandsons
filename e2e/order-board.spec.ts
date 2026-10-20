import { expect, test, type Browser, type Page } from "@playwright/test";
import { SEED_USERS } from "../scripts/seed-data";
import {
  adminClient,
  cleanupTestOrders,
  cleanupTestProducts,
  clientAs,
  createTestProduct,
  seedBranchIds,
} from "../tests/rls/helpers";

// Staff order board (012): a pickup cash-on-delivery order shows on the Pending
// tab with the menu badge, the owner confirms it on its page, then the row
// buttons on the board take it Processing -> Ready -> Completed. Runs on
// staging. The order is placed through place_order (as the website does) rather
// than the checkout page, so no real new-order email is sent whatever the mail
// settings are. Everything it creates is removed here.

const PREFIX = "rls-tmp-board-e2e-";
const CUSTOMER = "rls-tmp-board-e2e-";
// created_by is NOT NULL (default auth.uid()); the service role has no auth.uid().
const ACTOR = "00000000-0000-0000-0000-000000000001";
const PHONE = "0399 5550001";
const SEARCH = "03995550001";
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

test("pending tab and badge, confirm, then row buttons to Completed", async ({ browser }) => {
  const { shop } = await seedBranchIds();
  const product = await createTestProduct(PREFIX, "pipe", true, 1000);
  const { error: stockError } = await admin
    .from("stock_movements")
    .insert({ branch_id: shop, product_id: product, type: "purchase", quantity: 10, created_by: ACTOR });
  if (stockError) throw new Error(stockError.message);
  const onHand = async () => {
    const { data, error } = await admin.from("stock_movements").select("quantity").eq("branch_id", shop).eq("product_id", product);
    if (error) throw new Error(error.message);
    return (data ?? []).reduce((sum, row) => sum + Number(row.quantity), 0);
  };

  const anon = await clientAs("anon");
  const { data, error } = await anon.rpc("place_order", {
    p_customer: { name: `${CUSTOMER}buyer`, phone: PHONE, fulfilment: "pickup", payment_method: "cod", branch_id: shop },
    p_lines: [{ product_id: product, quantity: 1 }],
  });
  expect(error).toBeNull();
  const { order_id: orderId, order_number: number } = (data as { order_id: string; order_number: string }[])[0];
  const status = async () => (await admin.from("orders").select("status").eq("id", orderId).single()).data!.status;
  const row = (page: Page) => page.getByRole("row").filter({ hasText: number });

  const page = await signInAsOwner(browser);

  // --- Pending tab: the order is there, with a WhatsApp link and no row button; the menu has a badge ---
  await page.goto(`/admin/orders?q=${SEARCH}`);
  await expect(page.getByRole("link", { name: /^Pending\s*\(1\)$/ })).toBeVisible();
  await expect(row(page)).toBeVisible();
  await expect(row(page).getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/923995550001\?text=/);
  await expect(row(page).getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Online orders, \d+ new$/ })).toBeVisible();

  // --- Confirm on the order page (stock goes down) ---
  await row(page).getByRole("link", { name: number }).click();
  await page.getByRole("button", { name: "Confirm order" }).click();
  await expect(page.getByText("Now: Confirmed")).toBeVisible({ timeout: 30_000 });
  expect(await onHand()).toBe(9);

  // --- Row buttons on the board ---
  for (const [tab, button, next] of [
    ["confirmed", "Start processing", "processing"],
    ["processing", "Mark ready", "ready"],
    ["ready", "Mark completed", "completed"],
  ] as const) {
    await page.goto(`/admin/orders?status=${tab}&q=${SEARCH}`);
    await expect(row(page)).toBeVisible();
    await row(page).getByRole("button", { name: button }).click();
    await expect(row(page)).toHaveCount(0, { timeout: 30_000 });
    expect(await status()).toBe(next);
  }

  // --- Completed: listed, no more buttons, stock unchanged ---
  await page.goto(`/admin/orders?status=completed&q=${SEARCH}`);
  await expect(row(page)).toBeVisible();
  await expect(row(page).getByRole("button")).toHaveCount(0);
  expect(await onHand()).toBe(9);

  const { data: history } = await admin
    .from("order_status_history")
    .select("to_status, created_at")
    .eq("order_id", orderId)
    .order("created_at");
  expect((history ?? []).map((h) => h.to_status)).toEqual(["pending", "confirmed", "processing", "ready", "completed"]);
});
