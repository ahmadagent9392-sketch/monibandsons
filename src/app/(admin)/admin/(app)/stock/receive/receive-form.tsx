"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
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

export function ReceiveForm({ action, branches, products, defaultBranchId }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  // Row keys only; the inputs themselves are uncontrolled and read from FormData.
  const [rows, setRows] = useState([0, 1, 2]);
  const [nextKey, setNextKey] = useState(3);
  const fieldError = (name: string) => state?.fieldErrors?.[name]?.[0];

  return (
    <form action={formAction} className="max-w-2xl space-y-4">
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
        <Label htmlFor="reference">Reference (optional)</Label>
        <Input id="reference" name="reference" placeholder="Supplier bill no." maxLength={200} />
        {fieldError("reference") && (
          <p className="text-sm text-destructive">{fieldError("reference")}</p>
        )}
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Products received</legend>
        {rows.map((key) => (
          <div key={key} className="flex gap-2">
            <select
              name="productId"
              defaultValue=""
              aria-label="Product"
              className="h-9 min-w-0 flex-1 rounded-md border bg-transparent px-3 text-sm"
            >
              <option value="">Choose a product</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.unit})
                </option>
              ))}
            </select>
            <Input
              name="quantity"
              aria-label="Quantity"
              inputMode="decimal"
              placeholder="Quantity"
              className="w-32"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={rows.length === 1}
              onClick={() => setRows(rows.filter((k) => k !== key))}
            >
              Remove
            </Button>
          </div>
        ))}
        {fieldError("lines") && <p className="text-sm text-destructive">{fieldError("lines")}</p>}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setRows([...rows, nextKey]);
            setNextKey(nextKey + 1);
          }}
        >
          Add another product
        </Button>
      </fieldset>

      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Receive stock"}
        </Button>
        <Link href="/admin/stock" className={buttonVariants({ variant: "outline" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
