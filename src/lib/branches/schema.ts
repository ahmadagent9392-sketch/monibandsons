import { z } from "zod";
import { PHONE_PATTERN } from "@/lib/orders/order";

// Empty strings from the form become null so optional columns stay clean.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

export const branchInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  // Used in invoice numbers (SHOP-2026-000123); matches the branches_code_format check.
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,8}$/, "Use 2 to 8 letters or digits, no spaces"),
  kind: z.enum(["shop", "godown"], { error: "Choose shop or godown" }),
  address: optionalText(300),
  // Optional, but when given it must look like a phone number (same rule as the website forms).
  phone: optionalText(30).refine((v) => v === null || PHONE_PATTERN.test(v), {
    message: "Enter a phone number of 7 to 20 digits (spaces, + and - are fine)",
  }),
});

export const branchUpdateSchema = branchInputSchema.extend({ id: z.uuid() });

export const branchActiveSchema = z.object({
  id: z.uuid(),
  active: z.enum(["true", "false"]).transform((v) => v === "true"),
});

export type BranchInput = z.infer<typeof branchInputSchema>;

export type BranchFormState =
  | { error?: string; fieldErrors?: Record<string, string[] | undefined> }
  | undefined;
