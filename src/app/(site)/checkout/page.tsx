import type { Metadata } from "next";
import { Suspense } from "react";
import { getPickupShops } from "@/lib/site/public-data";
import type { PickupShop } from "@/lib/orders/order";
import { uploadPaymentSlip } from "../payment-slip/actions";
import { placeOrder } from "./actions";
import { CheckoutForm } from "./checkout-form";

// Personal page (009 P10): not indexed, not in the sitemap. The pickup shops
// are cached for about 5 minutes; the cart and the form live in the browser.
export const metadata: Metadata = {
  title: "Checkout",
  robots: { index: false, follow: false },
};

async function CheckoutWithShops() {
  let shops: PickupShop[] | null;
  try {
    shops = await getPickupShops();
  } catch {
    // Delivery still works; the form says pickup is not available right now.
    shops = null;
  }
  return <CheckoutForm action={placeOrder} slipAction={uploadPaymentSlip} shops={shops} />;
}

export default function CheckoutPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold">Checkout</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <CheckoutWithShops />
      </Suspense>
    </main>
  );
}
