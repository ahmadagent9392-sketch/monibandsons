"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { getPublicEnv } from "@/lib/env";
import { cartStore } from "@/lib/orders/cart-store";
import { mapCartRows, type CartLine, type CartProduct } from "@/lib/orders/order";
import { createPublicClient } from "@/lib/supabase/public";

const noop = () => () => {};

export type CartProducts =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; products: CartProduct[] };

/**
 * This browser's cart plus fresh names, prices and stock from catalog_cart,
 * read as an anonymous visitor (009 P1). `hydrated` is false on the server and
 * in the first client render, so pages can show "loading" instead of a cart
 * that looks empty.
 */
export function useCart(): { hydrated: boolean; cart: CartLine[]; products: CartProducts } {
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const cart = useSyncExternalStore(cartStore.subscribe, cartStore.getSnapshot, cartStore.getServerSnapshot);
  const key = cart.map((line) => line.productId).join(",");
  const [loaded, setLoaded] = useState<{ key: string; result: CartProducts } | null>(null);

  useEffect(() => {
    if (key === "") return;
    let current = true;
    const supabaseUrl = getPublicEnv().NEXT_PUBLIC_SUPABASE_URL;
    createPublicClient()
      .rpc("catalog_cart", { p_ids: key.split(",") })
      .then(({ data, error }) => {
        if (!current) return;
        if (error) {
          setLoaded({ key, result: { status: "failed" } });
          return;
        }
        try {
          setLoaded({ key, result: { status: "ready", products: mapCartRows(data, supabaseUrl) } });
        } catch {
          setLoaded({ key, result: { status: "failed" } });
        }
      });
    return () => {
      current = false;
    };
  }, [key]);

  const products: CartProducts =
    key === "" ? { status: "ready", products: [] } : loaded?.key === key ? loaded.result : { status: "loading" };
  return { hydrated, cart, products };
}
