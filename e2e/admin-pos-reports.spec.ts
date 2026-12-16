import { expect, test, type Page } from "@playwright/test";
import { SEED_BRANCHES } from "../scripts/seed-data";
import {
  adminClient,
  cleanupTestProducts,
  clientAs,
  createTestProduct,
  seedBranchIds,
  SHOP_NAME,
} from "../tests/rls/helpers";
import { signIn } from "./helpers";

// QA-01 areas D and E: sales at the POS by each role, then the reports and the
// dashboard. The cashier sells without a discount box; the manager gives a
// discount (refused above the subtotal); the owner cannot sell more than is in
// stock. Invoices cannot be changed afterwards. The daily, monthly and branch
// reports and the dashboard must each move by exactly the two sales made here
// (other sales on staging today do not matter: before/after is compared).
// Everything it creates is removed.

const PREFIX = "rls-tmp-e2e-pos-";
const SHOP_CODE = SEED_BRANCHES[0].code;
const ACTOR = "00000000-0000-0000-0000-000000000001";
const admin = adminClient();

test.describe.configure({ mode: "serial" });
test.beforeAll(() => cleanupTestProducts(PREFIX));
test.afterAll(() => cleanupTestProducts(PREFIX));

const todayKarachi = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
const rupees = (text: string) => Math.round(Number(text.replace(/[^0-9.]/g, "")) * 100);

type Figures = { invoices: number; subtotal: number; discount: number; total: number };

async function cells(page: Page, row: ReturnType<Page["locator"]>): Promise<Figures> {
  await expect(row).toBeVisible();
  const texts = await row.locator("td").allInnerTexts();
  const [, invoices, subtotal, discount, total] = texts;
  return { invoices: Number(invoices), subtotal: rupees(subtotal!), discount: rupees(discount!), total: rupees(total!) };
}

/** The manager's view of today's sales in the daily, monthly and branch reports, and the dashboard count. */
async function readReports(page: Page) {
  const today = todayKarachi();
  await page.goto(`/admin/reports/daily?from=${today}&to=${today}`);
  const daily = await cells(page, page.locator("tfoot tr"));
  await page.goto(`/admin/reports/monthly?year=${today.slice(0, 4)}`);
  const monthly = await cells(page, page.locator("tfoot tr"));
  await page.goto(`/admin/reports/branches?from=${today}&to=${today}`);
  const branch = await cells(page, page.locator("tbody tr").filter({ hasText: SHOP_NAME }));
  await page.goto("/admin");
  const hint = page.getByText(/^from \d+ invoices?$/);
  await expect(hint).toBeVisible({ timeout: 30_000 });
  const dashboardInvoices = Number((await hint.innerText()).replace(/\D/g, ""));
  return { daily, monthly, branch, dashboardInvoices };
}

async function addToCart(page: Page, name: string, quantity: string) {
  await page.getByLabel("Add a product").fill(name);
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await page.getByLabel(`Quantity of ${name}`).fill(quantity);
}

let shop: string;
let productId: string;
let name: string;
let before: Awaited<ReturnType<typeof readReports>>;
const invoiceIds: string[] = [];

const onHand = async () => {
  const { data } = await admin.from("stock_movements").select("quantity").eq("branch_id", shop).eq("product_id", productId);
  return (data ?? []).reduce((sum, r) => sum + Number(r.quantity), 0);
};

test("setup: product with 10 in stock, reports read before the sales", async ({ browser }) => {
  test.setTimeout(300_000);
  ({ shop } = await seedBranchIds());
  productId = await createTestProduct(PREFIX, "tap", true, 1500); // Rs 15.00
  const { data } = await admin.from("products").select("name").eq("id", productId).single();
  name = data!.name as string;
  const { error } = await admin
    .from("stock_movements")
    .insert({ branch_id: shop, product_id: productId, type: "purchase", quantity: 10, created_by: ACTOR });
  if (error) throw new Error(error.message);

  const page = await signIn(browser, "manager");
  before = await readReports(page);
});

test("cashier: no discount box, sale of 2 x Rs 15, invoice number, stock drops", async ({ browser }) => {
  test.setTimeout(200_000);
  const page = await signIn(browser, "cashier");
  await page.goto("/admin/pos");
  await expect(page.getByLabel("Discount (Rs, optional)")).toHaveCount(0);
  await addToCart(page, name, "2");
  await page.getByLabel("Cash received (Rs)").fill("20");
  await expect(page.getByText("The cash is less than the total.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Complete sale" })).toBeDisabled();
  await page.getByLabel("Cash received (Rs)").fill("50");
  await expect(page.getByText("Change: Rs 20.00")).toBeVisible();
  await page.getByRole("button", { name: "Complete sale" }).click();

  await expect(page).toHaveURL(/\/admin\/pos\/invoices\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(new RegExp(`^${SHOP_CODE}-\\d{4}-\\d{6}$`));
  invoiceIds.push(page.url().split("/").pop()!);
  expect(await onHand()).toBe(8);

  // It shows in the invoice list.
  const number = await page.getByRole("heading", { level: 1 }).innerText();
  await page.goto("/admin/pos/invoices");
  await expect(page.getByText(number)).toBeVisible();
});

test("manager: discount above the subtotal refused, Rs 5 off accepted", async ({ browser }) => {
  test.setTimeout(200_000);
  const page = await signIn(browser, "manager");
  await page.goto("/admin/pos");
  await addToCart(page, name, "3"); // Rs 45.00
  await page.getByLabel("Discount (Rs, optional)").fill("50");
  await page.getByLabel("Cash received (Rs)").fill("100");
  await expect(page.getByText("The discount is more than the subtotal.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Complete sale" })).toBeDisabled();

  await page.getByLabel("Discount (Rs, optional)").fill("5");
  await page.getByLabel("Cash received (Rs)").fill("40");
  await expect(page.getByText("Rs 40.00")).toBeVisible();
  await page.getByRole("button", { name: "Complete sale" }).click();

  await expect(page).toHaveURL(/\/admin\/pos\/invoices\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop()!;
  invoiceIds.push(id);
  const { data: invoice } = await admin
    .from("invoices")
    .select("subtotal_paisa, discount_paisa, total_paisa")
    .eq("id", id)
    .single();
  expect(invoice).toMatchObject({ subtotal_paisa: 4500, discount_paisa: 500, total_paisa: 4000 });
  expect(await onHand()).toBe(5);

  // Receipt and A4 PDF.
  await page.goto(`/admin/pos/invoices/${id}/receipt`);
  await expect(page.getByRole("article")).toContainText("40.00");
  const pdf = await page.request.get(`/admin/pos/invoices/${id}/pdf`);
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).subarray(0, 5).toString("latin1")).toBe("%PDF-");
});

test("owner: cannot sell more than is in stock", async ({ browser }) => {
  test.setTimeout(200_000);
  const page = await signIn(browser, "owner");
  await page.goto("/admin/pos");
  await page.getByLabel("Branch").selectOption({ label: SHOP_NAME });
  await addToCart(page, name, "6"); // only 5 left
  await page.getByLabel("Cash received (Rs)").fill("1000");
  await page.getByRole("button", { name: "Complete sale" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/pos$/);
  expect(await onHand()).toBe(5);
});

test("invoices cannot be changed or deleted by any staff", async () => {
  for (const actor of ["owner", "manager", "cashier"] as const) {
    const client = await clientAs(actor);
    await client.from("invoices").update({ total_paisa: 1 }).eq("id", invoiceIds[1]!);
    await client.from("invoices").delete().eq("id", invoiceIds[1]!);
    await client.from("invoice_items").update({ quantity: 99 }).eq("invoice_id", invoiceIds[1]!);
  }
  const { data } = await admin.from("invoices").select("total_paisa").eq("id", invoiceIds[1]!).single();
  expect(data?.total_paisa).toBe(4000);
  const { data: items } = await admin.from("invoice_items").select("quantity").eq("invoice_id", invoiceIds[1]!);
  expect(items?.map((i) => Number(i.quantity))).toEqual([3]);
});

test("reports and dashboard move by exactly the two sales", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signIn(browser, "manager");
  const after = await readReports(page);
  const sold: Figures = { invoices: 2, subtotal: 3000 + 4500, discount: 500, total: 3000 + 4000 };
  for (const report of ["daily", "monthly", "branch"] as const) {
    expect(
      {
        invoices: after[report].invoices - before[report].invoices,
        subtotal: after[report].subtotal - before[report].subtotal,
        discount: after[report].discount - before[report].discount,
        total: after[report].total - before[report].total,
      },
      `${report} report`,
    ).toEqual(sold);
  }
  expect(after.dashboardInvoices - before.dashboardInvoices, "dashboard invoice count").toBe(2);

  // The stock report shows what is left.
  await page.goto(`/admin/reports/stock?branch=${shop}`);
  await expect(page.getByRole("row").filter({ hasText: name })).toContainText("5");
});
