// Fills the STAGING project with demo data for the Milestone 1 demo (005):
// 2 demo shops and a godown, 12 products, opening stock, two weeks of past sales
// and some sales today, and low-stock minimums. Nothing here is real.
//
// Run:    pnpm db:seed:demo        (re-runnable: it removes its own data first)
// Remove: pnpm db:seed:demo -- --remove
//
// Needs `pnpm db:seed:staging` first (the owner test user makes today's sales).
// The demo uses its own branches (codes DEMOA, DEMOB, DEMOG), so it never touches
// the RLS test branches or their invoice numbers. Uses the Supabase API with the
// secret key (bypasses RLS on purpose, like the other seed script); never prints
// secrets. Today's sales go through the real create_invoice function as the owner.
// The past sales are written directly with back-dated times, because create_invoice
// always uses "now"; they follow the same rules (numbers, totals, stock movements).
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { todayInKarachi } from "../src/lib/reports/period";
import { lineTotalPaisa } from "../src/lib/sales/totals";
import { SEED_USERS } from "./seed-data";

config({ path: ".env.local", quiet: true });

function fail(message: string): never {
  console.error(`ABORT: ${message}`);
  process.exit(1);
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) fail(`${name} is not set in .env.local`);
  return value;
}

const BRANCHES = [
  { name: "Demo Main Shop", code: "DEMOA", kind: "shop", address: "1 Demo Road, Demo City", phone: "0300-0000001" },
  { name: "Demo Second Shop", code: "DEMOB", kind: "shop", address: "2 Demo Market, Demo City", phone: "0300-0000002" },
  { name: "Demo Godown", code: "DEMOG", kind: "godown", address: "Demo Industrial Area", phone: null },
] as const;

type DemoProduct = { category: string; name: string; unit: string; priceRs: number; fractional: boolean };

const PRODUCTS: readonly DemoProduct[] = [
  { category: "Demo Stationery", name: "Demo Notebook A4", unit: "pcs", priceRs: 250, fractional: false },
  { category: "Demo Stationery", name: "Demo Ball Pen Box", unit: "box", priceRs: 480, fractional: false },
  { category: "Demo Stationery", name: "Demo Marker Set", unit: "pcs", priceRs: 320, fractional: false },
  { category: "Demo Hardware", name: "Demo Hammer", unit: "pcs", priceRs: 850, fractional: false },
  { category: "Demo Hardware", name: "Demo Nails 2 inch", unit: "kg", priceRs: 420, fractional: true },
  { category: "Demo Hardware", name: "Demo Paint 4L", unit: "pcs", priceRs: 3200, fractional: false },
  { category: "Demo Hardware", name: "Demo Electrical Wire", unit: "m", priceRs: 95, fractional: true },
  { category: "Demo Grocery", name: "Demo Rice", unit: "kg", priceRs: 310, fractional: true },
  { category: "Demo Grocery", name: "Demo Sugar", unit: "kg", priceRs: 160, fractional: true },
  { category: "Demo Grocery", name: "Demo Cooking Oil 1L", unit: "pcs", priceRs: 540, fractional: false },
  { category: "Demo Grocery", name: "Demo Tea 190g", unit: "pcs", priceRs: 390, fractional: false },
  { category: "Demo Grocery", name: "Demo Flour", unit: "kg", priceRs: 120, fractional: true },
];

const HISTORY_DAYS = 14;
const OPENING_STOCK_SHOP = 300;
const OPENING_STOCK_GODOWN = 1000;

// Small fixed-seed random numbers, so a re-run gives the same history.
function makeRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const chunks = <T>(items: readonly T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

/** "2026-10-17" minus `days` days, as "YYYY-MM-DD". */
function minusDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
}

/** A Karachi wall-clock time on `date` (Karachi is UTC+5, no daylight saving) as a UTC ISO string. */
function karachiTime(date: string, hour: number, minute: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!, hour - 5, minute)).toISOString();
}

/** Await a Supabase query that selects rows; stop with a clear message if it failed. */
async function check<T>(
  promise: PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  what: string,
): Promise<T[]> {
  const { data, error } = await promise;
  if (error) fail(`${what}: ${error.message}`);
  return data ?? [];
}

async function removeDemoData(admin: SupabaseClient) {
  const branches = await check(
    admin.from("branches").select("id").in("code", BRANCHES.map((b) => b.code)),
    "find demo branches",
  );
  const branchIds = branches.map((b) => b.id);

  if (branchIds.length > 0) {
    const invoices = await check(
      admin.from("invoices").select("id").in("branch_id", branchIds).limit(5000),
      "find demo invoices",
    );
    for (const ids of chunks(invoices.map((i) => i.id), 50)) {
      await check(admin.from("invoice_items").delete().in("invoice_id", ids).select("id"), "delete invoice lines");
      await check(admin.from("invoices").delete().in("id", ids).select("id"), "delete invoices");
    }
    await check(admin.from("invoice_counters").delete().in("branch_id", branchIds).select("branch_id"), "delete counters");
    await check(admin.from("stock_movements").delete().in("branch_id", branchIds).select("id"), "delete movements");
    await check(admin.from("stock_thresholds").delete().in("branch_id", branchIds).select("branch_id"), "delete minimums");
  }

  const products = await check(
    admin.from("products").select("id").in("name", PRODUCTS.map((p) => p.name)),
    "find demo products",
  );
  const productIds = products.map((p) => p.id);
  if (productIds.length > 0) {
    await check(admin.from("audit_log").delete().in("entity_id", productIds).select("id"), "delete audit rows");
    await check(admin.from("products").delete().in("id", productIds).select("id"), "delete products");
  }
  await check(
    admin.from("categories").delete().in("name", [...new Set(PRODUCTS.map((p) => p.category))]).select("id"),
    "delete categories",
  );
  if (branchIds.length > 0) {
    await check(admin.from("branches").delete().in("id", branchIds).select("id"), "delete branches");
  }
}

type PlannedLine = { productId: string; productName: string; unit: string; priceRs: number; quantity: string };
type PlannedSale = { branchId: string; branchCode: string; date: string; hour: number; minute: number; lines: PlannedLine[]; discountPaisa: number; customer: string | null };

async function main() {
  const removeOnly = process.argv.includes("--remove");
  const ref = requireEnv("STAGING_PROJECT_REF");
  const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
  const secretKey = requireEnv("SUPABASE_SECRET_KEY");
  const publishableKey = requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  const password = requireEnv("RLS_TEST_PASSWORD");

  // Guard: only ever touch the staging project.
  if (new URL(url).hostname !== `${ref}.supabase.co`) {
    fail("NEXT_PUBLIC_SUPABASE_URL does not belong to STAGING_PROJECT_REF");
  }

  const options = { auth: { autoRefreshToken: false, persistSession: false } };
  const admin = createClient(url, secretKey, options);

  await removeDemoData(admin);
  if (removeOnly) {
    console.log(`Removed the demo data from staging project ${ref}.`);
    return;
  }

  // The owner test user: created_by of the past sales, and the seller of today's.
  const ownerSeed = SEED_USERS.find((u) => u.key === "owner")!;
  let ownerId: string | undefined;
  for (let page = 1; !ownerId; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail(`listUsers: ${error.message}`);
    ownerId = data.users.find((u) => u.email === ownerSeed.email)?.id;
    if (data.users.length < 200) break;
  }
  if (!ownerId) fail(`${ownerSeed.email} not found: run pnpm db:seed:staging first`);

  // Branches, categories, products.
  const branchRows = await check(
    admin.from("branches").insert(BRANCHES.map((b) => ({ ...b, is_active: true }))).select("id, code, kind"),
    "insert branches",
  );
  const shops = branchRows.filter((b) => b.kind === "shop");
  const godown = branchRows.find((b) => b.kind === "godown")!;

  const categoryNames = [...new Set(PRODUCTS.map((p) => p.category))];
  const categoryRows = await check(
    admin.from("categories").insert(categoryNames.map((name) => ({ name }))).select("id, name"),
    "insert categories",
  );
  const categoryId = new Map(categoryRows.map((c) => [c.name, c.id]));
  const productRows = await check(
    admin
      .from("products")
      .insert(
        PRODUCTS.map((p) => ({
          name: p.name,
          category_id: categoryId.get(p.category)!,
          unit: p.unit,
          retail_price_paisa: p.priceRs * 100,
          is_active: true,
        })),
      )
      .select("id, name"),
    "insert products",
  );
  const idByName = new Map(productRows.map((p) => [p.name, p.id]));
  const products = PRODUCTS.map((p) => ({ ...p, id: idByName.get(p.name)! }));

  // Opening stock, 16 days ago.
  const today = todayInKarachi(new Date());
  const openingAt = karachiTime(minusDays(today, HISTORY_DAYS + 2), 9, 0);
  const opening = [
    ...shops.flatMap((s) => products.map((p) => ({ branch_id: s.id, product_id: p.id, quantity: OPENING_STOCK_SHOP }))),
    ...products.map((p) => ({ branch_id: godown.id, product_id: p.id, quantity: OPENING_STOCK_GODOWN })),
  ].map((m) => ({ ...m, type: "purchase", reference: "Demo opening stock", created_by: ownerId, created_at: openingAt }));
  for (const batch of chunks(opening, 200)) {
    await check(admin.from("stock_movements").insert(batch).select("id"), "insert opening stock");
  }

  // Past sales, back-dated, numbered per shop and year like create_invoice does.
  const random = makeRandom(20261017);
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!;
  const planLines = (): PlannedLine[] => {
    const count = 1 + Math.floor(random() * 3);
    const chosen = new Set<(typeof products)[number]>();
    while (chosen.size < count) chosen.add(pick(products));
    return [...chosen].map((p) => ({
      productId: p.id,
      productName: p.name,
      unit: p.unit,
      priceRs: p.priceRs,
      quantity: p.fractional && random() < 0.4 ? `${1 + Math.floor(random() * 4)}.5` : String(1 + Math.floor(random() * 5)),
    }));
  };
  const discountFor = (lines: PlannedLine[]): number => {
    if (random() >= 0.2) return 0;
    const subtotal = lines.reduce((sum, l) => sum + (lineTotalPaisa(l.quantity, l.priceRs * 100) ?? 0), 0);
    return Math.min(subtotal, Math.floor((subtotal * 0.1) / 100) * 100); // up to 10%, whole rupees
  };

  const planned: PlannedSale[] = [];
  for (let back = HISTORY_DAYS; back >= 1; back--) {
    const date = minusDays(today, back);
    for (const shop of shops) {
      const sales = 2 + Math.floor(random() * 4);
      for (let i = 0; i < sales; i++) {
        const lines = planLines();
        planned.push({
          branchId: shop.id,
          branchCode: shop.code,
          date,
          hour: 9 + Math.floor(random() * 12),
          minute: Math.floor(random() * 60),
          lines,
          discountPaisa: discountFor(lines),
          customer: random() < 0.25 ? `Demo Customer ${Math.floor(random() * 90) + 10}` : null,
        });
      }
    }
  }
  planned.sort((a, b) => (a.date + String(a.hour).padStart(2, "0") + String(a.minute).padStart(2, "0")).localeCompare(b.date + String(b.hour).padStart(2, "0") + String(b.minute).padStart(2, "0")));

  const seqByKey = new Map<string, number>();
  const invoiceRows = planned.map((sale) => {
    const year = Number(sale.date.slice(0, 4));
    const key = `${sale.branchId}:${year}`;
    const seq = (seqByKey.get(key) ?? 0) + 1;
    seqByKey.set(key, seq);
    const lineTotals = sale.lines.map((l) => lineTotalPaisa(l.quantity, l.priceRs * 100) ?? fail("bad demo line"));
    const subtotal = lineTotals.reduce((a, b) => a + b, 0);
    const total = subtotal - sale.discountPaisa;
    return {
      sale,
      lineTotals,
      row: {
        branch_id: sale.branchId,
        number: `${sale.branchCode}-${year}-${String(seq).padStart(6, "0")}`,
        year,
        seq,
        customer_name: sale.customer,
        customer_phone: sale.customer ? "0300-0000000" : null,
        subtotal_paisa: subtotal,
        discount_paisa: sale.discountPaisa,
        total_paisa: total,
        cash_received_paisa: Math.ceil(total / 10000) * 10000, // next Rs 100
        created_by: ownerId,
        created_at: karachiTime(sale.date, sale.hour, sale.minute),
      },
    };
  });

  const insertedIds = new Map<string, string>();
  for (const batch of chunks(invoiceRows, 100)) {
    const data = await check(admin.from("invoices").insert(batch.map((b) => b.row)).select("id, number"), "insert invoices");
    for (const row of data) insertedIds.set(row.number, row.id);
  }
  const items = invoiceRows.flatMap(({ sale, lineTotals, row }) =>
    sale.lines.map((l, i) => ({
      invoice_id: insertedIds.get(row.number)!,
      product_id: l.productId,
      product_name: l.productName,
      unit: l.unit,
      unit_price_paisa: l.priceRs * 100,
      quantity: l.quantity,
      line_total_paisa: lineTotals[i]!,
    })),
  );
  for (const batch of chunks(items, 200)) await check(admin.from("invoice_items").insert(batch).select("id"), "insert invoice lines");
  const saleMovements = invoiceRows.flatMap(({ sale, row }) =>
    sale.lines.map((l) => ({
      branch_id: sale.branchId,
      product_id: l.productId,
      type: "sale",
      quantity: `-${l.quantity}`,
      reference: row.number,
      created_by: ownerId,
      created_at: row.created_at,
    })),
  );
  for (const batch of chunks(saleMovements, 200)) await check(admin.from("stock_movements").insert(batch).select("id"), "insert sale movements");
  const counters = [...seqByKey.entries()].map(([key, last_seq]) => {
    const [branch_id, year] = key.split(":");
    return { branch_id, year: Number(year), last_seq };
  });
  await check(admin.from("invoice_counters").insert(counters).select("branch_id"), "insert counters");

  // Today's sales through the real create_invoice function, as the owner.
  const owner = createClient(url, publishableKey, options);
  const signIn = await owner.auth.signInWithPassword({ email: ownerSeed.email, password });
  if (signIn.error) fail(`sign in as the owner: ${signIn.error.message}`);

  let todayCount = 0;
  for (const shop of shops) {
    for (let i = 0; i < 3; i++) {
      const lines = planLines();
      const discount = i === 1 ? 5000 : 0; // one discounted sale per shop (Rs 50)
      const subtotal = lines.reduce((sum, l) => sum + (lineTotalPaisa(l.quantity, l.priceRs * 100) ?? 0), 0);
      const total = subtotal - discount;
      const { error } = await owner.rpc("create_invoice", {
        p_branch_id: shop.id,
        p_lines: lines.map((l) => ({ product_id: l.productId, quantity: l.quantity })),
        p_discount_paisa: Math.min(discount, subtotal),
        p_cash_received_paisa: Math.ceil(Math.max(total, 0) / 10000) * 10000,
        p_customer_name: i === 2 ? "Demo Walk-in" : null,
        p_customer_phone: null,
      });
      if (error) fail(`create_invoice today: ${error.message}`);
      todayCount += 1;
    }
  }

  // Low-stock minimums. Per shop: three products just above their stock (low), the
  // rest well below it (OK). One godown item is low as well.
  const onHand = await check(
    admin.from("stock_on_hand").select("branch_id, product_id, on_hand").in("branch_id", branchRows.map((b) => b.id)),
    "read stock on hand",
  );
  const stock = (branchId: string, productId: string) =>
    Number(onHand.find((r) => r.branch_id === branchId && r.product_id === productId)?.on_hand ?? 0);
  const thresholds = [
    ...shops.flatMap((shop) =>
      [...products]
        .sort((a, b) => stock(shop.id, a.id) - stock(shop.id, b.id))
        .map((p, i) => ({
          branch_id: shop.id,
          product_id: p.id,
          min_quantity: i < 3 ? Math.ceil(stock(shop.id, p.id)) + 5 : Math.floor(stock(shop.id, p.id) / 4),
        })),
    ),
    { branch_id: godown.id, product_id: products[0]!.id, min_quantity: OPENING_STOCK_GODOWN + 50 },
  ];
  await check(admin.from("stock_thresholds").insert(thresholds).select("branch_id"), "insert minimums");

  const totalRs = invoiceRows.reduce((sum, i) => sum + i.row.total_paisa, 0) / 100;
  console.log(`Demo data in staging project ${ref}:`);
  console.log(`  branches: ${BRANCHES.map((b) => `${b.name} (${b.code})`).join(", ")}`);
  console.log(`  products: ${products.length}, opening stock: ${OPENING_STOCK_SHOP} per shop item, ${OPENING_STOCK_GODOWN} per godown item`);
  console.log(`  past sales: ${invoiceRows.length} invoices over ${HISTORY_DAYS} days, Rs ${totalRs.toFixed(2)}`);
  console.log(`  today's sales: ${todayCount} invoices (through create_invoice, as ${ownerSeed.email})`);
  console.log(`  minimums: ${thresholds.length} (${shops.length * 3 + 1} items low)`);
  console.log("Sign in as the owner (see docs/setup.md) to see the dashboard and reports.");
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : "demo seed failed");
  process.exit(1);
});
