"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { TrackState } from "@/lib/orders/track";
import { HONEYPOT_FIELD } from "@/lib/site/inquiry";
import { TrackResultView } from "./track-result";

type Props = {
  action: (prev: TrackState, formData: FormData) => Promise<TrackState>;
  /** From the confirmation link; the order number only, never the phone (013 P5). */
  initialNumber?: string;
};

/** The tracking form (013): order number + phone, posted as a form so the phone is never in an address. */
export function TrackForm({ action, initialNumber = "" }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const fieldError = (name: "number" | "phone") => state?.fieldErrors?.[name]?.[0];
  // React clears an uncontrolled form after every action; the typed values come back as defaults.
  const values = state?.values;

  return (
    <div className="space-y-8">
      <form action={formAction} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="track-number">Order number</Label>
          <Input
            id="track-number"
            name="number"
            defaultValue={values?.number ?? initialNumber}
            placeholder="WEB-2026-000123"
            required
            maxLength={40}
            autoComplete="off"
            aria-invalid={fieldError("number") ? true : undefined}
          />
          {fieldError("number") && <p className="text-sm text-red-600">{fieldError("number")}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="track-phone">Phone number you gave when ordering</Label>
          <Input
            id="track-phone"
            name="phone"
            type="tel"
            defaultValue={values?.phone ?? ""}
            required
            maxLength={40}
            autoComplete="tel"
            aria-invalid={fieldError("phone") ? true : undefined}
          />
          {fieldError("phone") && <p className="text-sm text-red-600">{fieldError("phone")}</p>}
        </div>

        {/* Trap field for bots: hidden from people and from screen readers. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label htmlFor="track-trap">Leave this field empty</label>
          <input id="track-trap" name={HONEYPOT_FIELD} type="text" tabIndex={-1} autoComplete="off" />
        </div>

        {state?.error && (
          <p role="alert" className="text-sm text-red-600">
            {state.error}
          </p>
        )}

        <Button type="submit" disabled={pending}>
          {pending ? "Looking…" : "Track order"}
        </Button>
      </form>

      {state?.result && <TrackResultView result={state.result} />}
    </div>
  );
}
