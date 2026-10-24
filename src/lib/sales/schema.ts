import { z } from "zod";
import { parseRupeesToPaisa } from "@/lib/money";
import { PHONE_PATTERN } from "@/lib/orders/order";
import { isZeroQuantity, parseQuantity } from "@/lib/quantity";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

// Quantities stay canonical decimal strings (up to 3 decimals), never numbers.
const saleQuantity = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const parsed = parseQuantity(value);
    if (parsed === null || isZeroQuantity(parsed)) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a quantity above zero, with at most 3 decimals.",
      });
      return z.NEVER;
    }
    return parsed;
  });

// What a person types in rupees ("1,234.50") becomes integer paisa. `required`
// decides whether an empty box is an error or means zero.
const rupeesField = (options: { required: boolean; message: string }) =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      if (value === "") {
        if (options.required) {
          ctx.addIssue({ code: "custom", message: options.message });
          return z.NEVER;
        }
        return 0;
      }
      const paisa = parseRupeesToPaisa(value);
      if (paisa === null) {
        ctx.addIssue({ code: "custom", message: options.message });
        return z.NEVER;
      }
      return paisa;
    });

export const saleLineSchema = z.object({
  productId: z.uuid({ error: "Choose a product" }),
  quantity: saleQuantity,
});

// Shape only. Prices are not part of the input: create_invoice reads them from
// the database, so "discount above the subtotal" and "cash below the total"
// are decided there (and previewed with sales/totals.ts).
export const saleInputSchema = z.object({
  branchId: z.uuid({ error: "Choose a branch" }),
  lines: z
    .array(saleLineSchema)
    .min(1, "Add at least one product")
    .max(200)
    .refine((lines) => new Set(lines.map((l) => l.productId)).size === lines.length, {
      message: "Each product can appear only once",
    }),
  discount: rupeesField({
    required: false,
    message: "Enter a discount like 50 or 50.50.",
  }).default(0), // field absent (cashier form has no discount box) = no discount
  cashReceived: rupeesField({
    required: true,
    message: "Enter the cash received, like 1500 or 1500.50.",
  }),
  customerName: optionalText(100),
  // Optional, but when given it must look like a phone number (same rule as the website forms).
  customerPhone: optionalText(30).refine((v) => v === null || PHONE_PATTERN.test(v), {
    message: "Enter a phone number of 7 to 20 digits (spaces, + and - are fine)",
  }),
});

export type SaleInput = z.infer<typeof saleInputSchema>;

/** Arguments for the create_invoice RPC (the database names, paisa as integers). */
export function toCreateInvoiceArgs(input: SaleInput) {
  return {
    p_branch_id: input.branchId,
    p_lines: input.lines.map((l) => ({ product_id: l.productId, quantity: l.quantity })),
    p_discount_paisa: input.discount,
    p_cash_received_paisa: input.cashReceived,
    p_customer_name: input.customerName,
    p_customer_phone: input.customerPhone,
  };
}

export type SaleFormState =
  | { error?: string; fieldErrors?: Record<string, string[] | undefined> }
  | undefined;
