import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { StaffRole } from "@/lib/auth/permissions";
import {
  addToCart,
  buildCartView,
  cartItemCount,
  changeOrderStatusSchema,
  checkoutSchema,
  fulfilmentLabel,
  mapBranchChoices,
  nextActions,
  statusRefusal,
  toChangeOrderStatusArgs,
  type OrderStatus,
  mapAdminOrderDetail,
  mapAdminOrderRows,
  mapCartRows,
  mapPickupShopRows,
  mapPlacedOrder,
  normaliseCart,
  ORDER_LIMITS,
  ORDER_PAGE_SIZE,
  orderPageRange,
  orderRefusal,
  parseOrderPage,
  totalOrderPages,
  parseQuantity,
  paymentLabel,
  readCartField,
  readCheckoutValues,
  removeFromCart,
  setCartQuantity,
  statusLabel,
  toPlaceOrderCustomer,
  toPlaceOrderLines,
  type CartLine,
  type CartProduct,
} from "./order";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const SHOP = "44444444-4444-4444-8444-444444444444";
const SUPABASE = "https://ref.supabase.co";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("parseQuantity", () => {
  it.each([
    ["1", 1],
    ["999", 999],
    [" 12 ", 12],
    ["007", 7],
  ])("%j is %d", (text, expected) => {
    expect(parseQuantity(text)).toBe(expected);
  });

  it.each(["", "0", "000", "1000", "-1", "1.5", "1e2", "abc", "+3", "١٢"])("%j is refused", (text) => {
    expect(parseQuantity(text)).toBeNull();
  });
});

describe("normaliseCart", () => {
  it("keeps good lines in order and lower-cases ids", () => {
    expect(
      normaliseCart([
        { productId: B.toUpperCase(), quantity: 2 },
        { productId: A, quantity: 1 },
      ]),
    ).toEqual([
      { productId: B, quantity: 2 },
      { productId: A, quantity: 1 },
    ]);
  });

  it("drops bad entries", () => {
    expect(
      normaliseCart([
        null,
        "x",
        { productId: "abc", quantity: 1 },
        { productId: A, quantity: 0 },
        { productId: A, quantity: 1000 },
        { productId: A, quantity: 1.5 },
        { productId: A, quantity: "2" },
        { productId: A },
        { productId: B, quantity: 3 },
      ]),
    ).toEqual([{ productId: B, quantity: 3 }]);
  });

  it("merges the same product, capped at 999", () => {
    expect(
      normaliseCart([
        { productId: A, quantity: 600 },
        { productId: B, quantity: 1 },
        { productId: A.toUpperCase(), quantity: 600 },
      ]),
    ).toEqual([
      { productId: A, quantity: 999 },
      { productId: B, quantity: 1 },
    ]);
  });

  it("keeps at most 30 products, the first ones", () => {
    const lines = Array.from({ length: 35 }, (_, i) => ({ productId: uuid(i), quantity: 1 }));
    const cart = normaliseCart(lines);
    expect(cart).toHaveLength(ORDER_LIMITS.lines);
    expect(cart[29].productId).toBe(uuid(29));
  });

  it.each([null, undefined, {}, "[]", 5])("gives an empty cart for %j", (raw) => {
    expect(normaliseCart(raw)).toEqual([]);
  });
});

describe("cart changes", () => {
  const cart: CartLine[] = [
    { productId: A, quantity: 2 },
    { productId: B, quantity: 1 },
  ];

  it("adds a new product at the end", () => {
    expect(addToCart(cart, C, 3)).toEqual({ cart: [...cart, { productId: C, quantity: 3 }], capped: false });
  });

  it("adds to a product already in the cart, whatever the id case", () => {
    expect(addToCart(cart, A.toUpperCase(), 5)).toEqual({
      cart: [
        { productId: A, quantity: 7 },
        { productId: B, quantity: 1 },
      ],
      capped: false,
    });
  });

  it("caps at 999 and says so", () => {
    const result = addToCart([{ productId: A, quantity: 990 }], A, 20);
    expect(result).toEqual({ cart: [{ productId: A, quantity: 999 }], capped: true });
  });

  it("refuses a 31st product but still adds to one already there", () => {
    const full = Array.from({ length: 30 }, (_, i) => ({ productId: uuid(i), quantity: 1 }));
    expect(addToCart(full, C, 1)).toEqual({ cart: full, error: "cart_full" });
    const more = addToCart(full, uuid(0), 1);
    expect("error" in more).toBe(false);
    expect(more.cart[0].quantity).toBe(2);
  });

  it("sets a quantity within 1 to 999 and ignores unknown products", () => {
    expect(setCartQuantity(cart, B, 5)[1].quantity).toBe(5);
    expect(setCartQuantity(cart, B, 0)[1].quantity).toBe(1);
    expect(setCartQuantity(cart, B, 5000)[1].quantity).toBe(999);
    expect(setCartQuantity(cart, B, 2.7)[1].quantity).toBe(2);
    expect(setCartQuantity(cart, C, 5)).toEqual(cart);
  });

  it("removes a product", () => {
    expect(removeFromCart(cart, A.toUpperCase())).toEqual([{ productId: B, quantity: 1 }]);
    expect(removeFromCart(cart, C)).toEqual(cart);
  });

  it("counts units", () => {
    expect(cartItemCount(cart)).toBe(3);
    expect(cartItemCount([])).toBe(0);
  });
});

const product = (id: string, over: Partial<CartProduct> = {}): CartProduct => ({
  id,
  slug: `p-${id.slice(0, 4)}`,
  name: `Product ${id.slice(0, 1)}`,
  unit: "pcs",
  pricePaisa: 1250,
  imageUrl: null,
  inStock: true,
  ...over,
});

describe("mapCartRows", () => {
  it("maps rows and builds the image URL", () => {
    expect(
      mapCartRows(
        [
          {
            id: A,
            slug: "pipe",
            name: "Pipe",
            unit: "m",
            retail_price_paisa: 5000,
            image_path: `${A}/x.png`,
            in_stock: true,
          },
        ],
        SUPABASE,
      ),
    ).toEqual([
      {
        id: A,
        slug: "pipe",
        name: "Pipe",
        unit: "m",
        pricePaisa: 5000,
        imageUrl: `${SUPABASE}/storage/v1/object/public/product-images/${A}/x.png`,
        inStock: true,
      },
    ]);
  });

  it("gives [] for null and throws on a bad shape", () => {
    expect(mapCartRows(null, SUPABASE)).toEqual([]);
    expect(() => mapCartRows([{ id: A }], SUPABASE)).toThrow();
    expect(() =>
      mapCartRows(
        [{ id: A, slug: "x", name: "x", unit: "x", retail_price_paisa: 1.5, image_path: null, in_stock: true }],
        SUPABASE,
      ),
    ).toThrow();
  });
});

describe("buildCartView", () => {
  it("joins fresh products, totals the orderable lines and allows checkout", () => {
    const view = buildCartView(
      [
        { productId: A, quantity: 3 },
        { productId: B, quantity: 2 },
      ],
      [product(B, { pricePaisa: 99 }), product(A.toUpperCase())],
    );
    expect(view.lines.map((l) => l.status)).toEqual(["ok", "ok"]);
    expect(view.lines[0]).toMatchObject({ productId: A, quantity: 3, lineTotalPaisa: 3750 });
    expect(view.totalPaisa).toBe(3750 + 198);
    expect(view.canCheckout).toBe(true);
  });

  it("marks missing products unavailable and out-of-stock ones, and blocks checkout", () => {
    const view = buildCartView(
      [
        { productId: A, quantity: 1 },
        { productId: B, quantity: 1 },
        { productId: C, quantity: 1 },
      ],
      [product(A), product(B, { inStock: false })],
    );
    expect(view.lines.map((l) => l.status)).toEqual(["ok", "out_of_stock", "unavailable"]);
    expect(view.totalPaisa).toBe(1250);
    expect(view.canCheckout).toBe(false);
  });

  it("does not allow checkout of an empty cart", () => {
    expect(buildCartView([], [])).toEqual({ lines: [], totalPaisa: 0, canCheckout: false });
  });
});

describe("mapPickupShopRows", () => {
  it("maps shops and throws on a bad shape", () => {
    expect(mapPickupShopRows([{ id: SHOP, name: "Main", address: null }])).toEqual([
      { id: SHOP, name: "Main", address: null },
    ]);
    expect(mapPickupShopRows(null)).toEqual([]);
    expect(() => mapPickupShopRows([{ id: "x", name: "Main", address: null }])).toThrow();
  });
});

const form = {
  name: "Ali Khan",
  phone: "0300 1234567",
  email: "",
  fulfilment: "delivery",
  branchId: "",
  deliveryAddress: "House 1, Lahore",
  paymentMethod: "cod",
  note: "",
};

const fieldErrors = (input: Record<string, string>) => {
  const result = checkoutSchema.safeParse(input);
  expect(result.success).toBe(false);
  return result.success ? {} : (z.flattenError(result.error).fieldErrors as Record<string, string[]>);
};

describe("checkoutSchema", () => {
  it("accepts a delivery order, trims it and keeps only the address", () => {
    expect(
      checkoutSchema.parse({
        ...form,
        name: "  Ali  ",
        phone: " +92 300-1234567 ",
        email: " a@b.pk ",
        branchId: SHOP,
        deliveryAddress: "  House 1\nLahore ",
        note: "  ring twice ",
      }),
    ).toEqual({
      name: "Ali",
      phone: "+92 300-1234567",
      email: "a@b.pk",
      fulfilment: "delivery",
      branchId: null,
      deliveryAddress: "House 1\nLahore",
      paymentMethod: "cod",
      note: "ring twice",
    });
  });

  it("accepts a pickup order and keeps only the shop", () => {
    expect(
      checkoutSchema.parse({
        ...form,
        fulfilment: "pickup",
        branchId: SHOP.toUpperCase(),
        paymentMethod: "bank_transfer",
      }),
    ).toMatchObject({ fulfilment: "pickup", branchId: SHOP, deliveryAddress: null, paymentMethod: "bank_transfer" });
  });

  it("turns empty email and note into null", () => {
    expect(checkoutSchema.parse({ ...form, email: "  ", note: "\n" })).toMatchObject({ email: null, note: null });
  });

  it("accepts every field at its limit", () => {
    expect(
      checkoutSchema.safeParse({
        ...form,
        name: "n".repeat(100),
        phone: "1".repeat(20),
        email: `${"e".repeat(194)}@b.com`,
        deliveryAddress: "a".repeat(500),
        note: "n".repeat(500),
      }).success,
    ).toBe(true);
  });

  it.each([
    ["empty name", { name: " " }, "name"],
    ["name of 101", { name: "n".repeat(101) }, "name"],
    ["phone of 6", { phone: "123456" }, "phone"],
    ["phone of 21", { phone: "1".repeat(21) }, "phone"],
    ["phone with letters", { phone: "0300 12345a7" }, "phone"],
    ["email without dot", { email: "a@b" }, "email"],
    ["email of 201", { email: `${"e".repeat(195)}@b.com` }, "email"],
    ["note of 501", { note: "n".repeat(501) }, "note"],
    ["no fulfilment", { fulfilment: "" }, "fulfilment"],
    ["unknown fulfilment", { fulfilment: "ship" }, "fulfilment"],
    ["no payment", { paymentMethod: "" }, "paymentMethod"],
    ["unknown payment", { paymentMethod: "card" }, "paymentMethod"],
    ["delivery without address", { deliveryAddress: "  " }, "deliveryAddress"],
    ["address of 501", { deliveryAddress: "a".repeat(501) }, "deliveryAddress"],
    ["pickup without shop", { fulfilment: "pickup", branchId: "" }, "branchId"],
    ["pickup with a bad shop id", { fulfilment: "pickup", branchId: "main" }, "branchId"],
  ])("refuses %s", (_label, over, field) => {
    expect(fieldErrors({ ...form, ...over })[field]?.length).toBeGreaterThan(0);
  });

  it("reports the shop or address together with the other field errors, in one go", () => {
    expect(Object.keys(fieldErrors({ ...form, name: "", deliveryAddress: " " })).sort()).toEqual([
      "deliveryAddress",
      "name",
    ]);
    expect(Object.keys(fieldErrors({ ...form, phone: "x", fulfilment: "pickup", branchId: "" })).sort()).toEqual([
      "branchId",
      "phone",
    ]);
    // A too-long address is one error, not two.
    expect(fieldErrors({ ...form, deliveryAddress: "a".repeat(501) }).deliveryAddress).toHaveLength(1);
  });

  it("does not ask for an address on pickup or a shop on delivery", () => {
    expect(checkoutSchema.safeParse({ ...form, fulfilment: "pickup", branchId: SHOP, deliveryAddress: "" }).success).toBe(
      true,
    );
    expect(checkoutSchema.safeParse({ ...form, branchId: "not a shop" }).success).toBe(true);
  });
});

describe("place_order arguments", () => {
  it("builds p_customer and p_lines", () => {
    const input = checkoutSchema.parse({ ...form, fulfilment: "pickup", branchId: SHOP, note: "hi" });
    expect(toPlaceOrderCustomer(input)).toEqual({
      name: "Ali Khan",
      phone: "0300 1234567",
      email: null,
      fulfilment: "pickup",
      branch_id: SHOP,
      delivery_address: null,
      payment_method: "cod",
      note: "hi",
    });
    expect(toPlaceOrderLines([{ productId: A, quantity: 2 }])).toEqual([{ product_id: A, quantity: 2 }]);
  });
});

describe("form readers", () => {
  it("reads the fields as strings and turns CRLF into LF", () => {
    const data = new FormData();
    data.set("name", "Ali");
    data.set("deliveryAddress", "House 1\r\nLahore\rPK");
    data.set("note", "a\r\nb");
    data.set("phone", new File(["x"], "x.txt"));
    expect(readCheckoutValues(data)).toEqual({
      name: "Ali",
      phone: "",
      email: "",
      fulfilment: "",
      branchId: "",
      deliveryAddress: "House 1\nLahore\nPK",
      paymentMethod: "",
      note: "a\nb",
    });
  });

  it("reads the cart field safely", () => {
    const data = new FormData();
    data.set("cart", JSON.stringify([{ productId: A, quantity: 2 }, { productId: "bad", quantity: 1 }]));
    expect(readCartField(data)).toEqual([{ productId: A, quantity: 2 }]);
    data.set("cart", "{not json");
    expect(readCartField(data)).toEqual([]);
    expect(readCartField(new FormData())).toEqual([]);
  });
});

describe("mapPlacedOrder", () => {
  it("maps the one row", () => {
    expect(
      mapPlacedOrder([{ order_id: A, order_number: "WEB-2026-000029", order_total_paisa: "3750" }]),
    ).toEqual({ id: A, number: "WEB-2026-000029", totalPaisa: 3750 });
  });

  it.each([
    ["no row", []],
    ["two rows", [
      { order_id: A, order_number: "WEB-2026-000001", order_total_paisa: 1 },
      { order_id: B, order_number: "WEB-2026-000002", order_total_paisa: 1 },
    ]],
    ["a bad number", [{ order_id: A, order_number: "SHOP-2026-000001", order_total_paisa: 1 }]],
    ["null", null],
  ])("throws on %s", (_label, rows) => {
    expect(() => mapPlacedOrder(rows)).toThrow();
  });
});

describe("orderRefusal", () => {
  const refusal = (message: string, details: string | null = null) =>
    orderRefusal({ code: "23514", message, details }, new Map([[A, "Steel pipe"]]));

  it.each([
    ["order:bad_name", "name"],
    ["order:bad_phone", "phone"],
    ["order:bad_email", "email"],
    ["order:bad_note", "note"],
    ["order:bad_address", "deliveryAddress"],
    ["order:bad_shop", "branchId"],
    ["order:bad_fulfilment", "fulfilment"],
    ["order:bad_payment", "paymentMethod"],
  ])("%s points at the %s field", (message, field) => {
    expect(refusal(message).field).toBe(field);
  });

  it("names the product that is unavailable or out of stock", () => {
    expect(refusal("order:product_unavailable", A.toUpperCase())).toEqual({
      error: '"Steel pipe" is no longer available. Please remove it from your cart.',
      productId: A,
    });
    expect(refusal("order:out_of_stock", A)).toEqual({
      error: '"Steel pipe" has just gone out of stock. Please remove it from your cart.',
      productId: A,
    });
    expect(refusal("order:out_of_stock", B).error).toBe(
      "One of the products has just gone out of stock. Please remove it from your cart.",
    );
  });

  it("explains cart problems without database text", () => {
    expect(refusal("order:empty_cart").error).toBe("Your cart is empty.");
    expect(refusal("order:too_many_lines").error).toBe("An order can have at most 30 different products.");
    for (const code of ["bad_line", "duplicate_product", "bad_request"]) {
      expect(refusal(`order:${code}`).error).toBe(
        "Something in your cart is not right. Please reload the cart and try again.",
      );
    }
  });

  it.each([
    ["an unknown order code", { code: "23514", message: "order:something_new" }],
    ["a table check", { code: "23514", message: 'new row violates check constraint "orders_note_length"' }],
    ["another error", { code: "42501", message: "permission denied for table orders" }],
    ["a network failure", { message: "fetch failed" }],
    ["no error object", null],
  ])("gives a general message for %s", (_label, error) => {
    expect(orderRefusal(error)).toEqual({ error: "We could not place your order. Please try again." });
  });
});

describe("labels", () => {
  it("names the choices and statuses", () => {
    expect(fulfilmentLabel("pickup")).toBe("Pickup from a shop");
    expect(paymentLabel("bank_transfer")).toBe("Bank transfer");
    expect(statusLabel("pending")).toBe("Pending");
    expect(statusLabel("weird")).toBe("weird");
  });
});

const listRow = {
  id: A,
  number: "WEB-2026-000029",
  created_at: "2026-10-19T05:00:00+00:00",
  status: "pending",
  fulfilment: "pickup",
  payment_method: "cod",
  customer_name: "<b>Ali</b>",
  customer_phone: "0300 1234567",
  total_paisa: 3750,
  branch_id: SHOP,
  payment_proof_status: null,
  branches: { name: "Main shop" },
};

describe("admin list paging", () => {
  it.each([
    [undefined, 1],
    ["", 1],
    ["3", 3],
    [["4", "9"], 4],
    ["0", 1],
    ["-2", 1],
    ["abc", 1],
    ["1.5", 1],
    ["99999", 2000],
  ] as const)("page %j is %d", (raw, page) => {
    expect(parseOrderPage(raw as string | string[] | undefined)).toBe(page);
  });

  it("gives 50 rows a page", () => {
    expect(ORDER_PAGE_SIZE).toBe(50);
    expect(orderPageRange(1)).toEqual({ from: 0, to: 49 });
    expect(orderPageRange(3)).toEqual({ from: 100, to: 149 });
    expect(totalOrderPages(0)).toBe(1);
    expect(totalOrderPages(50)).toBe(1);
    expect(totalOrderPages(51)).toBe(2);
  });
});

describe("admin mappers", () => {
  it("maps list rows, with the shop name or null for delivery", () => {
    expect(mapAdminOrderRows([listRow, { ...listRow, id: B, fulfilment: "delivery", branch_id: null, branches: null }])).toEqual([
      {
        id: A,
        number: "WEB-2026-000029",
        createdAt: "2026-10-19T05:00:00+00:00",
        status: "pending",
        fulfilment: "pickup",
        paymentMethod: "cod",
        shopName: "Main shop",
        customerName: "<b>Ali</b>",
        customerPhone: "0300 1234567",
        totalPaisa: 3750,
        branchId: SHOP,
        paymentProofStatus: null,
      },
      expect.objectContaining({ id: B, fulfilment: "delivery", shopName: null, branchId: null }),
    ]);
    expect(() => mapAdminOrderRows([{ ...listRow, status: "lost" }])).toThrow();
  });

  it("maps a detail row with sorted lines and history, or null", () => {
    const detail = mapAdminOrderDetail({
      ...listRow,
      branch_id: SHOP.toUpperCase(),
      payment_proof_status: "approved",
      customer_email: null,
      delivery_address: null,
      note: "call first",
      order_items: [
        { product_id: B, product_name: "Zinc", unit: "kg", unit_price_paisa: 100, quantity: 2, line_total_paisa: 200 },
        { product_id: A, product_name: "Brass", unit: "pcs", unit_price_paisa: 50, quantity: 1, line_total_paisa: 50 },
      ],
      order_status_history: [
        { from_status: "pending", to_status: "confirmed", reason: null, created_at: "2026-10-19T06:00:00+00:00" },
        { from_status: null, to_status: "pending", reason: null, created_at: "2026-10-19T05:00:00+00:00" },
      ],
    });
    expect(detail?.note).toBe("call first");
    expect(detail?.branchId).toBe(SHOP);
    expect(detail?.paymentProofStatus).toBe("approved");
    expect(detail?.items.map((i) => i.productName)).toEqual(["Brass", "Zinc"]);
    expect(detail?.history.map((h) => h.toStatus)).toEqual(["pending", "confirmed"]);
    expect(mapAdminOrderDetail(null)).toBeNull();
    expect(() => mapAdminOrderDetail({ ...listRow })).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Status changes (010)

const ROLES: StaffRole[] = ["owner", "branch_manager", "cashier", "online_staff"];
const OTHER_SHOP = "55555555-5555-4555-8555-555555555555";

type ActionOrder = Parameters<typeof nextActions>[0];
const orderAt = (
  status: OrderStatus,
  fulfilment: "pickup" | "delivery" = "pickup",
  extra: Partial<ActionOrder> = {},
): ActionOrder => ({
  status,
  fulfilment,
  paymentMethod: "cod",
  branchId: fulfilment === "pickup" ? SHOP : null,
  paymentProofStatus: null,
  ...extra,
});
const targets = (order: ActionOrder, role: StaffRole, branchIds: string[] = [SHOP]) =>
  nextActions(order, role, branchIds).map((a) => a.to);

describe("nextActions: moves (010 P1)", () => {
  it.each([
    ["pending", "pickup", ["confirmed", "cancelled"]],
    ["pending", "delivery", ["confirmed", "cancelled"]],
    ["confirmed", "pickup", ["processing", "cancelled"]],
    ["processing", "delivery", ["ready", "cancelled"]],
    ["ready", "pickup", ["completed", "cancelled"]],
    ["ready", "delivery", ["dispatched", "cancelled"]],
    ["dispatched", "delivery", ["completed", "cancelled"]],
  ] as const)("owner at %s (%s) can go to %j", (status, fulfilment, expected) => {
    expect(targets(orderAt(status, fulfilment), "owner")).toEqual(expected);
  });

  it("never offers a move out of Completed or Cancelled", () => {
    for (const role of ROLES) {
      expect(targets(orderAt("completed"), role)).toEqual([]);
      expect(targets(orderAt("cancelled", "delivery"), role)).toEqual([]);
    }
  });

  it("never offers Dispatched for pickup or Completed straight from Ready for delivery", () => {
    expect(targets(orderAt("ready", "pickup"), "owner")).not.toContain("dispatched");
    expect(targets(orderAt("ready", "delivery"), "owner")).not.toContain("completed");
  });

  it("never offers a backwards move or a skipped step", () => {
    expect(targets(orderAt("pending"), "owner")).not.toContain("processing");
    expect(targets(orderAt("confirmed"), "owner")).not.toContain("ready");
    expect(targets(orderAt("confirmed"), "owner")).not.toContain("confirmed");
  });
});

describe("nextActions: roles (010 P2)", () => {
  it("gives a cashier nothing", () => {
    for (const status of ["pending", "confirmed", "processing", "ready", "dispatched"] as const) {
      expect(targets(orderAt(status, "delivery"), "cashier")).toEqual([]);
    }
  });

  it("lets online_staff move forward and cancel only a Pending order", () => {
    expect(targets(orderAt("pending"), "online_staff")).toEqual(["confirmed", "cancelled"]);
    expect(targets(orderAt("confirmed"), "online_staff")).toEqual(["processing"]);
    expect(targets(orderAt("processing"), "online_staff")).toEqual(["ready"]);
    expect(targets(orderAt("ready", "delivery"), "online_staff")).toEqual(["dispatched"]);
    expect(targets(orderAt("dispatched", "delivery"), "online_staff")).toEqual(["completed"]);
  });

  it("lets a branch_manager act on the orders of their own shops, cancel included", () => {
    expect(targets(orderAt("confirmed"), "branch_manager")).toEqual(["processing", "cancelled"]);
    expect(targets(orderAt("dispatched", "delivery", { branchId: SHOP }), "branch_manager")).toEqual([
      "completed",
      "cancelled",
    ]);
  });

  it("shows a branch_manager nothing for another shop order", () => {
    expect(targets(orderAt("pending", "pickup", { branchId: OTHER_SHOP }), "branch_manager")).toEqual([]);
    expect(targets(orderAt("confirmed", "delivery", { branchId: OTHER_SHOP }), "branch_manager")).toEqual([]);
    expect(targets(orderAt("pending"), "branch_manager", [])).toEqual([]);
  });

  it("shows any branch_manager a Pending delivery order that has no branch yet", () => {
    expect(targets(orderAt("pending", "delivery"), "branch_manager", [OTHER_SHOP])).toEqual(["confirmed", "cancelled"]);
  });

  it("does not limit the owner or online_staff by branch", () => {
    const elsewhere = orderAt("confirmed", "pickup", { branchId: OTHER_SHOP });
    expect(targets(elsewhere, "owner", [])).toEqual(["processing", "cancelled"]);
    expect(targets(elsewhere, "online_staff", [])).toEqual(["processing"]);
  });
});

describe("nextActions: buttons (010 P5, P7, P9)", () => {
  const find = (order: ActionOrder, to: string) => nextActions(order, "owner", []).find((a) => a.to === to);

  it("asks for a branch only when confirming a delivery order", () => {
    expect(find(orderAt("pending", "delivery"), "confirmed")?.needsBranch).toBe(true);
    expect(find(orderAt("pending", "pickup"), "confirmed")?.needsBranch).toBe(false);
    expect(find(orderAt("confirmed", "delivery", { branchId: SHOP }), "processing")?.needsBranch).toBe(false);
  });

  it("requires a reason only to cancel a Dispatched order", () => {
    expect(find(orderAt("dispatched", "delivery"), "cancelled")?.reasonRequired).toBe(true);
    for (const status of ["pending", "confirmed", "processing", "ready"] as const) {
      expect(find(orderAt(status, "delivery"), "cancelled")?.reasonRequired).toBe(false);
    }
    expect(find(orderAt("dispatched", "delivery"), "completed")?.reasonRequired).toBe(false);
  });

  it("blocks Confirm for a bank transfer unless the slip is approved, but leaves Cancel", () => {
    for (const flag of [null, "submitted", "rejected"] as const) {
      const order = orderAt("pending", "pickup", { paymentMethod: "bank_transfer", paymentProofStatus: flag });
      expect(find(order, "confirmed")?.blocked).toBe("Payment slip not approved yet");
      expect(find(order, "cancelled")?.blocked).toBeUndefined();
    }
    const approved = orderAt("pending", "pickup", { paymentMethod: "bank_transfer", paymentProofStatus: "approved" });
    expect(find(approved, "confirmed")?.blocked).toBeUndefined();
    expect(find(orderAt("pending"), "confirmed")?.blocked).toBeUndefined();
  });

  it("labels the buttons", () => {
    expect(find(orderAt("pending"), "confirmed")?.label).toBe("Confirm order");
    expect(find(orderAt("pending"), "cancelled")).toMatchObject({ label: "Cancel order", kind: "cancel" });
    expect(find(orderAt("ready", "delivery"), "dispatched")?.kind).toBe("forward");
  });
});

describe("changeOrderStatusSchema", () => {
  const input = { orderId: A.toUpperCase(), to: "confirmed", reason: "", branchId: "" };

  it("turns empty text into null and lower-cases the branch id", () => {
    const parsed = changeOrderStatusSchema.parse({ ...input, branchId: ` ${SHOP.toUpperCase()} `, reason: "  call back  " });
    expect(parsed).toEqual({ orderId: A.toUpperCase(), to: "confirmed", reason: "call back", branchId: SHOP });
    expect(changeOrderStatusSchema.parse({ ...input, reason: "   " }).reason).toBeNull();
    expect(changeOrderStatusSchema.parse(input).branchId).toBeNull();
  });

  it("accepts a reason of 500 characters and refuses 501", () => {
    expect(changeOrderStatusSchema.safeParse({ ...input, reason: "x".repeat(500) }).success).toBe(true);
    expect(changeOrderStatusSchema.safeParse({ ...input, reason: "x".repeat(501) }).success).toBe(false);
  });

  it.each([
    ["a bad order id", { orderId: "nope" }],
    ["pending as a target", { to: "pending" }],
    ["an unknown status", { to: "lost" }],
    ["a bad branch id", { branchId: "main" }],
    ["a missing reason field", { reason: undefined }],
  ])("refuses %s", (_label, change) => {
    expect(changeOrderStatusSchema.safeParse({ ...input, ...change }).success).toBe(false);
  });

  it("builds the rpc arguments", () => {
    const parsed = changeOrderStatusSchema.parse({ ...input, to: "cancelled", reason: "no answer", branchId: SHOP });
    expect(toChangeOrderStatusArgs(parsed)).toEqual({
      p_order_id: A.toUpperCase(),
      p_to: "cancelled",
      p_reason: "no answer",
      p_branch_id: SHOP,
    });
  });
});

describe("statusRefusal", () => {
  const refusal = (message: string, details: string | null = null) =>
    statusRefusal({ code: "23514", message, details }, new Map([[A, "Steel pipe"]]));

  it("maps role refusals (42501)", () => {
    expect(statusRefusal({ code: "42501", message: "permission denied for function change_order_status" })).toEqual({
      error: "You are not allowed to make this change.",
    });
  });

  it.each([
    ["order:not_found", "This order could not be found."],
    ["order:bad_transition", "This order has changed. Reload the page to see its current status."],
    ["order:slip_not_approved", "Payment slip not approved yet."],
  ])("explains %s", (message, text) => {
    expect(refusal(message)).toEqual({ error: text });
  });

  it("points reason and branch problems at their fields", () => {
    expect(refusal("order:bad_reason")).toEqual({ error: "Use at most 500 characters.", field: "reason" });
    expect(refusal("order:reason_required")).toEqual({
      error: "Give a reason to cancel a dispatched order.",
      field: "reason",
    });
    expect(refusal("order:bad_branch")).toEqual({
      error: "Choose an active branch you may use for this order.",
      field: "branchId",
    });
  });

  it("names the product that is short, or says one of the products", () => {
    expect(refusal("order:out_of_stock", A.toUpperCase())).toEqual({
      error: '"Steel pipe" does not have enough stock at this branch.',
      field: "branchId",
      productId: A,
    });
    expect(refusal("order:out_of_stock", B).error).toBe(
      "One of the products does not have enough stock at this branch.",
    );
    expect(refusal("order:out_of_stock").productId).toBeUndefined();
  });

  it.each([
    ["an unknown order code", { code: "23514", message: "order:something_new" }],
    ["a table check", { code: "23514", message: 'new row violates check constraint "orders_proof_only_bank_transfer"' }],
    ["another error", { code: "XX000", message: "boom" }],
    ["a network failure", { message: "fetch failed" }],
    ["no error object", null],
  ])("gives a general message for %s and never database text", (_label, error) => {
    expect(statusRefusal(error)).toEqual({ error: "We could not change the order. Please try again." });
  });
});

describe("mapBranchChoices", () => {
  const rows = [
    { id: SHOP, name: "Main shop", is_active: true },
    { id: OTHER_SHOP, name: "Annex", is_active: true },
    { id: C, name: "Old godown", is_active: false },
    { id: B, name: "Godown", is_active: true },
  ];

  it("gives owner and online_staff every active branch, sorted by name", () => {
    for (const role of ["owner", "online_staff"] as const) {
      expect(mapBranchChoices(rows, role, []).map((b) => b.name)).toEqual(["Annex", "Godown", "Main shop"]);
    }
  });

  it("gives a branch_manager only their own active branches", () => {
    expect(mapBranchChoices(rows, "branch_manager", [SHOP, C])).toEqual([{ id: SHOP, name: "Main shop" }]);
    expect(mapBranchChoices(rows, "branch_manager", [])).toEqual([]);
  });

  it("gives a cashier nothing and treats missing rows as none", () => {
    expect(mapBranchChoices(rows, "cashier", [SHOP])).toEqual([]);
    expect(mapBranchChoices(null, "owner", [])).toEqual([]);
  });

  it("throws on an unexpected shape", () => {
    expect(() => mapBranchChoices([{ id: "x", name: "y", is_active: true }], "owner", [])).toThrow();
  });
});
