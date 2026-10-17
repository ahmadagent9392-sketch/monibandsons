import { expect, test } from "@playwright/test";
import {
  adminClient,
  cleanupTestProducts,
  createTestProduct,
  seedBranchIds,
} from "../tests/rls/helpers";

// The public catalogue golden path (006): an anonymous visitor searches, opens a
// product and sees its price and availability, with no quantity anywhere. Runs on
// staging; the product, its stock and its category are created and removed here.

const PREFIX = "rls-tmp-pub-e2e-";
// created_by is NOT NULL (default auth.uid()); the service role has no auth.uid().
const ACTOR = "00000000-0000-0000-0000-000000000001";
const STOCK_QUANTITY = 7342; // an odd number that must never appear on the public pages

const admin = adminClient();

let productName: string;
let productSlug: string;

test.beforeAll(async () => {
  await cleanupTestProducts(PREFIX); // leftovers of a crashed run
  const { shop } = await seedBranchIds();

  const productId = await createTestProduct(PREFIX, "golden", true, 12550); // Rs 125.50
  const { data, error } = await admin
    .from("products")
    .update({ description: "A product made by the public catalogue test." })
    .eq("id", productId)
    .select("name, slug")
    .single();
  if (error) throw new Error(error.message);
  productName = data.name;
  productSlug = data.slug;

  const stock = await admin.from("stock_movements").insert({
    branch_id: shop,
    product_id: productId,
    type: "purchase",
    quantity: STOCK_QUANTITY,
    created_by: ACTOR,
  });
  if (stock.error) throw new Error(stock.error.message);
});

test.afterAll(async () => {
  await cleanupTestProducts(PREFIX);
});

test("a visitor searches, opens a product and sees its price and availability", async ({ page }) => {
  await page.goto("/products");
  // Wait for hydration so the first interaction is not lost.
  await page.waitForLoadState("networkidle");

  // Search from the header box.
  await page.locator('header input[name="q"]').fill(productName);
  await page.locator('header button[type="submit"]').click();
  await page.waitForURL(/\/products\?q=/);

  const card = page.locator("main ul > li", { hasText: productName });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("Rs 125.50");
  await expect(card).toContainText("In stock");

  // Open the product page.
  await card.getByRole("link").click();
  await page.waitForURL(new RegExp(`/products/${productSlug}$`));

  await expect(page.getByRole("heading", { level: 1, name: productName })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Rs 125.50");
  await expect(page.getByRole("main")).toContainText("In stock");
  await expect(page.getByRole("main")).toContainText("A product made by the public catalogue test.");
  await expect(page).toHaveTitle(`${productName} | Munzir and Sons`);

  // Structured data for search engines carries the price and availability.
  const jsonLd = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').first().textContent()) ?? "{}",
  );
  expect(jsonLd.offers).toMatchObject({
    priceCurrency: "PKR",
    price: "125.50",
    availability: "https://schema.org/InStock",
  });

  // The stock quantity is never sent to the browser.
  expect(await page.content()).not.toContain(String(STOCK_QUANTITY));
});

test("an unknown product shows the not-found page", async ({ page }) => {
  await page.goto("/products/this-product-does-not-exist");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
