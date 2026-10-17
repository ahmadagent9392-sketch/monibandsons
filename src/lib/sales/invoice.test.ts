import { describe, expect, it } from "vitest";
import { formatInvoiceDate, mapInvoice, resolveInvoiceBranch } from "./invoice";

const row = {
  id: "inv-1",
  number: "SHOP-2026-000007",
  created_at: "2026-10-17T08:30:00+00:00",
  customer_name: "Ali",
  customer_phone: null,
  subtotal_paisa: 2500,
  discount_paisa: 300,
  total_paisa: 2200,
  cash_received_paisa: 3000,
  branches: { name: "Main Shop", address: "Block 4", phone: "0300" },
  invoice_items: [
    { id: "b", product_name: "Rice", unit: "kg", unit_price_paisa: 333, quantity: 1.5, line_total_paisa: 500 },
    { id: "a", product_name: "Cement", unit: "bag", unit_price_paisa: 1000, quantity: "2", line_total_paisa: 2000 },
  ],
};

describe("mapInvoice", () => {
  it("maps the row, works out the change and sorts lines by name", () => {
    const invoice = mapInvoice(row);
    expect(invoice).toMatchObject({
      id: "inv-1",
      number: "SHOP-2026-000007",
      branch: { name: "Main Shop", address: "Block 4", phone: "0300" },
      customerName: "Ali",
      customerPhone: null,
      subtotalPaisa: 2500,
      discountPaisa: 300,
      totalPaisa: 2200,
      cashReceivedPaisa: 3000,
      changePaisa: 800,
    });
    expect(invoice.lines.map((l) => l.productName)).toEqual(["Cement", "Rice"]);
  });

  it("turns numeric quantities into decimal strings", () => {
    const invoice = mapInvoice(row);
    expect(invoice.lines.map((l) => l.quantity)).toEqual(["2", "1.5"]);
  });

  it("has zero change when the cash equals the total", () => {
    expect(mapInvoice({ ...row, cash_received_paisa: 2200 }).changePaisa).toBe(0);
  });

  it("copes with a missing branch row", () => {
    expect(mapInvoice({ ...row, branches: null }).branch).toEqual({
      name: "",
      address: null,
      phone: null,
    });
  });

  it("does not reorder the input array", () => {
    const items = [...row.invoice_items];
    mapInvoice({ ...row, invoice_items: items });
    expect(items.map((i) => i.id)).toEqual(["b", "a"]);
  });
});

describe("formatInvoiceDate", () => {
  it("shows Pakistan time (UTC+5)", () => {
    // 08:30 UTC is 13:30 in Karachi.
    expect(formatInvoiceDate("2026-10-17T08:30:00Z")).toMatch(/^17 Oct 2026, 01:30 pm$/i);
  });

  it("rolls over to the next day and year in Pakistan time", () => {
    // 20:30 UTC on 31 Dec is 01:30 on 1 Jan in Karachi.
    expect(formatInvoiceDate("2026-12-31T20:30:00Z")).toMatch(/^1 Jan 2027, 01:30 am$/i);
  });
});

describe("resolveInvoiceBranch", () => {
  const allowed = ["a", "b"];

  it("accepts a branch the user may see", () => {
    expect(resolveInvoiceBranch("b", allowed)).toBe("b");
  });

  it.each(["zzz", "", undefined, null, ["a"], 5])("falls back to all shops for %j", (param) => {
    expect(resolveInvoiceBranch(param, allowed)).toBeNull();
  });
});
