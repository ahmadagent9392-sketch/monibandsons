import { expect, test } from "@playwright/test";
import {
  adminClient,
  cleanupTestOrders,
  cleanupTestProducts,
  clientAs,
  createTestProduct,
  seedBranchIds,
} from "../tests/rls/helpers";

// Customer order tracking (013): a customer finds a pickup order by number +
// phone, sees the timeline grow when staff confirm it, gets the same message for
// a wrong phone, is pointed to the slip page for an unpaid bank-transfer order,
// and the phone never reaches the address bar. Runs on staging. Orders are placed
// through place_order, so no real new-order email is sent. Everything it creates
// is removed here.

const PREFIX = "rls-tmp-track-e2e-";
const CUSTOMER = "rls-tmp-track-e2e-";
// created_by is NOT NULL (default auth.uid()); the service role has no auth.uid().
const ACTOR = "00000000-0000-0000-0000-000000000001";
const PHONE = "0399 5550002";
const admin = adminClient();

async function cleanup() {
  await cleanupTestOrders(CUSTOMER);
  await cleanupTestProducts(PREFIX);
}

test.beforeAll(cleanup);
test.afterAll(cleanup);

test("find an order by number and phone, follow it, wrong phone, slip link", async ({ page }) => {
  const { shop } = await seedBranchIds();
  const product = await createTestProduct(PREFIX, "pipe", true, 1500);
  const { error: stockError } = await admin
    .from("stock_movements")
    .insert({ branch_id: shop, product_id: product, type: "purchase", quantity: 10, created_by: ACTOR });
  if (stockError) throw new Error(stockError.message);

  const anon = await clientAs("anon");
  const place = async (payment: "cod" | "bank_transfer", name: string) => {
    const { data, error } = await anon.rpc("place_order", {
      p_customer: { name: `${CUSTOMER}${name}`, phone: PHONE, fulfilment: "pickup", payment_method: payment, branch_id: shop },
      p_lines: [{ product_id: product, quantity: 2 }],
    });
    expect(error).toBeNull();
    return (data as { order_id: string; order_number: string }[])[0];
  };
  const cod = await place("cod", "cod");
  const bank = await place("bank_transfer", "bank");

  const form = async (number: string, phone: string) => {
    await expect(async () => {
      await page.getByLabel("Order number").fill(number);
      await page.getByLabel("Phone number you gave when ordering").fill(phone);
      await page.getByRole("button", { name: "Track order" }).click();
      await expect(page.getByRole("button", { name: "Track order" })).toBeEnabled({ timeout: 15_000 });
    }).toPass({ timeout: 60_000 });
  };

  // --- The page looks like the website, is not indexed, and the footer links to it ---
  await page.goto("/");
  await page.getByRole("link", { name: "Track your order" }).click();
  await expect(page).toHaveURL(/\/track$/);
  await expect(page.getByRole("heading", { name: "Track your order" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Products" }).first()).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  // --- The confirmation link fills in the number only ---
  await page.goto(`/track?number=${cod.order_number.toLowerCase()}`);
  await expect(page.getByLabel("Order number")).toHaveValue(cod.order_number);
  await expect(page.getByLabel("Phone number you gave when ordering")).toHaveValue("");

  // --- Right number, phone written another way: found, Pending ---
  await form(cod.order_number, "0399-5550002");
  const result = page.getByRole("region", { name: "Your order" });
  await expect(result.getByText("Pending", { exact: true }).first()).toBeVisible();
  await expect(result.getByText("We have your order and will call you to confirm it.")).toBeVisible();
  await expect(result.getByText(/× 2/)).toBeVisible();
  await expect(result.getByText("Rs 30.00").first()).toBeVisible();
  await expect(result.getByText("Cash on delivery")).toBeVisible();
  // The phone was posted, not put in the address, and nothing about the customer shows.
  expect(page.url()).not.toContain("5550002");
  // (the product name shares the test prefix, so look for the full customer name)
  expect(await page.content()).not.toContain(`${CUSTOMER}cod`);
  await expect(page.getByRole("link", { name: "Upload your payment slip" })).toHaveCount(0);

  // --- Staff confirm it: the timeline grows ---
  const owner = await clientAs("owner");
  const { error: confirmError } = await owner.rpc("change_order_status", {
    p_order_id: cod.order_id,
    p_to: "confirmed",
    p_reason: null,
    p_branch_id: null,
  });
  expect(confirmError).toBeNull();
  await form(cod.order_number, PHONE);
  await expect(result.getByText("Your order is confirmed. We will start getting it ready.")).toBeVisible();
  await expect(result.getByRole("listitem").filter({ hasText: "Pending" })).toBeVisible();
  await expect(result.getByRole("listitem").filter({ hasText: "Confirmed" })).toBeVisible();

  // --- A wrong phone and an unknown number give the same message and no result ---
  for (const [number, phone] of [
    [cod.order_number, "0300 0000000"],
    ["WEB-0000-000000", PHONE],
  ]) {
    await form(number, phone);
    await expect(page.getByText(/could not find an order with that number and phone number/)).toBeVisible();
    await expect(result).toHaveCount(0);
  }

  // --- An unpaid bank-transfer order points to the slip page ---
  await form(bank.order_number, PHONE);
  await expect(result.getByText("We have not received your payment slip yet.")).toBeVisible();
  await result.getByRole("link", { name: "Upload your payment slip" }).click();
  await expect(page).toHaveURL(/\/payment-slip$/);
});
