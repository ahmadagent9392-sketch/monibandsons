"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { StockFormState } from "@/lib/stock/schema";

type Props = {
  action: (prev: StockFormState, formData: FormData) => Promise<StockFormState>;
  branches: { id: string; name: string }[];
  products: { id: string; name: string; unit: string }[];
  defaultBranchId: string;
};

export function AdjustForm({ action, branches, products, defaultBranchId }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const fieldError = (name: string) => state?.fieldErrors?.[name]?.[0];

  return (
    <form action={formAction} className="max-w-md space-y-4">
      <div className="space-y-2">
        <Label htmlFor="branchId">Branch</Label>
        <select
          id="branchId"
          name="branchId"
          defaultValue={defaultBranchId}
          required
          className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
        >
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        {fieldError("branchId") && (
          <p className="text-sm text-destructive">{fieldError("branchId")}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="productId">Product</Label>
        <select
          id="productId"
          name="productId"
          defaultValue=""
          required
          className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
        >
          <option value="" disabled>
            Choose a product
          </option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.unit})
            </option>
          ))}
        </select>
        {fieldError("productId") && (
          <p className="text-sm text-destructive">{fieldError("productId")}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="quantity">Change in quantity</Label>
        <Input
          id="quantity"
          name="quantity"
          inputMode="decimal"
          placeholder="-2.5 removes, 5 adds"
          required
        />
        {fieldError("quantity") && (
          <p className="text-sm text-destructive">{fieldError("quantity")}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="reason">Reason</Label>
        <Input
          id="reason"
          name="reason"
          placeholder="Damaged, count correction…"
          required
          maxLength={500}
        />
        {fieldError("reason") && <p className="text-sm text-destructive">{fieldError("reason")}</p>}
      </div>

      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Adjust stock"}
        </Button>
        <Link href="/admin/stock" className={buttonVariants({ variant: "outline" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
