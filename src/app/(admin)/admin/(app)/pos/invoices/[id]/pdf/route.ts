import { readFile } from "node:fs/promises";
import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { z } from "zod";
import { canAccess } from "@/lib/auth/permissions";
import { getCurrentStaff } from "@/lib/auth/staff";
import { loadInvoice } from "@/lib/sales/invoice";
import { InvoicePdf, invoicePdfFileName } from "@/lib/sales/invoice-pdf";
import { createClient } from "@/lib/supabase/server";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// The client's logo, once supplied at public/brand/logo.png (004 D8). Until then,
// or if the file is not a PNG, the PDF prints the shop name as text instead.
// next.config.ts makes sure the file ships with this route.
async function readLogo(): Promise<Buffer | null> {
  try {
    const bytes = await readFile(path.join(process.cwd(), "public", "brand", "logo.png"));
    return bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE) ? bytes : null;
  } catch {
    return null;
  }
}

// Not a page, so no redirects: a download gets a plain 401/403/404. Reading goes
// through the user's session client, so an invoice from another branch is a 404.
export async function GET(_request: Request, ctx: RouteContext<"/admin/pos/invoices/[id]/pdf">) {
  const staff = await getCurrentStaff();
  if (!staff) return new Response("Sign in to download invoices.", { status: 401 });
  if (!canAccess(staff.role, "pos")) {
    return new Response("You are not allowed to download invoices.", { status: 403 });
  }

  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return new Response("Invoice not found.", { status: 404 });

  const supabase = await createClient();
  const invoice = await loadInvoice(supabase, id);
  if (!invoice) return new Response("Invoice not found.", { status: 404 });

  const pdf = await renderToBuffer(InvoicePdf({ invoice, logo: await readLogo() }));

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${invoicePdfFileName(invoice.number)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
