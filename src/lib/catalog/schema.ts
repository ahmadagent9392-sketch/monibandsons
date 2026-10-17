import { z } from "zod";
import { parseRupeesToPaisa } from "@/lib/money";

// Empty strings from the form become null so optional columns stay clean.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

// The owner types rupees ("1,234.50"); the database stores integer paisa.
const priceInRupees = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const paisa = parseRupeesToPaisa(value);
    if (paisa === null) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a price in rupees, like 1250 or 1,250.50 (at most 2 decimals).",
      });
      return z.NEVER;
    }
    return paisa;
  });

const activeFlag = z.enum(["true", "false"]).transform((v) => v === "true");

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
});

export const categoryUpdateSchema = categoryInputSchema.extend({ id: z.uuid() });

export const categoryActiveSchema = z.object({ id: z.uuid(), active: activeFlag });

export const productInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  categoryId: z.uuid({ error: "Choose a category" }),
  description: optionalText(2000),
  unit: z.string().trim().min(1, "Unit is required").max(30),
  retailPricePaisa: priceInRupees,
});

export const productUpdateSchema = productInputSchema.extend({ id: z.uuid() });

export const productActiveSchema = z.object({ id: z.uuid(), active: activeFlag });

export type CategoryInput = z.infer<typeof categoryInputSchema>;
export type ProductInput = z.infer<typeof productInputSchema>;

export type CatalogFormState =
  | { error?: string; fieldErrors?: Record<string, string[] | undefined> }
  | undefined;
