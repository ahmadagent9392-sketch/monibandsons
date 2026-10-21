"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FeaturedFormState } from "@/lib/site/content";

type Action = (prev: FeaturedFormState, formData: FormData) => Promise<FeaturedFormState>;

/** Pick an active product that is not featured yet, with an order. */
export function AddFeaturedForm({
  action,
  products,
}: {
  action: Action;
  products: { id: string; name: string }[];
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const fieldError = (name: string) => state?.fieldErrors?.[name]?.[0];

  if (products.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Every active product is already featured, or there are no active products.
      </p>
    );
  }

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3" noValidate>
      <div className="min-w-0 flex-1 basis-56 space-y-1">
        <Label htmlFor="featured-product">Product</Label>
        <select
          id="featured-product"
          name="productId"
          defaultValue=""
          className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
          aria-invalid={fieldError("productId") ? true : undefined}
        >
          <option value="" disabled>
            Choose a product
          </option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className="w-24 space-y-1">
        <Label htmlFor="featured-order">Order</Label>
        <Input
          id="featured-order"
          name="sortOrder"
          defaultValue="0"
          inputMode="numeric"
          aria-invalid={fieldError("sortOrder") ? true : undefined}
        />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Adding…" : "Add to featured"}
      </Button>
      <div className="basis-full" aria-live="polite">
        {fieldError("productId") && (
          <p className="text-sm text-destructive">{fieldError("productId")}</p>
        )}
        {fieldError("sortOrder") && (
          <p className="text-sm text-destructive">{fieldError("sortOrder")}</p>
        )}
        {state?.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
      </div>
    </form>
  );
}

/** Change one featured product's order in place. */
export function FeaturedOrderForm({
  action,
  productId,
  name,
  sortOrder,
}: {
  action: Action;
  productId: string;
  name: string;
  sortOrder: number;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const error = state?.fieldErrors?.sortOrder?.[0] ?? state?.error;

  return (
    <form action={formAction} className="flex items-center gap-2" noValidate>
      <input type="hidden" name="productId" value={productId} />
      <Input
        name="sortOrder"
        // Remount after a save so the box shows the stored number.
        key={sortOrder}
        defaultValue={String(sortOrder)}
        inputMode="numeric"
        aria-label={`Order for ${name}`}
        aria-invalid={error ? true : undefined}
        className="h-8 w-20"
      />
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {pending ? "Saving…" : "Save order"}
      </Button>
      {error && <span className="text-sm text-destructive">{error}</span>}
    </form>
  );
}
