import type { SupabaseClient } from "@supabase/supabase-js";

// Reading an invoice for the detail page, the 80 mm receipt and the A4 PDF.
// Runs under the user's session client, so RLS decides who can see it: an
// invoice from another branch comes back as null, exactly like a missing one.

export type InvoiceLine = {
  id: string;
  productName: string;
  unit: string;
  unitPricePaisa: number;
  /** Decimal string, up to 3 decimals. */
  quantity: string;
  lineTotalPaisa: number;
};

export type InvoiceDetail = {
  id: string;
  number: string;
  createdAt: string;
  branch: { name: string; address: string | null; phone: string | null };
  customerName: string | null;
  customerPhone: string | null;
  subtotalPaisa: number;
  discountPaisa: number;
  totalPaisa: number;
  cashReceivedPaisa: number;
  /** cash received - total (create_invoice guarantees it is never negative). */
  changePaisa: number;
  lines: InvoiceLine[];
};

const SELECT = `
  id, number, created_at, customer_name, customer_phone,
  subtotal_paisa, discount_paisa, total_paisa, cash_received_paisa,
  branches ( name, address, phone ),
  invoice_items ( id, product_name, unit, unit_price_paisa, quantity, line_total_paisa )
`;

/** The shape PostgREST returns for SELECT. Loose on purpose: the client is untyped. */
type InvoiceRow = {
  id: string;
  number: string;
  created_at: string;
  customer_name: string | null;
  customer_phone: string | null;
  subtotal_paisa: number;
  discount_paisa: number;
  total_paisa: number;
  cash_received_paisa: number;
  branches: { name: string; address: string | null; phone: string | null } | null;
  invoice_items: {
    id: string;
    product_name: string;
    unit: string;
    unit_price_paisa: number;
    quantity: number | string;
    line_total_paisa: number;
  }[];
};

export function mapInvoice(row: InvoiceRow): InvoiceDetail {
  return {
    id: row.id,
    number: row.number,
    createdAt: row.created_at,
    branch: row.branches ?? { name: "", address: null, phone: null },
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    subtotalPaisa: row.subtotal_paisa,
    discountPaisa: row.discount_paisa,
    totalPaisa: row.total_paisa,
    cashReceivedPaisa: row.cash_received_paisa,
    changePaisa: row.cash_received_paisa - row.total_paisa,
    lines: [...row.invoice_items]
      .sort((a, b) => a.product_name.localeCompare(b.product_name) || a.id.localeCompare(b.id))
      .map((item) => ({
        id: item.id,
        productName: item.product_name,
        unit: item.unit,
        unitPricePaisa: item.unit_price_paisa,
        quantity: String(item.quantity),
        lineTotalPaisa: item.line_total_paisa,
      })),
  };
}

export async function loadInvoice(
  supabase: SupabaseClient,
  id: string,
): Promise<InvoiceDetail | null> {
  const { data, error } = await supabase
    .from("invoices")
    .select(SELECT)
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  return mapInvoice(data as unknown as InvoiceRow);
}

/** "1 Jan 2027, 01:30 pm" in Pakistan time (the same zone that sets the invoice year). */
export function formatInvoiceDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

/**
 * The branch filter of the invoice list: the id in the URL when it is one of the
 * shops the user may see, otherwise null ("all my shops"). A forged `?branch=`
 * never selects a branch outside `allowedIds`.
 */
export function resolveInvoiceBranch(param: unknown, allowedIds: readonly string[]): string | null {
  return typeof param === "string" && allowedIds.includes(param) ? param : null;
}
