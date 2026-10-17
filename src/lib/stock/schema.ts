import { z } from "zod";
import { isNegativeQuantity, isZeroQuantity, parseQuantity } from "@/lib/quantity";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

// Quantities stay canonical decimal strings (up to 3 decimals), never numbers.
const quantityField = (options: { signed: boolean; allowZero: boolean; message: string }) =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      const parsed = parseQuantity(value, { signed: options.signed });
      if (parsed === null || (!options.allowZero && isZeroQuantity(parsed))) {
        ctx.addIssue({ code: "custom", message: options.message });
        return z.NEVER;
      }
      return parsed;
    });

// Receiving: more than zero.
const positiveQuantity = quantityField({
  signed: false,
  allowZero: false,
  message: "Enter a quantity above zero, with at most 3 decimals.",
});

// Adjusting: up (+) or down (-), never zero.
const adjustmentQuantity = quantityField({
  signed: true,
  allowZero: false,
  message: "Enter a quantity like 5 or -2.5 (not zero, at most 3 decimals).",
});

// A low-stock minimum: zero or more.
const minimumQuantity = quantityField({
  signed: false,
  allowZero: true,
  message: "Enter a minimum of zero or more, with at most 3 decimals.",
});

export const receiveLineSchema = z.object({
  productId: z.uuid({ error: "Choose a product" }),
  quantity: positiveQuantity,
});

export const receiveInputSchema = z.object({
  branchId: z.uuid({ error: "Choose a branch" }),
  reference: optionalText(200),
  lines: z
    .array(receiveLineSchema)
    .min(1, "Add at least one product")
    .max(200)
    .refine((lines) => new Set(lines.map((l) => l.productId)).size === lines.length, {
      message: "Each product can appear only once",
    }),
});

export const adjustInputSchema = z.object({
  branchId: z.uuid({ error: "Choose a branch" }),
  productId: z.uuid({ error: "Choose a product" }),
  quantity: adjustmentQuantity,
  reason: z.string().trim().min(1, "A reason is required").max(500),
});

export const thresholdInputSchema = z.object({
  branchId: z.uuid({ error: "Choose a branch" }),
  productId: z.uuid({ error: "Choose a product" }),
  minQuantity: minimumQuantity,
});

export const thresholdClearSchema = z.object({
  branchId: z.uuid(),
  productId: z.uuid(),
});

export type ReceiveInput = z.infer<typeof receiveInputSchema>;
export type AdjustInput = z.infer<typeof adjustInputSchema>;
export type ThresholdInput = z.infer<typeof thresholdInputSchema>;

/** Whether an adjustment takes stock out (shown in the UI and the history). */
export function isRemoval(quantity: string): boolean {
  return isNegativeQuantity(quantity);
}

export type StockFormState =
  | { error?: string; fieldErrors?: Record<string, string[] | undefined> }
  | undefined;
