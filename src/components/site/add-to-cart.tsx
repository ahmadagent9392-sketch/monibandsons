"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cartStore } from "@/lib/orders/cart-store";
import { addToCart, ORDER_LIMITS, parseQuantity } from "@/lib/orders/order";

type Message = { kind: "ok" | "error"; text: string } | null;

// Shown on the product page for in-stock products only (009 D4). The cart lives
// in this browser (009 P1); nothing is reserved.
export function AddToCart({ productId }: { productId: string }) {
  const inputId = useId();
  const [quantity, setQuantity] = useState("1");
  const [message, setMessage] = useState<Message>(null);

  function add() {
    const amount = parseQuantity(quantity);
    if (amount === null) {
      setMessage({ kind: "error", text: `Enter a whole number from 1 to ${ORDER_LIMITS.quantity}.` });
      return;
    }
    const result = addToCart(cartStore.read(), productId, amount);
    if ("error" in result) {
      setMessage({
        kind: "error",
        text: `Your cart already has ${ORDER_LIMITS.lines} different products. Place that order first, or remove something.`,
      });
      return;
    }
    const saved = cartStore.write(result.cart);
    setMessage({
      kind: "ok",
      text: result.capped
        ? `Added. The most you can order online is ${ORDER_LIMITS.quantity} of one product.`
        : saved
          ? "Added to your cart."
          : "Added. Your browser does not let us keep the cart, so it will be lost if you close this page.",
    });
    setQuantity("1");
  }

  return (
    <div className="space-y-2">
      <div className="flex items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor={inputId}>Quantity</Label>
          <Input
            id={inputId}
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={3}
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            className="w-24"
            aria-invalid={message?.kind === "error" ? true : undefined}
          />
        </div>
        <Button type="button" onClick={add}>
          Add to cart
        </Button>
      </div>
      <p role="status" aria-live="polite" className={message?.kind === "error" ? "text-sm text-red-600" : "text-sm"}>
        {message?.text}
        {message?.kind === "ok" && (
          <>
            {" "}
            <Link href="/cart" className="font-medium underline">
              View cart
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
