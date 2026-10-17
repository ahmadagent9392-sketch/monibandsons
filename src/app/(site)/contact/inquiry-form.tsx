"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  HONEYPOT_FIELD,
  INQUIRY_LIMITS,
  INQUIRY_TOPICS,
  type InquiryFormState,
} from "@/lib/site/inquiry";

type Props = {
  action: (prev: InquiryFormState, formData: FormData) => Promise<InquiryFormState>;
};

export function InquiryForm({ action }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const fieldError = (name: string) => state?.fieldErrors?.[name]?.[0];
  // React clears an uncontrolled form after every action; handing the typed
  // values back as defaults keeps them when something needs fixing.
  const values = state?.values;

  if (state?.success) {
    return (
      <div role="status" className="rounded-lg border p-5">
        <p className="font-semibold">Thank you, your message was sent.</p>
        <p className="mt-1 text-sm text-muted-foreground">We will get back to you on the phone number you gave.</p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="name">Your name</Label>
        <Input
          id="name"
          name="name"
          defaultValue={values?.name}
          required
          maxLength={INQUIRY_LIMITS.name}
          autoComplete="name"
          aria-invalid={fieldError("name") ? true : undefined}
        />
        {fieldError("name") && <p className="text-sm text-red-600">{fieldError("name")}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="phone">Phone</Label>
        <Input
          id="phone"
          name="phone"
          type="tel"
          defaultValue={values?.phone}
          required
          maxLength={20}
          autoComplete="tel"
          aria-invalid={fieldError("phone") ? true : undefined}
        />
        {fieldError("phone") && <p className="text-sm text-red-600">{fieldError("phone")}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="email">Email (optional)</Label>
        <Input
          id="email"
          name="email"
          type="email"
          defaultValue={values?.email}
          maxLength={INQUIRY_LIMITS.email}
          autoComplete="email"
          aria-invalid={fieldError("email") ? true : undefined}
        />
        {fieldError("email") && <p className="text-sm text-red-600">{fieldError("email")}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="topic">Topic</Label>
        <select
          id="topic"
          name="topic"
          defaultValue={values?.topic ?? "general"}
          className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
        >
          {INQUIRY_TOPICS.map((topic) => (
            <option key={topic.value} value={topic.value}>
              {topic.label}
            </option>
          ))}
        </select>
        {fieldError("topic") && <p className="text-sm text-red-600">{fieldError("topic")}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="message">Message</Label>
        <textarea
          id="message"
          name="message"
          defaultValue={values?.message}
          required
          maxLength={INQUIRY_LIMITS.message}
          rows={5}
          aria-invalid={fieldError("message") ? true : undefined}
          className="w-full rounded-md border bg-transparent px-3 py-2 text-sm"
        />
        {fieldError("message") && <p className="text-sm text-red-600">{fieldError("message")}</p>}
      </div>

      {/* Trap field for bots (007 P3): hidden from people and from screen readers. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor={HONEYPOT_FIELD}>Leave this field empty</label>
        <input id={HONEYPOT_FIELD} name={HONEYPOT_FIELD} type="text" tabIndex={-1} autoComplete="off" />
      </div>

      {state?.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}

      <Button type="submit" disabled={pending}>
        {pending ? "Sending…" : "Send message"}
      </Button>
    </form>
  );
}
