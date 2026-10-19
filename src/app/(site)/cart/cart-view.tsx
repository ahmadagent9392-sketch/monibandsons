"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getPublicEnv } from "@/lib/env";
import { formatPaisa } from "@/lib/money";
import { cartStore } from "@/lib/orders/cart-store";
import {
  buildCartView,
  mapCartRows,
  ORDER_LIMITS,
  parseQuantity,
  removeFromCart,
  setCartQuantity,
  type CartLine,
  type CartProduct,
  type CartViewLine,
} from "@/lib/orders/order";
import { createPublicClient } from "@/lib/supabase/public";

type Loaded = { key: string; products: CartProduct[] } | { key: string; failed: true };

const noop = () => () => {};

// The cart in this browser (009 P1), with names, prices and stock read fresh
// through catalog_cart as an anonymous visitor. Nothing here is cached.
export function CartView() {
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const cart = useSyncExternalStore(cartStore.subscribe, cartStore.getSnapshot, cartStore.getServerSnapshot);
  const key = cart.map((line) => line.productId).join(",");
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (key === "") return;
    let current = true;
    const ids = key.split(",");
    const supabaseUrl = getPublicEnv().NEXT_PUBLIC_SUPABASE_URL;
    createPublicClient()
      .rpc("catalog_cart", { p_ids: ids })
      .then(({ data, error }) => {
        if (!current) return;
        if (error) {
          setLoaded({ key, failed: true });
          return;
        }
        try {
          setLoaded({ key, products: mapCartRows(data, supabaseUrl) });
        } catch {
          setLoaded({ key, failed: true });
        }
      });
    return () => {
      current = false;
    };
  }, [key]);

  if (!hydrated) return <p className="text-sm text-muted-foreground">Loading your cart…</p>;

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

  if (!loaded || loaded.key !== key) return <p className="text-sm text-muted-foreground">Loading your cart…</p>;

  if ("failed" in loaded) {
    return (
      <p role="alert" className="text-sm">
        We could not load the latest prices right now. Please reload the page in a moment.
      </p>
    );
  }

  const view = buildCartView(cart, loaded.products);
  const blocked = view.lines.some((line) => line.status !== "ok");

  return (
    <div className="space-y-6">
      <ul className="divide-y rounded-lg border">
        {view.lines.map((line) => (
          <CartRow key={line.productId} line={line} cart={cart} />
        ))}
      </ul>

      <div className="flex flex-col items-end gap-3">
        <p className="text-lg font-semibold">
          Total: Rs {formatPaisa(view.totalPaisa)}
        </p>
        <p className="text-sm text-muted-foreground">
          Delivery charges, if any, are confirmed by our staff by phone.
        </p>
        {blocked && (
          <p role="alert" className="text-sm text-red-600">
            Please remove the products marked above before you check out.
          </p>
        )}
        {view.canCheckout ? (
          <Link href="/checkout" className={buttonVariants()}>
            Checkout
          </Link>
        ) : (
          <Button disabled>Checkout</Button>
        )}
      </div>
    </div>
  );
}

function CartRow({ line, cart }: { line: CartViewLine; cart: CartLine[] }) {
  const remove = () => cartStore.write(removeFromCart(cart, line.productId));
  const product = line.status === "unavailable" ? null : line.product;

  return (
    <li className="flex flex-wrap items-center gap-4 p-4">
      <div className="relative size-16 shrink-0 overflow-hidden rounded border bg-muted">
        {product?.imageUrl && (
          <Image src={product.imageUrl} alt="" fill sizes="64px" className="object-cover" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        {product ? (
          <Link href={`/products/${product.slug}`} className="font-medium hover:underline">
            {product.name}
          </Link>
        ) : (
          <p className="font-medium">This product is no longer available</p>
        )}
        {product && (
          <p className="text-sm text-muted-foreground">
            Rs {formatPaisa(product.pricePaisa)} / {product.unit}
          </p>
        )}
        {line.status === "out_of_stock" && <p className="text-sm text-red-600">Out of stock: please remove it.</p>}
        {line.status === "unavailable" && <p className="text-sm text-red-600">Please remove it from your cart.</p>}
      </div>

      {line.status === "ok" && (
        <QuantityBox productId={line.productId} quantity={line.quantity} cart={cart} name={line.product.name} />
      )}
      {line.status === "ok" && (
        <p className="w-28 text-right font-medium">Rs {formatPaisa(line.lineTotalPaisa)}</p>
      )}

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={remove}
        aria-label={`Remove ${product?.name ?? "unavailable product"} from your cart`}
      >
        Remove
      </Button>
    </li>
  );
}

function QuantityBox({
  productId,
  quantity,
  cart,
  name,
}: {
  productId: string;
  quantity: number;
  cart: CartLine[];
  name: string;
}) {
  // Typed text is kept here until it is a valid quantity, so the box can be
  // cleared while typing without changing the cart.
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? String(quantity);
  const invalid = text !== null && parseQuantity(text) === null;

  return (
    <div>
      <Input
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={3}
        value={shown}
        aria-label={`Quantity of ${name}`}
        aria-invalid={invalid ? true : undefined}
        className="w-20"
        onChange={(event) => {
          const value = event.target.value;
          const parsed = parseQuantity(value);
          if (parsed === null) {
            setText(value);
          } else {
            setText(null);
            cartStore.write(setCartQuantity(cart, productId, parsed));
          }
        }}
        onBlur={() => setText(null)}
      />
      {invalid && <p className="mt-1 text-xs text-red-600">1 to {ORDER_LIMITS.quantity}</p>}
    </div>
  );
}
