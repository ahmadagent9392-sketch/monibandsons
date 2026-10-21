"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { StockFormState } from "@/lib/stock/schema";

type Props = {
  setAction: (prev: StockFormState, formData: FormData) => Promise<StockFormState>;
  clearAction: (formData: FormData) => Promise<void>;
  branchId: string;
  productId: string;
  name: string;
  unit: string;
  // Canonical or formatted text of the current minimum, or null when none is set.
  current: string | null;
};

export function ThresholdRow({
  setAction,
  clearAction,
  branchId,
  productId,
  name,
  unit,
  current,
}: Props) {
  const [state, formAction, pending] = useActionState(setAction, undefined);
  const error = state?.fieldErrors?.minQuantity?.[0] ?? state?.error;

  return (
    <tr className="border-b align-top">
      <td className="py-2 pr-4">{name}</td>
      <td className="py-2 pr-4">{unit}</td>
      <td className="py-2 pr-4">
        <form action={formAction} className="flex items-center gap-2">
          <input type="hidden" name="branchId" value={branchId} />
          <input type="hidden" name="productId" value={productId} />
          <Input
            name="minQuantity"
            aria-label={`Minimum for ${name}`}
            defaultValue={current ?? ""}
            inputMode="decimal"
            placeholder="No minimum"
            className="w-32"
          />
          <Button type="submit" variant="outline" size="sm" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </form>
        {error && (
          <p role="alert" className="mt-1 text-sm text-destructive">
            {error}
          </p>
        )}
      </td>
      <td className="py-2">
        {current !== null && (
          <form action={clearAction}>
            <input type="hidden" name="branchId" value={branchId} />
            <input type="hidden" name="productId" value={productId} />
            <Button type="submit" variant="outline" size="sm">
              Clear
            </Button>
          </form>
        )}
      </td>
    </tr>
  );
}
