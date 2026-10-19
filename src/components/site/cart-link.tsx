"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { cartStore } from "@/lib/orders/cart-store";
import { cartItemCount } from "@/lib/orders/order";

// Header link with the number of units in this browser's cart (009 P10). The
// server always renders it without a count; the count appears after hydration.
export function CartLink() {
  const cart = useSyncExternalStore(cartStore.subscribe, cartStore.getSnapshot, cartStore.getServerSnapshot);
  const count = cartItemCount(cart);

  return (
    <Link
      href="/cart"
      className="text-sm font-medium hover:underline"
      aria-label={count > 0 ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart"}
    >
      Cart{count > 0 && <span aria-hidden="true"> ({count})</span>}
    </Link>
  );
}
