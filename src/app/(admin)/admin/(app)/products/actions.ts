"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth/staff";
import {
  productActiveSchema,
  productImageSchema,
  productInputSchema,
  productUpdateSchema,
  type CatalogFormState,
  type ProductInput,
} from "@/lib/catalog/schema";
import { createClient } from "@/lib/supabase/server";

const LIST_PATH = "/admin/products";
const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";

// Every action re-checks the role itself: the UI hiding a button is not enough.
// Writes go through the user's session client, so RLS is a second line of defence.
// A changed price is written to audit_log by a database trigger, not by this code.

function toRow(input: ProductInput) {
  return {
    name: input.name,
    category_id: input.categoryId,
    description: input.description,
    unit: input.unit,
    retail_price_paisa: input.retailPricePaisa,
  };
}

function writeFailure(error: { code?: string; message: string }): CatalogFormState {
  if (error.code === UNIQUE_VIOLATION) {
    return { fieldErrors: { name: ["A product with this name, or a very similar one, already exists."] } };
  }
  if (error.code === FOREIGN_KEY_VIOLATION) {
    return { fieldErrors: { categoryId: ["Choose an existing category."] } };
  }
  return { error: "Could not save the product. Please try again." };
}

export async function createProduct(
  _prev: CatalogFormState,
  formData: FormData,
): Promise<CatalogFormState> {
  await requireRole("owner");

  const parsed = productInputSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const supabase = await createClient();
  const { error } = await supabase.from("products").insert(toRow(parsed.data));
  if (error) return writeFailure(error);

  revalidatePath(LIST_PATH);
  redirect(LIST_PATH);
}

export async function updateProduct(
  _prev: CatalogFormState,
  formData: FormData,
): Promise<CatalogFormState> {
  await requireRole("owner");

  const parsed = productUpdateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const { id, ...values } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .update(toRow(values))
    .eq("id", id)
    .select("id");
  if (error) return writeFailure(error);
  if (!data || data.length === 0) return { error: "Product not found." };

  revalidatePath(LIST_PATH);
  redirect(LIST_PATH);
}

// The browser has already uploaded the file to the bucket (under the owner's own
// session, so storage RLS applied). This only records which file the product uses.
// Plain arguments, not FormData: the image itself never goes through a Server
// Action, whose body is capped at 1 MB by default (below our 2 MB image limit).
export async function setProductImage(input: {
  id: string;
  path: string | null;
}): Promise<{ error?: string }> {
  await requireRole("owner");

  const parsed = productImageSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid image." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .update({ image_path: parsed.data.path })
    .eq("id", parsed.data.id)
    .select("id");
  if (error) return { error: "Could not save the image. Please try again." };
  if (!data || data.length === 0) return { error: "Product not found." };

  revalidatePath(LIST_PATH);
  return {};
}

export async function setProductActive(formData: FormData): Promise<void> {
  await requireRole("owner");

  const parsed = productActiveSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) throw new Error("Invalid request.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .update({ is_active: parsed.data.active })
    .eq("id", parsed.data.id)
    .select("id");
  if (error || !data || data.length === 0) {
    throw new Error("Could not update the product.");
  }

  revalidatePath(LIST_PATH);
}
