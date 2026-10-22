"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CatalogFormState } from "@/lib/catalog/schema";

type Props = {
  action: (prev: CatalogFormState, formData: FormData) => Promise<CatalogFormState>;
  submitLabel: string;
  categories: { id: string; name: string }[];
  product?: {
    id: string;
    name: string;
    categoryId: string;
    description: string | null;
    unit: string;
    // Rupees as text, e.g. "1234.50" (paisaToRupeesInput), never a float.
    priceInRupees: string;
  };
};

export function ProductForm({ action, submitLabel, categories, product }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const fieldError = (name: string) => state?.fieldErrors?.[name]?.[0];

  return (
    <form action={formAction} className="max-w-md space-y-4">
      {product && <input type="hidden" name="id" value={product.id} />}

      <div className="space-y-2">
        <Label htmlFor="name">Name</Label>
        <Input id="name" name="name" defaultValue={product?.name} required maxLength={200} />
        {fieldError("name") && <p className="text-sm text-destructive">{fieldError("name")}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="categoryId">Category</Label>
        <select
          id="categoryId"
          name="categoryId"
          defaultValue={product?.categoryId ?? ""}
          required
          className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
        >
          <option value="" disabled>
            Choose a category
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {fieldError("categoryId") && (
          <p className="text-sm text-destructive">{fieldError("categoryId")}</p>
        )}
        {categories.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No active categories yet.{" "}
            <Link href="/admin/categories/new" className="underline">
              Add one first
            </Link>
            .
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="unit">Unit</Label>
        <Input
          id="unit"
          name="unit"
          defaultValue={product?.unit}
          placeholder="pcs, box, metre…"
          required
          maxLength={30}
        />
        {fieldError("unit") && <p className="text-sm text-destructive">{fieldError("unit")}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="retailPricePaisa">Retail price (Rs)</Label>
        {/* The field is named after the schema key; the owner types RUPEES here and
            the schema converts it to integer paisa. */}
        <Input
          id="retailPricePaisa"
          name="retailPricePaisa"
          defaultValue={product?.priceInRupees}
          inputMode="decimal"
          placeholder="1,250.00"
          required
        />
        {fieldError("retailPricePaisa") && (
          <p className="text-sm text-destructive">{fieldError("retailPricePaisa")}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Description</Label>
        <textarea
          id="description"
          name="description"
          defaultValue={product?.description ?? ""}
          maxLength={2000}
          rows={3}
          className="w-full rounded-md border bg-transparent px-3 py-2 text-sm"
        />
        {fieldError("description") && (
          <p className="text-sm text-destructive">{fieldError("description")}</p>
        )}
      </div>

      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
        <Link href="/admin/products" className={buttonVariants({ variant: "outline" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
