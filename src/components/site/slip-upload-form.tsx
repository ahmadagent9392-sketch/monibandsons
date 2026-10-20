"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SLIP_HELP, SLIP_MAX_BYTES, SLIP_THANKS, type SlipUploadState } from "@/lib/orders/slip";
import { HONEYPOT_FIELD } from "@/lib/site/inquiry";

type Props = {
  action: (prev: SlipUploadState, formData: FormData) => Promise<SlipUploadState>;
  /** Filled in on the order confirmation, where the customer has just typed both. */
  initialNumber?: string;
  initialPhone?: string;
};

/** The payment-slip form: order number, phone and the file (011 D1). Used on the confirmation and on /payment-slip. */
export function SlipUploadForm({ action, initialNumber = "", initialPhone = "" }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [tooBig, setTooBig] = useState(false);
  const fieldError = (name: "number" | "phone" | "file") => state?.fieldErrors?.[name]?.[0];
  // React clears an uncontrolled form after every action; the typed values come back as defaults.
  const values = state?.values;

  if (state?.done) {
    return (
      <div role="status" className="rounded-lg border p-5">
        <p className="font-semibold">{SLIP_THANKS}</p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="slip-number">Order number</Label>
        <Input
          id="slip-number"
          name="number"
          defaultValue={values?.number ?? initialNumber}
          placeholder="WEB-2026-000123"
          required
          maxLength={20}
          autoComplete="off"
          aria-invalid={fieldError("number") ? true : undefined}
        />
        {fieldError("number") && <p className="text-sm text-red-600">{fieldError("number")}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="slip-phone">Phone number you gave when ordering</Label>
        <Input
          id="slip-phone"
          name="phone"
          type="tel"
          defaultValue={values?.phone ?? initialPhone}
          required
          maxLength={20}
          autoComplete="tel"
          aria-invalid={fieldError("phone") ? true : undefined}
        />
        {fieldError("phone") && <p className="text-sm text-red-600">{fieldError("phone")}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="slip-file">Payment slip</Label>
        <Input
          id="slip-file"
          name="file"
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          required
          onChange={(event) => setTooBig((event.target.files?.[0]?.size ?? 0) > SLIP_MAX_BYTES)}
          aria-invalid={fieldError("file") || tooBig ? true : undefined}
        />
        <p className="text-xs text-muted-foreground">{SLIP_HELP}</p>
        {tooBig && <p className="text-sm text-red-600">That file is too big. The limit is 5 MB.</p>}
        {fieldError("file") && <p className="text-sm text-red-600">{fieldError("file")}</p>}
      </div>

      {/* Trap field for bots: hidden from people and from screen readers. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="slip-trap">Leave this field empty</label>
        <input id="slip-trap" name={HONEYPOT_FIELD} type="text" tabIndex={-1} autoComplete="off" />
      </div>

      {state?.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}

      <Button type="submit" disabled={pending || tooBig}>
        {pending ? "Uploading…" : "Upload slip"}
      </Button>
    </form>
  );
}
