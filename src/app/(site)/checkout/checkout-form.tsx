"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { useCart } from "@/components/site/use-cart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BANK } from "@/content/site";
import { formatPaisa } from "@/lib/money";
import { cartStore } from "@/lib/orders/cart-store";
import {
  buildCartView,
  FULFILMENTS,
  ORDER_LIMITS,
  PAYMENT_METHODS,
  type CheckoutFormState,
  type PickupShop,
} from "@/lib/orders/order";
import { SlipUploadForm } from "@/components/site/slip-upload-form";
import { HONEYPOT_FIELD } from "@/lib/site/inquiry";
import type { SlipUploadState } from "@/lib/orders/slip";
import { trackHref } from "@/lib/orders/track";

type Props = {
  action: (prev: CheckoutFormState, formData: FormData) => Promise<CheckoutFormState>;
  /** Saves a bank-transfer slip (011); used on the confirmation. */
  slipAction: (prev: SlipUploadState, formData: FormData) => Promise<SlipUploadState>;
  /** Null when the shop list could not be loaded; pickup is then not offered. */
  shops: PickupShop[] | null;
};

type SummaryLine = { name: string; quantity: number };

const textareaClass =
  "w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export function CheckoutForm({ action, slipAction, shops }: Props) {
  const { hydrated, cart, products } = useCart();
  // What was in the cart when the order was sent, for the confirmation: the
  // cart itself is emptied once the order is placed.
  const submitted = useRef<SummaryLine[]>([]);
  const [summary, setSummary] = useState<SummaryLine[]>([]);
  const [state, formAction, pending] = useActionState(async (prev: CheckoutFormState, formData: FormData) => {
    const result = await action(prev, formData);
    if (result?.order) setSummary(submitted.current);
    return result;
  }, undefined);
  const [fulfilment, setFulfilment] = useState<string>("");
  const ids = { trap: useId() };

  const placed = state?.order;
  useEffect(() => {
    if (placed) cartStore.clear();
  }, [placed]);

  if (placed) return <Confirmation order={placed} lines={summary} slipAction={slipAction} />;

  if (!hydrated || products.status === "loading") {
    return <p className="text-sm text-muted-foreground">Loading your cart…</p>;
  }
  if (cart.length === 0) {
    return (
      <div className="space-y-3">
        <p>Your cart is empty.</p>
        <Link href="/products" className="text-sm font-medium underline">
          Browse products
        </Link>
      </div>
    );
  }
  if (products.status === "failed") {
    return (
      <p role="alert" className="text-sm">
        We could not load the latest prices right now. Please reload the page in a moment.
      </p>
    );
  }

  const view = buildCartView(cart, products.products);
  if (!view.canCheckout) {
    return (
      <div className="space-y-3">
        <p role="alert">Some products in your cart cannot be ordered any more.</p>
        <Link href="/cart" className="text-sm font-medium underline">
          Back to your cart
        </Link>
      </div>
    );
  }

  const values = state?.values;
  const fieldError = (name: string) => state?.fieldErrors?.[name]?.[0];
  const chosen = fulfilment || values?.fulfilment || "";
  const pickupAvailable = shops !== null && shops.length > 0;

  return (
    <div className="space-y-8">
      <section aria-labelledby="summary-heading" className="rounded-lg border p-4">
        <h2 id="summary-heading" className="mb-3 font-semibold">
          Your order
        </h2>
        <ul className="space-y-1 text-sm">
          {view.lines.map((line) =>
            line.status === "ok" ? (
              <li key={line.productId} className="flex justify-between gap-4">
                <span>
                  {line.product.name} × {line.quantity}
                </span>
                <span>Rs {formatPaisa(line.lineTotalPaisa)}</span>
              </li>
            ) : null,
          )}
        </ul>
        <p className="mt-3 flex justify-between border-t pt-3 font-semibold">
          <span>Total</span>
          <span>Rs {formatPaisa(view.totalPaisa)}</span>
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          The price is checked again when you place the order. Delivery charges, if any, are confirmed by our staff by
          phone.{" "}
          <Link href="/cart" className="underline">
            Change your cart
          </Link>
        </p>
      </section>

      <form
        action={(formData) => {
          submitted.current = view.lines.flatMap((line) =>
            line.status === "ok" ? [{ name: line.product.name, quantity: line.quantity }] : [],
          );
          formAction(formData);
        }}
        className="space-y-5"
        noValidate
      >
        <input type="hidden" name="cart" value={JSON.stringify(cart)} />
        {/* Hidden trap field (009 P9): people never see it, bots fill it. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor={ids.trap}>Leave this empty</label>
          <input id={ids.trap} name={HONEYPOT_FIELD} type="text" tabIndex={-1} autoComplete="off" />
        </div>

        <div className="space-y-2">
          <Label htmlFor="name">Your name</Label>
          <Input
            id="name"
            name="name"
            defaultValue={values?.name}
            required
            maxLength={ORDER_LIMITS.name}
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
            maxLength={ORDER_LIMITS.email}
            autoComplete="email"
            aria-invalid={fieldError("email") ? true : undefined}
          />
          {fieldError("email") && <p className="text-sm text-red-600">{fieldError("email")}</p>}
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Pickup or delivery</legend>
          {FULFILMENTS.map((option) => {
            const disabled = option.value === "pickup" && !pickupAvailable;
            return (
              <label key={option.value} className="flex items-center gap-2 text-sm">
                {/* Uncontrolled: React resets the form after each submit, which
                    would silently untick a controlled radio. The submitted
                    choice comes back in `values` as the default. */}
                <input
                  type="radio"
                  name="fulfilment"
                  value={option.value}
                  defaultChecked={values?.fulfilment === option.value}
                  disabled={disabled}
                  onChange={() => setFulfilment(option.value)}
                />
                {option.label}
                {disabled && <span className="text-muted-foreground">(not available right now)</span>}
              </label>
            );
          })}
          {fieldError("fulfilment") && <p className="text-sm text-red-600">{fieldError("fulfilment")}</p>}
        </fieldset>

        {chosen === "pickup" && pickupAvailable && (
          <div className="space-y-2">
            <Label htmlFor="branchId">Shop to collect from</Label>
            <select
              id="branchId"
              name="branchId"
              defaultValue={values?.branchId ?? ""}
              className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
              aria-invalid={fieldError("branchId") ? true : undefined}
            >
              <option value="">Choose a shop</option>
              {shops.map((shop) => (
                <option key={shop.id} value={shop.id}>
                  {shop.address ? `${shop.name}: ${shop.address}` : shop.name}
                </option>
              ))}
            </select>
            {fieldError("branchId") && <p className="text-sm text-red-600">{fieldError("branchId")}</p>}
          </div>
        )}

        {chosen === "delivery" && (
          <div className="space-y-2">
            <Label htmlFor="deliveryAddress">Delivery address</Label>
            <textarea
              id="deliveryAddress"
              name="deliveryAddress"
              rows={3}
              defaultValue={values?.deliveryAddress}
              maxLength={ORDER_LIMITS.address}
              autoComplete="street-address"
              className={textareaClass}
              aria-invalid={fieldError("deliveryAddress") ? true : undefined}
            />
            {fieldError("deliveryAddress") && (
              <p className="text-sm text-red-600">{fieldError("deliveryAddress")}</p>
            )}
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Payment</legend>
          {PAYMENT_METHODS.map((option) => (
            <label key={option.value} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="paymentMethod"
                value={option.value}
                defaultChecked={values?.paymentMethod === option.value}
              />
              {option.label}
            </label>
          ))}
          {fieldError("paymentMethod") && <p className="text-sm text-red-600">{fieldError("paymentMethod")}</p>}
        </fieldset>

        <div className="space-y-2">
          <Label htmlFor="note">Note for our staff (optional)</Label>
          <textarea
            id="note"
            name="note"
            rows={2}
            defaultValue={values?.note}
            maxLength={ORDER_LIMITS.note}
            className={textareaClass}
            aria-invalid={fieldError("note") ? true : undefined}
          />
          {fieldError("note") && <p className="text-sm text-red-600">{fieldError("note")}</p>}
        </div>

        {state?.error && !state.fieldErrors && (
          <p role="alert" className="text-sm text-red-600">
            {state.error}
          </p>
        )}
        {state?.fieldErrors && (
          <p role="alert" className="text-sm text-red-600">
            Please check the fields marked above.
          </p>
        )}

        <Button type="submit" disabled={pending}>
          {pending ? "Placing your order…" : "Place order"}
        </Button>
      </form>
    </div>
  );
}

function Confirmation({
  order,
  lines,
  slipAction,
}: {
  order: NonNullable<NonNullable<CheckoutFormState>["order"]>;
  lines: SummaryLine[];
  slipAction: Props["slipAction"];
}) {
  return (
    <div role="status" className="space-y-5 rounded-lg border p-5">
      <div>
        <p className="text-lg font-semibold">Thank you, your order was received.</p>
        {order.number && (
          <p className="mt-1">
            Your order number is <strong className="font-mono">{order.number}</strong>. Please keep it.
          </p>
        )}
      </div>

      {lines.length > 0 && (
        <ul className="space-y-1 text-sm">
          {lines.map((line) => (
            <li key={line.name}>
              {line.name} × {line.quantity}
            </li>
          ))}
        </ul>
      )}
      {order.number && <p className="font-semibold">Total: Rs {formatPaisa(order.totalPaisa)}</p>}

      <p className="text-sm">
        {order.fulfilment === "pickup"
          ? `Pickup from ${order.shopName ?? "the shop you chose"}.`
          : `Delivery to: ${order.deliveryAddress ?? "the address you gave"}.`}{" "}
        Our staff will call you to confirm the order
        {order.fulfilment === "delivery" ? " and any delivery charges" : ""}.
      </p>

      {order.paymentMethod === "bank_transfer" ? (
        <div className="space-y-1 rounded-md bg-muted p-4 text-sm">
          <p className="font-medium">Please pay by bank transfer to:</p>
          <p>Bank: {BANK.bank}</p>
          <p>Account title: {BANK.accountTitle}</p>
          <p>Account number: {BANK.accountNumber}</p>
          <p className="pt-2">
            Use your order number as the reference. After you pay, upload your payment slip below, or later from
            the &ldquo;Upload payment slip&rdquo; page. We will check it and call you.
          </p>
        </div>
      ) : (
        <p className="text-sm">
          You pay in cash {order.fulfilment === "pickup" ? "when you collect the order" : "on delivery"}.
        </p>
      )}

      {order.paymentMethod === "bank_transfer" && order.number && (
        <div className="space-y-2">
          <p className="font-medium">Upload your payment slip</p>
          <SlipUploadForm action={slipAction} initialNumber={order.number} initialPhone={order.phone} />
        </div>
      )}

      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {order.number && (
          <Link href={trackHref(order.number)} className="text-sm font-medium underline">
            Track your order
          </Link>
        )}
        <Link href="/products" className="text-sm font-medium underline">
          Continue shopping
        </Link>
      </div>
    </div>
  );
}
