import { z } from "zod";
import type { StaffRole } from "@/lib/auth/permissions";
import { productImageUrl } from "@/lib/catalog/images";

// Cart and order rules (009). Pure, no I/O. They mirror place_order and the
// table checks on `orders`, so a clean cart and form never reach a database
// refusal. The database stays the real guard: it re-checks everything and
// decides prices and totals (009 P4).

export const ORDER_LIMITS = {
  name: 100,
  email: 200,
  address: 500,
  note: 500,
  quantity: 999,
  lines: 30,
  reason: 500,
} as const;

export const PHONE_PATTERN = /^[0-9+ -]{7,20}$/;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const FULFILMENTS = [
  { value: "pickup", label: "Pickup from a shop" },
  { value: "delivery", label: "Delivery" },
] as const;
export type Fulfilment = (typeof FULFILMENTS)[number]["value"];

export const PAYMENT_METHODS = [
  { value: "cod", label: "Cash on delivery" },
  { value: "bank_transfer", label: "Bank transfer" },
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]["value"];

export const ORDER_STATUSES = [
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "processing", label: "Processing" },
  { value: "ready", label: "Ready" },
  { value: "dispatched", label: "Dispatched" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number]["value"];

const labelOf = (list: readonly { value: string; label: string }[], value: string) =>
  list.find((item) => item.value === value)?.label ?? value;

export const fulfilmentLabel = (value: string) => labelOf(FULFILMENTS, value);
export const paymentLabel = (value: string) => labelOf(PAYMENT_METHODS, value);
export const statusLabel = (value: string) => labelOf(ORDER_STATUSES, value);

// ---------------------------------------------------------------------------
// Cart (009 P1, P2): product ids and whole quantities only. Names, prices and
// stock are always read fresh.

export type CartLine = { productId: string; quantity: number };

const cartLineSchema = z.object({
  productId: z.uuid(),
  quantity: z.number().int().min(1).max(ORDER_LIMITS.quantity),
});

/** "3" -> 3. Only whole numbers from 1 to 999; anything else is null. */
export function parseQuantity(text: string): number | null {
  const value = text.trim();
  if (!/^[0-9]{1,3}$/.test(value)) return null;
  const quantity = Number(value);
  return quantity >= 1 && quantity <= ORDER_LIMITS.quantity ? quantity : null;
}

/**
 * A cart read back from browser storage, made safe: bad entries are dropped,
 * the same product twice is merged (capped at 999), ids are lower-cased, and at
 * most 30 products are kept, in the order they were first added.
 */
export function normaliseCart(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return [];
  const lines: CartLine[] = [];
  for (const entry of raw) {
    const parsed = cartLineSchema.safeParse(entry);
    if (!parsed.success) continue;
    const productId = parsed.data.productId.toLowerCase();
    const existing = lines.find((line) => line.productId === productId);
    if (existing) {
      existing.quantity = Math.min(ORDER_LIMITS.quantity, existing.quantity + parsed.data.quantity);
    } else if (lines.length < ORDER_LIMITS.lines) {
      lines.push({ productId, quantity: parsed.data.quantity });
    }
  }
  return lines;
}

export type AddToCartResult = { cart: CartLine[]; capped: boolean } | { cart: CartLine[]; error: "cart_full" };

/** Add a quantity of a product. A product already in the cart gets the quantities added (up to 999). */
export function addToCart(cart: CartLine[], productId: string, quantity: number): AddToCartResult {
  const id = productId.toLowerCase();
  const existing = cart.find((line) => line.productId === id);
  if (!existing && cart.length >= ORDER_LIMITS.lines) return { cart, error: "cart_full" };
  const wanted = (existing?.quantity ?? 0) + quantity;
  const next = Math.min(ORDER_LIMITS.quantity, wanted);
  const updated = existing
    ? cart.map((line) => (line.productId === id ? { ...line, quantity: next } : line))
    : [...cart, { productId: id, quantity: next }];
  return { cart: updated, capped: next < wanted };
}

/** Set one product's quantity (1 to 999). An unknown product leaves the cart as it is. */
export function setCartQuantity(cart: CartLine[], productId: string, quantity: number): CartLine[] {
  const id = productId.toLowerCase();
  const next = Math.max(1, Math.min(ORDER_LIMITS.quantity, Math.trunc(quantity)));
  return cart.map((line) => (line.productId === id ? { ...line, quantity: next } : line));
}

export function removeFromCart(cart: CartLine[], productId: string): CartLine[] {
  const id = productId.toLowerCase();
  return cart.filter((line) => line.productId !== id);
}

/** Total number of units, for the header link. */
export function cartItemCount(cart: CartLine[]): number {
  return cart.reduce((sum, line) => sum + line.quantity, 0);
}

// ---------------------------------------------------------------------------
// Cart view: the cart joined with fresh rows from catalog_cart.

export type CartProduct = {
  id: string;
  slug: string;
  name: string;
  unit: string;
  pricePaisa: number;
  imageUrl: string | null;
  inStock: boolean;
};

const cartRow = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  unit: z.string(),
  retail_price_paisa: z.number().int().nonnegative(),
  image_path: z.string().nullable(),
  in_stock: z.boolean(),
});

/** Rows from `catalog_cart`. Throws on an unexpected shape. */
export function mapCartRows(rows: unknown, supabaseUrl: string): CartProduct[] {
  return z
    .array(cartRow)
    .parse(rows ?? [])
    .map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      unit: row.unit,
      pricePaisa: row.retail_price_paisa,
      imageUrl: row.image_path ? productImageUrl(supabaseUrl, row.image_path) : null,
      inStock: row.in_stock,
    }));
}

export type CartViewLine =
  | { status: "ok"; productId: string; quantity: number; product: CartProduct; lineTotalPaisa: number }
  | { status: "out_of_stock"; productId: string; quantity: number; product: CartProduct }
  | { status: "unavailable"; productId: string; quantity: number };

export type CartView = {
  lines: CartViewLine[];
  /** Sum of the lines that can be ordered (no fee, no discount, 009 D2). */
  totalPaisa: number;
  /** True when there is at least one line and every line can be ordered. */
  canCheckout: boolean;
};

/**
 * Join the cart with fresh product rows. A product the catalogue no longer
 * returns is "unavailable" (inactive, hidden or gone, 009 P1); one that is out
 * of stock cannot be ordered either (009 D4). Line total = price x quantity.
 */
export function buildCartView(cart: CartLine[], products: CartProduct[]): CartView {
  const byId = new Map(products.map((product) => [product.id.toLowerCase(), product]));
  const lines: CartViewLine[] = cart.map((line) => {
    const product = byId.get(line.productId);
    if (!product) return { status: "unavailable", productId: line.productId, quantity: line.quantity };
    if (!product.inStock) return { status: "out_of_stock", productId: line.productId, quantity: line.quantity, product };
    return {
      status: "ok",
      productId: line.productId,
      quantity: line.quantity,
      product,
      lineTotalPaisa: product.pricePaisa * line.quantity,
    };
  });
  const totalPaisa = lines.reduce((sum, line) => sum + (line.status === "ok" ? line.lineTotalPaisa : 0), 0);
  return {
    lines,
    totalPaisa,
    canCheckout: lines.length > 0 && lines.every((line) => line.status === "ok"),
  };
}

// ---------------------------------------------------------------------------
// Checkout form (009 P3).

export type PickupShop = { id: string; name: string; address: string | null };

const shopRow = z.object({ id: z.uuid(), name: z.string(), address: z.string().nullable() });

/** Rows from `site_pickup_shops`. Throws on an unexpected shape. */
export function mapPickupShopRows(rows: unknown): PickupShop[] {
  return z.array(shopRow).parse(rows ?? []);
}

const raw = (value: unknown) => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {});
const hasText = (value: unknown) => typeof value === "string" && value.trim() !== "";

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((v) => (v === "" ? null : v));

export const checkoutSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Please enter your name")
      .max(ORDER_LIMITS.name, `Use at most ${ORDER_LIMITS.name} characters`),
    phone: z
      .string()
      .trim()
      .regex(PHONE_PATTERN, "Enter a phone number of 7 to 20 digits (spaces, + and - are fine)"),
    email: z
      .string()
      .trim()
      .max(ORDER_LIMITS.email, `Use at most ${ORDER_LIMITS.email} characters`)
      .refine((v) => v === "" || EMAIL_PATTERN.test(v), "Enter a valid email address or leave it empty")
      .transform((v) => (v === "" ? null : v)),
    fulfilment: z.enum(["pickup", "delivery"], { error: "Choose pickup or delivery" }),
    branchId: z.string().trim(),
    deliveryAddress: optionalText(ORDER_LIMITS.address, `Use at most ${ORDER_LIMITS.address} characters`),
    paymentMethod: z.enum(["cod", "bank_transfer"], { error: "Choose how you will pay" }),
    note: optionalText(ORDER_LIMITS.note, `Use at most ${ORDER_LIMITS.note} characters`),
  })
  // `when` runs these checks even when another field already has an error, so
  // every problem is shown at once (Zod skips refinements otherwise). The
  // value may then be only partly parsed, hence the defensive reads.
  .refine((value) => value.fulfilment !== "pickup" || z.uuid().safeParse(value.branchId).success, {
    path: ["branchId"],
    message: "Choose the shop you will collect from",
    when: ({ value }) => raw(value).fulfilment === "pickup",
  })
  .refine((value) => value.fulfilment !== "delivery" || hasText(value.deliveryAddress), {
    path: ["deliveryAddress"],
    message: "Please enter the delivery address",
    when: ({ value }) => raw(value).fulfilment === "delivery",
  })
  .transform((value) => ({
    ...value,
    // Only the field that belongs to the choice is kept (place_order does the same).
    branchId: value.fulfilment === "pickup" ? value.branchId.toLowerCase() : null,
    deliveryAddress: value.fulfilment === "delivery" ? value.deliveryAddress : null,
  }));

export type CheckoutInput = z.infer<typeof checkoutSchema>;

/** The `p_customer` argument of place_order. */
export function toPlaceOrderCustomer(input: CheckoutInput) {
  return {
    name: input.name,
    phone: input.phone,
    email: input.email,
    fulfilment: input.fulfilment,
    branch_id: input.branchId,
    delivery_address: input.deliveryAddress,
    payment_method: input.paymentMethod,
    note: input.note,
  };
}

/** The `p_lines` argument of place_order. */
export function toPlaceOrderLines(cart: CartLine[]) {
  return cart.map((line) => ({ product_id: line.productId, quantity: line.quantity }));
}

export type CheckoutValues = Record<
  "name" | "phone" | "email" | "fulfilment" | "branchId" | "deliveryAddress" | "paymentMethod" | "note",
  string
>;

/**
 * The visible fields as plain strings (missing = empty), handed back so a
 * failed submit does not clear the form. Textarea line breaks (CRLF) become a
 * single "\n", so the limits match what the visitor typed.
 */
export function readCheckoutValues(formData: FormData): CheckoutValues {
  const text = (key: keyof CheckoutValues) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  return {
    name: text("name"),
    phone: text("phone"),
    email: text("email"),
    fulfilment: text("fulfilment"),
    branchId: text("branchId"),
    deliveryAddress: text("deliveryAddress").replace(/\r\n?/g, "\n"),
    paymentMethod: text("paymentMethod"),
    note: text("note").replace(/\r\n?/g, "\n"),
  };
}

/** The cart sent with the form as JSON in a hidden field. Junk gives an empty cart. */
export function readCartField(formData: FormData, field = "cart"): CartLine[] {
  const value = formData.get(field);
  if (typeof value !== "string") return [];
  try {
    return normaliseCart(JSON.parse(value));
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// place_order results and refusals.

export type PlacedOrder = { id: string; number: string; totalPaisa: number };

const placedRow = z.object({
  order_id: z.uuid(),
  order_number: z.string().regex(/^WEB-[0-9]{4}-[0-9]{6}$/),
  order_total_paisa: z.coerce.number().int().nonnegative(),
});

/** The single row place_order returns. Throws on anything else. */
export function mapPlacedOrder(rows: unknown): PlacedOrder {
  const [row] = z.array(placedRow).length(1).parse(rows);
  return { id: row.order_id, number: row.order_number, totalPaisa: row.order_total_paisa };
}

export type OrderRefusal = {
  error: string;
  /** The form field to show the message next to, when there is one. */
  field?: keyof CheckoutValues;
  /** The product the refusal is about (product_unavailable, out_of_stock). */
  productId?: string;
};

const GENERIC = "We could not place your order. Please try again.";
const CART_PROBLEM = "Something in your cart is not right. Please reload the cart and try again.";

/**
 * Turn a place_order refusal (23514, message `order:<code>`) into text for the
 * customer. Anything else gets a general message; database text is never shown.
 */
export function orderRefusal(
  error: { code?: string; message?: string; details?: string | null } | null | undefined,
  productNames: ReadonlyMap<string, string> = new Map(),
): OrderRefusal {
  if (!error || error.code !== "23514" || !error.message?.startsWith("order:")) return { error: GENERIC };
  const code = error.message.slice("order:".length);
  const productId = error.details?.toLowerCase() || undefined;
  const name = productId ? productNames.get(productId) : undefined;
  const product = name ? `"${name}"` : "One of the products";

  switch (code) {
    case "bad_name":
      return { error: "Please check your name.", field: "name" };
    case "bad_phone":
      return { error: "Please check your phone number.", field: "phone" };
    case "bad_email":
      return { error: "Please check your email address.", field: "email" };
    case "bad_note":
      return { error: `Use at most ${ORDER_LIMITS.note} characters.`, field: "note" };
    case "bad_address":
      return { error: "Please enter the delivery address.", field: "deliveryAddress" };
    case "bad_shop":
      return { error: "That shop is not available for pickup. Please choose another.", field: "branchId" };
    case "bad_fulfilment":
      return { error: "Choose pickup or delivery.", field: "fulfilment" };
    case "bad_payment":
      return { error: "Choose how you will pay.", field: "paymentMethod" };
    case "empty_cart":
      return { error: "Your cart is empty." };
    case "too_many_lines":
      return { error: `An order can have at most ${ORDER_LIMITS.lines} different products.` };
    case "product_unavailable":
      return { error: `${product} is no longer available. Please remove it from your cart.`, productId };
    case "out_of_stock":
      return { error: `${product} has just gone out of stock. Please remove it from your cart.`, productId };
    case "bad_line":
    case "duplicate_product":
    case "bad_request":
      return { error: CART_PROBLEM };
    default:
      return { error: GENERIC };
  }
}

export type CheckoutFormState =
  | {
      /** Set when the order was placed. */
      order?: PlacedOrder & {
        /** As typed by the customer; fills the slip upload box (011). */
        phone: string;
        fulfilment: Fulfilment;
        paymentMethod: PaymentMethod;
        shopName: string | null;
        deliveryAddress: string | null;
      };
      error?: string;
      fieldErrors?: Record<string, string[] | undefined>;
      productId?: string;
      values?: CheckoutValues;
    }
  | undefined;

// ---------------------------------------------------------------------------
// Admin (read only in 009, D3).

export const ORDER_PAGE_SIZE = 50;
const MAX_ORDER_PAGE = 2000;

/** `?page=` from the address bar; junk falls back to page 1. */
export function parseOrderPage(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = value && /^\d{1,5}$/.test(value) ? Number(value) : 1;
  return Math.min(Math.max(parsed, 1), MAX_ORDER_PAGE);
}

/** Inclusive row range for Supabase `.range()`. */
export function orderPageRange(page: number): { from: number; to: number } {
  const from = (page - 1) * ORDER_PAGE_SIZE;
  return { from, to: from + ORDER_PAGE_SIZE - 1 };
}

export function totalOrderPages(total: number): number {
  return Math.max(1, Math.ceil(total / ORDER_PAGE_SIZE));
}

/** The columns the admin list and detail page read (with the shop name embedded). */
export const ADMIN_ORDER_COLUMNS =
  "id, number, created_at, status, fulfilment, payment_method, customer_name, customer_phone, total_paisa, branches(name)";
export const ADMIN_ORDER_DETAIL_COLUMNS = `${ADMIN_ORDER_COLUMNS}, branch_id, payment_proof_status, customer_email, delivery_address, note, order_items(product_id, product_name, unit, unit_price_paisa, quantity, line_total_paisa), order_status_history(from_status, to_status, reason, created_at)`;

export type AdminOrderRow = {
  id: string;
  number: string;
  createdAt: string;
  status: OrderStatus;
  fulfilment: Fulfilment;
  paymentMethod: PaymentMethod;
  shopName: string | null;
  customerName: string;
  customerPhone: string;
  totalPaisa: number;
};

const statusEnum = z.enum(ORDER_STATUSES.map((s) => s.value) as [OrderStatus, ...OrderStatus[]]);

const adminOrderRow = z.object({
  id: z.uuid(),
  number: z.string(),
  created_at: z.string(),
  status: statusEnum,
  fulfilment: z.enum(["pickup", "delivery"]),
  payment_method: z.enum(["cod", "bank_transfer"]),
  customer_name: z.string(),
  customer_phone: z.string(),
  total_paisa: z.coerce.number().int().nonnegative(),
  // Embedded `branches(name)`: null for delivery orders.
  branches: z.object({ name: z.string() }).nullable(),
});

/** Rows of `orders` with `branches(name)` embedded. Throws on an unexpected shape. */
export function mapAdminOrderRows(rows: unknown): AdminOrderRow[] {
  return z
    .array(adminOrderRow)
    .parse(rows ?? [])
    .map((row) => ({
      id: row.id,
      number: row.number,
      createdAt: row.created_at,
      status: row.status,
      fulfilment: row.fulfilment,
      paymentMethod: row.payment_method,
      shopName: row.branches?.name ?? null,
      customerName: row.customer_name,
      customerPhone: row.customer_phone,
      totalPaisa: row.total_paisa,
    }));
}

export type PaymentProofStatus = "submitted" | "approved" | "rejected";

export type AdminOrderDetail = AdminOrderRow & {
  /** The order's branch: the picked shop for pickup, set at Confirm for delivery, else null. */
  branchId: string | null;
  /** Bank-transfer slip flag (010 D3); always null for cash on delivery. */
  paymentProofStatus: PaymentProofStatus | null;
  customerEmail: string | null;
  deliveryAddress: string | null;
  note: string | null;
  items: {
    productId: string;
    productName: string;
    unit: string;
    unitPricePaisa: number;
    quantity: number;
    lineTotalPaisa: number;
  }[];
  history: { fromStatus: OrderStatus | null; toStatus: OrderStatus; reason: string | null; createdAt: string }[];
};

const adminOrderDetailRow = adminOrderRow.extend({
  branch_id: z.uuid().nullable(),
  payment_proof_status: z.enum(["submitted", "approved", "rejected"]).nullable(),
  customer_email: z.string().nullable(),
  delivery_address: z.string().nullable(),
  note: z.string().nullable(),
  order_items: z.array(
    z.object({
      product_id: z.uuid(),
      product_name: z.string(),
      unit: z.string(),
      unit_price_paisa: z.coerce.number().int().nonnegative(),
      quantity: z.number().int().positive(),
      line_total_paisa: z.coerce.number().int().nonnegative(),
    }),
  ),
  order_status_history: z.array(
    z.object({
      from_status: statusEnum.nullable(),
      to_status: statusEnum,
      reason: z.string().nullable(),
      created_at: z.string(),
    }),
  ),
});

/**
 * One order with its lines and history embedded, or null when RLS returned
 * nothing. Lines are sorted by product name, history oldest first.
 */
export function mapAdminOrderDetail(row: unknown): AdminOrderDetail | null {
  if (row === null || row === undefined) return null;
  const parsed = adminOrderDetailRow.parse(row);
  const [base] = mapAdminOrderRows([parsed]);
  return {
    ...base,
    branchId: parsed.branch_id?.toLowerCase() ?? null,
    paymentProofStatus: parsed.payment_proof_status,
    customerEmail: parsed.customer_email,
    deliveryAddress: parsed.delivery_address,
    note: parsed.note,
    items: parsed.order_items
      .map((item) => ({
        productId: item.product_id,
        productName: item.product_name,
        unit: item.unit,
        unitPricePaisa: item.unit_price_paisa,
        quantity: item.quantity,
        lineTotalPaisa: item.line_total_paisa,
      }))
      .sort((a, b) => a.productName.localeCompare(b.productName) || a.productId.localeCompare(b.productId)),
    history: parsed.order_status_history
      .map((entry) => ({
        fromStatus: entry.from_status,
        toStatus: entry.to_status,
        reason: entry.reason,
        createdAt: entry.created_at,
      }))
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
  };
}

// ---------------------------------------------------------------------------
// Status changes (010). Presentation only: change_order_status re-checks every
// move, role and branch, so a hidden or shown button never decides anything.

export type OrderAction = {
  to: Exclude<OrderStatus, "pending">;
  label: string;
  kind: "forward" | "cancel";
  /** A reason must be typed (cancelling a Dispatched order, 010 P5). */
  reasonRequired: boolean;
  /** A branch must be picked (confirming a delivery order, 010 D2). */
  needsBranch: boolean;
  /** Shown instead of a working button, e.g. a bank-transfer slip not approved yet. */
  blocked?: string;
};

type ActionOrder = Pick<AdminOrderDetail, "status" | "fulfilment" | "paymentMethod" | "branchId" | "paymentProofStatus">;
type ForwardStatus = Exclude<OrderStatus, "pending" | "cancelled">;

const FORWARD_LABELS: Record<ForwardStatus, string> = {
  confirmed: "Confirm order",
  processing: "Start processing",
  ready: "Mark ready",
  dispatched: "Mark dispatched",
  completed: "Mark completed",
};

export const SLIP_NOT_APPROVED = "Payment slip not approved yet";

function forwardTarget(order: ActionOrder): ForwardStatus | null {
  switch (order.status) {
    case "pending":
      return "confirmed";
    case "confirmed":
      return "processing";
    case "processing":
      return "ready";
    case "ready":
      return order.fulfilment === "pickup" ? "completed" : "dispatched";
    case "dispatched":
      return "completed";
    default:
      return null;
  }
}

/**
 * The buttons to show for an order (010 P1, P2, P9): the next step forward and
 * Cancel, limited by role. A branch_manager sees buttons only for orders of
 * their own shops (a Pending delivery order with no branch yet is open to any
 * manager). Completed and Cancelled orders have none.
 */
export function nextActions(order: ActionOrder, role: StaffRole, branchIds: readonly string[]): OrderAction[] {
  if (role === "cashier") return [];
  if (order.status === "completed" || order.status === "cancelled") return [];
  if (role === "branch_manager" && order.branchId !== null && !branchIds.includes(order.branchId)) return [];

  const actions: OrderAction[] = [];
  const next = forwardTarget(order);
  if (next) {
    const confirming = next === "confirmed";
    const slipMissing = confirming && order.paymentMethod === "bank_transfer" && order.paymentProofStatus !== "approved";
    actions.push({
      to: next,
      label: FORWARD_LABELS[next],
      kind: "forward",
      reasonRequired: false,
      needsBranch: confirming && order.fulfilment === "delivery",
      ...(slipMissing ? { blocked: SLIP_NOT_APPROVED } : {}),
    });
  }
  // online_staff may cancel only before Confirm (010 P2).
  if (order.status === "pending" || role === "owner" || role === "branch_manager") {
    actions.push({
      to: "cancelled",
      label: "Cancel order",
      kind: "cancel",
      reasonRequired: order.status === "dispatched",
      needsBranch: false,
    });
  }
  return actions;
}

/** The form behind the buttons. An empty reason or branch becomes null. */
export const changeOrderStatusSchema = z.object({
  orderId: z.uuid(),
  to: z.enum(["confirmed", "processing", "ready", "dispatched", "completed", "cancelled"]),
  reason: z
    .string()
    .trim()
    .max(ORDER_LIMITS.reason, `Use at most ${ORDER_LIMITS.reason} characters`)
    .transform((v) => (v === "" ? null : v)),
  branchId: z
    .string()
    .trim()
    .refine((v) => v === "" || z.uuid().safeParse(v).success, "Choose a branch")
    .transform((v) => (v === "" ? null : v.toLowerCase())),
});

export type ChangeOrderStatusInput = z.infer<typeof changeOrderStatusSchema>;

/** The arguments of change_order_status. */
export function toChangeOrderStatusArgs(input: ChangeOrderStatusInput) {
  return { p_order_id: input.orderId, p_to: input.to, p_reason: input.reason, p_branch_id: input.branchId };
}

export type StatusFormValues = Record<"orderId" | "to" | "reason" | "branchId", string>;

/** The fields as plain strings (missing = empty). Textarea line breaks (CRLF) become a single newline. */
export function readStatusValues(formData: FormData): StatusFormValues {
  const text = (key: keyof StatusFormValues) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  return {
    orderId: text("orderId"),
    to: text("to"),
    reason: text("reason").replace(/\r\n?/g, "\n"),
    branchId: text("branchId"),
  };
}

export type StatusFormState =
  | {
      /** Set when the move succeeded. */
      done?: OrderStatus;
      error?: string;
      field?: "reason" | "branchId";
    }
  | undefined;

export type StatusRefusal = {
  error: string;
  /** The form control to show the message next to, when there is one. */
  field?: "reason" | "branchId";
  /** The product that is short (out_of_stock). */
  productId?: string;
};

const STATUS_GENERIC = "We could not change the order. Please try again.";

/**
 * Turn a change_order_status error into plain text. Role refusals are 42501;
 * the other refusals are 23514 with message `order:<code>`. Database text is
 * never shown.
 */
export function statusRefusal(
  error: { code?: string; message?: string; details?: string | null } | null | undefined,
  productNames: ReadonlyMap<string, string> = new Map(),
): StatusRefusal {
  if (!error) return { error: STATUS_GENERIC };
  if (error.code === "42501") return { error: "You are not allowed to make this change." };
  if (error.code !== "23514" || !error.message?.startsWith("order:")) return { error: STATUS_GENERIC };

  const productId = error.details?.toLowerCase() || undefined;
  const name = productId ? productNames.get(productId) : undefined;
  switch (error.message.slice("order:".length)) {
    case "not_found":
      return { error: "This order could not be found." };
    case "bad_transition":
      return { error: "This order has changed. Reload the page to see its current status." };
    case "bad_reason":
      return { error: `Use at most ${ORDER_LIMITS.reason} characters.`, field: "reason" };
    case "reason_required":
      return { error: "Give a reason to cancel a dispatched order.", field: "reason" };
    case "bad_branch":
      return { error: "Choose an active branch you may use for this order.", field: "branchId" };
    case "slip_not_approved":
      return { error: `${SLIP_NOT_APPROVED}.` };
    case "out_of_stock":
      return {
        error: `${name ? `"${name}"` : "One of the products"} does not have enough stock at this branch.`,
        field: "branchId",
        productId,
      };
    default:
      return { error: STATUS_GENERIC };
  }
}

export type BranchChoice = { id: string; name: string };

const branchChoiceRow = z.object({ id: z.uuid(), name: z.string(), is_active: z.boolean() });

/**
 * The branches a person may pick when confirming a delivery order (010 P2):
 * active shops and godowns. Owner and online_staff see all, a branch_manager
 * only their own, cashier none. Sorted by name. Throws on an unexpected shape.
 */
export function mapBranchChoices(rows: unknown, role: StaffRole, branchIds: readonly string[]): BranchChoice[] {
  if (role === "cashier") return [];
  return z
    .array(branchChoiceRow)
    .parse(rows ?? [])
    .filter((row) => row.is_active && (role !== "branch_manager" || branchIds.includes(row.id)))
    .map((row) => ({ id: row.id, name: row.name }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
