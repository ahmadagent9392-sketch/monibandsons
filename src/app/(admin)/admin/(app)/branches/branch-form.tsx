"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BranchFormState } from "@/lib/branches/schema";

type Props = {
  action: (prev: BranchFormState, formData: FormData) => Promise<BranchFormState>;
  submitLabel: string;
  branch?: {
    id: string;
    name: string;
    code: string;
    kind: "shop" | "godown";
    address: string | null;
    phone: string | null;
  };
};

export function BranchForm({ action, submitLabel, branch }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const fieldError = (name: string) => state?.fieldErrors?.[name]?.[0];

  return (
    <form action={formAction} className="max-w-md space-y-4">
      {branch && <input type="hidden" name="id" value={branch.id} />}

      <div className="space-y-2">
        <Label htmlFor="name">Name</Label>
        <Input id="name" name="name" defaultValue={branch?.name} required maxLength={100} />
        {fieldError("name") && <p className="text-sm text-destructive">{fieldError("name")}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="code">Code</Label>
        <Input
          id="code"
          name="code"
          defaultValue={branch?.code}
          required
          minLength={2}
          maxLength={8}
          pattern="[A-Za-z0-9]{2,8}"
          className="uppercase"
          aria-describedby="code-hint"
        />
        <p id="code-hint" className="text-xs text-muted-foreground">
          2 to 8 letters or digits. Starts every invoice number, e.g. SHOP-2026-000123.
        </p>
        {fieldError("code") && <p className="text-sm text-destructive">{fieldError("code")}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="kind">Type</Label>
        <select
          id="kind"
          name="kind"
          defaultValue={branch?.kind ?? "shop"}
          className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
        >
          <option value="shop">Shop</option>
          <option value="godown">Godown (warehouse)</option>
        </select>
        {fieldError("kind") && <p className="text-sm text-destructive">{fieldError("kind")}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="address">Address</Label>
        <Input id="address" name="address" defaultValue={branch?.address ?? ""} maxLength={300} />
        {fieldError("address") && (
          <p className="text-sm text-destructive">{fieldError("address")}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="phone">Phone</Label>
        <Input id="phone" name="phone" defaultValue={branch?.phone ?? ""} maxLength={30} />
        {fieldError("phone") && <p className="text-sm text-destructive">{fieldError("phone")}</p>}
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
        <Link href="/admin/branches" className={buttonVariants({ variant: "outline" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
