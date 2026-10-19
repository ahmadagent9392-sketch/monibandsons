import type { Metadata } from "next";
import { CartView } from "./cart-view";

// The cart is personal and lives in the browser (009 P1, P10): not cached on
// the server, not indexed, not in the sitemap.
export const metadata: Metadata = {
  title: "Your cart",
  robots: { index: false, follow: false },
};

export default function CartPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold">Your cart</h1>
      <CartView />
    </main>
  );
}
