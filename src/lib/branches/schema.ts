import { z } from "zod";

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
  kind: z.enum(["shop", "godown"], { error: "Choose shop or godown" }),
  address: optionalText(300),
  phone: optionalText(30),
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
