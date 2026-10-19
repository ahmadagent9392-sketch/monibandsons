import { expect, test, type Browser, type Page } from "@playwright/test";
import { SEED_USERS } from "../scripts/seed-data";
import { adminClient, cleanupTestProducts, createTestProduct } from "../tests/rls/helpers";

// The website content golden path (008): the owner adds a banner with a picture
// and features a product in /admin/site; an anonymous visitor sees both on the
// home page; the owner removes them again and the home page follows at once.
// Runs on staging as the seeded owner. Everything it creates is removed here.
//
// Rows written straight into the database do not refresh the cached home page
// (008 P7: only saves in /admin/site do), so the cleanup ends with one admin save.

const PREFIX = "rls-tmp-site-e2e-";
const BUCKET = "site-images";
const owner = SEED_USERS.find((u) => u.key === "owner")!;
const admin = adminClient();

// Next 16 keeps an earlier page mounted but hidden after a navigation; only use
// the visible copy of a field.
const visible = (page: Page, selector: string) => page.locator(`${selector}:visible`);

async function signInAsOwner(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/admin/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Password").fill(process.env.RLS_TEST_PASSWORD ?? "");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin\/?$/);
  return page;
}

async function bannerFiles(id: string): Promise<string[]> {
  const { data } = await admin.storage.from(BUCKET).list(`banners/${id}`);
  return (data ?? []).map((o) => `banners/${id}/${o.name}`);
}

async function removeRows() {
  const { data } = await admin.from("site_banners").select("id").like("title", `${PREFIX}%`);
  for (const { id } of data ?? []) {
    const paths = await bannerFiles(id);
    if (paths.length > 0) await admin.storage.from(BUCKET).remove(paths);
  }
  await admin.from("site_banners").delete().like("title", `${PREFIX}%`);
  await cleanupTestProducts(PREFIX); // featured rows go with their products
}

/** Remove everything, then make one admin save so the home page forgets it. */
async function cleanUpAndRefreshHome(browser: Browser) {
  await removeRows();
  const id = crypto.randomUUID();
  const title = `${PREFIX}refresh`;
  await admin.from("site_banners").insert({
    id,
    title,
    image_path: `banners/${id}/00000000-0000-4000-8000-000000000000.png`,
    is_active: false,
  });
  const page = await signInAsOwner(browser);
  await page.goto("/admin/site");
  const row = page.locator("tr", { hasText: title });
  await row.getByRole("button", { name: "Switch on" }).click();
  await expect(row.getByRole("button", { name: "Switch off" })).toBeVisible();
  await row.getByRole("button", { name: "Switch off" }).click();
  await expect(row.getByRole("button", { name: "Switch on" })).toBeVisible();
  await page.context().close();
  await removeRows();
}

test.beforeAll(async ({ browser }) => cleanUpAndRefreshHome(browser));
test.afterAll(async ({ browser }) => cleanUpAndRefreshHome(browser));

test("the owner adds a banner and a featured product; visitors see them on the home page", async ({
  browser,
}) => {
  const productId = await createTestProduct(PREFIX, "featured");
  const { data: product } = await admin.from("products").select("name").eq("id", productId).single();
  const productName = product!.name as string;
  const title = `${PREFIX}${Date.now()}`;

  const ownerPage = await signInAsOwner(browser);

  // A real-size picture (1600 x 600), drawn on a canvas in the browser.
  const dataUrl = await ownerPage.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 600;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#1e6eb4";
    ctx.fillRect(0, 0, 1600, 600);
    return canvas.toDataURL("image/png");
  });
  const picture = { name: "banner.png", mimeType: "image/png", buffer: Buffer.from(dataUrl.split(",")[1], "base64") };

  // --- The owner adds a banner ---
  await ownerPage.goto("/admin/site");
  await ownerPage.getByRole("link", { name: "Add banner" }).click();
  await ownerPage.waitForLoadState("networkidle");
  const bannerId = await ownerPage.locator("form:has(#title:visible) input[name=id]").inputValue();
  await visible(ownerPage, "#title").fill(title);
  await visible(ownerPage, "#subtitle").fill("This week only");
  await visible(ownerPage, "#linkUrl").fill("/products");
  await visible(ownerPage, "#sortOrder").fill("-1000");
  await visible(ownerPage, "#image").setInputFiles(picture);
  await ownerPage.getByRole("button", { name: "Create banner" }).click();
  await expect(ownerPage).toHaveURL(/\/admin\/site$/);

  const { data: saved } = await admin.from("site_banners").select("*").eq("id", bannerId).single();
  expect(saved).toMatchObject({ title, link_url: "/products", sort_order: -1000, is_active: true });
  expect(await bannerFiles(bannerId)).toEqual([saved!.image_path]);

  // --- ... and features the product ---
  await visible(ownerPage, "#featured-product").selectOption({ label: productName });
  await visible(ownerPage, "#featured-order").fill("-1000");
  await visible(ownerPage, "button:has-text('Add to featured')").click();
  const featuredItem = ownerPage.locator("section[aria-labelledby=featured-heading] li", {
    hasText: productName,
  });
  await expect(featuredItem).toHaveCount(1);

  // --- A visitor (no login) sees both on the home page ---
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto("/");
  const banners = visitor.getByRole("region", { name: "Promotions" });
  const banner = banners.locator("li", { hasText: title });
  await expect(banner).toContainText("This week only");
  await expect(banner.locator("a")).toHaveAttribute("href", "/products");
  const image = banner.getByRole("img", { name: title });
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
    .toBe(true);
  const featured = visitor.locator("section[aria-labelledby=featured-heading]");
  await expect(featured.getByRole("heading", { name: productName })).toBeVisible();

  // --- The owner removes both; the home page follows on the next load ---
  await ownerPage.goto("/admin/site");
  await ownerPage.getByRole("button", { name: `Delete banner ${title}` }).click();
  await expect(ownerPage.locator("tr", { hasText: title })).toHaveCount(0);
  await ownerPage.getByRole("button", { name: `Remove ${productName} from featured` }).click();
  await expect(featuredItem).toHaveCount(0);
  expect(await bannerFiles(bannerId)).toEqual([]);

  await visitor.goto("/");
  await expect(visitor.getByText(title)).toHaveCount(0);
  await expect(visitor.getByRole("heading", { name: productName })).toHaveCount(0);
});

test("a visitor who is not signed in cannot open the website admin", async ({ page }) => {
  await page.goto("/admin/site");
  await expect(page).toHaveURL(/\/admin\/login/);
});
