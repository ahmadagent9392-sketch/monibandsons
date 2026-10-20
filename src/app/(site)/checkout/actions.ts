"use server";

import { z } from "zod";
import {
  checkoutSchema,
  mapCartRows,
  mapPlacedOrder,
  orderRefusal,
  readCartField,
  readCheckoutValues,
  toPlaceOrderCustomer,
  toPlaceOrderLines,
  type CheckoutFormState,
} from "@/lib/orders/order";
import { getPublicEnv } from "@/lib/env";
import { isHoneypotFilled } from "@/lib/site/inquiry";
import { getPickupShops } from "@/lib/site/public-data";
import { createPublicClient } from "@/lib/supabase/public";

const GENERIC = "We could not place your order. Please try again.";

// Public action: no login, so there is no role to check. The anonymous client
// can only call place_order (visitors have no table access), and that function
// re-checks everything and decides prices and totals in the database (009 P4).
// Database text is never shown to a visitor. Never cached.
export async function placeOrder(_prev: CheckoutFormState, formData: FormData): Promise<CheckoutFormState> {
  const values = readCheckoutValues(formData);

  // A filled trap field means a bot: look successful and save nothing (009 P9).
  if (isHoneypotFilled(formData)) {
    return {
      order: {
        id: "",
        number: "",
        totalPaisa: 0,
        phone: "",
        fulfilment: values.fulfilment === "pickup" ? "pickup" : "delivery",
        paymentMethod: values.paymentMethod === "bank_transfer" ? "bank_transfer" : "cod",
        shopName: null,
        deliveryAddress: null,
      },
    };
  }

  const cart = readCartField(formData);
  if (cart.length === 0) return { error: "Your cart is empty.", values };

  const parsed = checkoutSchema.safeParse(values);
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  }

  const client = createPublicClient();
  let result;
  try {
    result = await client.rpc("place_order", {
      p_customer: toPlaceOrderCustomer(parsed.data),
      p_lines: toPlaceOrderLines(cart),
    });
  } catch {
    return { error: GENERIC, values };
  }

  if (result.error) {
    const names = await productNames(client, cart.map((line) => line.productId));
    const refusal = orderRefusal(result.error, names);
    return {
      error: refusal.error,
      ...(refusal.field ? { fieldErrors: { [refusal.field]: [refusal.error] } } : {}),
      ...(refusal.productId ? { productId: refusal.productId } : {}),
      values,
    };
  }

  let order;
  try {
    order = mapPlacedOrder(result.data);
  } catch {
    // The order may have been saved; say so rather than inviting a second one.
    return {
      error: "Your order may have been received, but we could not confirm it. Please call us before ordering again.",
      values,
    };
  }

  return {
    order: {
      ...order,
      phone: parsed.data.phone,
      fulfilment: parsed.data.fulfilment,
      paymentMethod: parsed.data.paymentMethod,
      shopName: parsed.data.branchId ? await shopName(parsed.data.branchId) : null,
      deliveryAddress: parsed.data.deliveryAddress,
    },
  };
}

/** Names of the cart products the catalogue still shows, to name the one that was refused. */
async function productNames(
  client: ReturnType<typeof createPublicClient>,
  ids: string[],
): Promise<Map<string, string>> {
  try {
    const { data, error } = await client.rpc("catalog_cart", { p_ids: ids });
    if (error) return new Map();
    const products = mapCartRows(data, getPublicEnv().NEXT_PUBLIC_SUPABASE_URL);
    return new Map(products.map((product) => [product.id.toLowerCase(), product.name]));
  } catch {
    return new Map();
  }
}

async function shopName(branchId: string): Promise<string | null> {
  try {
    return (await getPickupShops()).find((shop) => shop.id.toLowerCase() === branchId)?.name ?? null;
  } catch {
    return null;
  }
}
