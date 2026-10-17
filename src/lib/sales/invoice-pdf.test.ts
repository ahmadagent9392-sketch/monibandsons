import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import type { InvoiceDetail } from "./invoice";
import { InvoicePdf, invoicePdfFileName } from "./invoice-pdf";

// A real 1x1 PNG, to exercise the logo path.
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const invoice: InvoiceDetail = {
  id: "inv-1",
  number: "SHOP-2026-000007",
  createdAt: "2026-10-17T08:30:00Z",
  branch: { name: "Main Shop", address: "Block 4, Lahore", phone: "0300-1234567" },
  customerName: "Ali",
  customerPhone: "0321-7654321",
  subtotalPaisa: 2500,
  discountPaisa: 300,
  totalPaisa: 2200,
  cashReceivedPaisa: 3000,
  changePaisa: 800,
  lines: [
    { id: "a", productName: "Cement", unit: "bag", unitPricePaisa: 1000, quantity: "2", lineTotalPaisa: 2000 },
    { id: "b", productName: "Rice", unit: "kg", unitPricePaisa: 333, quantity: "1.5", lineTotalPaisa: 500 },
  ],
};

const pageCount = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;

describe("InvoicePdf", () => {
  it("renders a real PDF document", async () => {
    const pdf = await renderToBuffer(InvoicePdf({ invoice }));
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1000);
    expect(pageCount(pdf)).toBe(1);
  });

  it("renders with a logo", async () => {
    const pdf = await renderToBuffer(InvoicePdf({ invoice, logo: PNG_1X1 }));
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("renders without a discount, customer, address or phone", async () => {
    const plain: InvoiceDetail = {
      ...invoice,
      discountPaisa: 0,
      subtotalPaisa: 2500,
      totalPaisa: 2500,
      customerName: null,
      customerPhone: null,
      branch: { name: "Main Shop", address: null, phone: null },
    };
    const pdf = await renderToBuffer(InvoicePdf({ invoice: plain }));
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("flows a long invoice onto more pages", async () => {
    const lines = Array.from({ length: 80 }, (_, i) => ({
      id: `l${i}`,
      productName: `Product number ${i + 1}`,
      unit: "pcs",
      unitPricePaisa: 1000,
      quantity: "1",
      lineTotalPaisa: 1000,
    }));
    const pdf = await renderToBuffer(
      InvoicePdf({ invoice: { ...invoice, lines, subtotalPaisa: 80000, totalPaisa: 80000, discountPaisa: 0 } }),
    );
    expect(pageCount(pdf)).toBeGreaterThan(1);
  });
});

describe("invoicePdfFileName", () => {
  it("uses the invoice number", () => {
    expect(invoicePdfFileName("SHOP-2026-000007")).toBe("SHOP-2026-000007.pdf");
  });

  it("never lets a quote, slash or newline into the header", () => {
    expect(invoicePdfFileName('a"b/c\r\nd')).toBe("a_b_c__d.pdf");
  });

  it("falls back for an empty number", () => {
    expect(invoicePdfFileName("")).toBe("invoice.pdf");
  });
});
