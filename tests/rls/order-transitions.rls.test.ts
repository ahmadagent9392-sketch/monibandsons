import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  adminClient,
  ALL_ACTORS,
  cleanupTestOrders,
  cleanupTestProducts,
  createTestProduct,
  PERMISSION_DENIED,
  seedBranchIds,
  seedUserIds,
  signedInClients,
  type Actor,
  type UserKey,
} from "./helpers";

// Order state machine (010): change_order_status. Test products, branches and
// orders carry the prefixes below and are removed in afterAll (and before the
// run, in case an earlier run died). Order counter rows stay: numbers are never
// reused.

// Many tests place several orders and walk them through the statuses, one
// round trip to staging at a time.
vi.setConfig({ testTimeout: 120_000 });

const tmp = "rls-tmp-trans-";
const CUSTOMER = "rls-tmp-trans-cust-";
const CHECK_VIOLATION = "23514";
// created_by is NOT NULL (default auth.uid()); the service role has no auth.uid().
const ACTOR = "00000000-0000-0000-0000-000000000001";

type Row = Record<string, unknown>;
type Status = "pending" | "confirmed" | "processing" | "ready" | "dispatched" | "completed" | "cancelled";
type NewOrder = { id: string; number: string };

describe("order state machine (010)", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;
  let userIds: Record<UserKey, string>;
  let shop: string; // seed shop; the manager is linked to it
  let godown: string;
  let otherShop: string; // active shop the manager is NOT linked to
  let emptyShop: string; // active shop with no stock at all
  let closedShop: string; // inactive shop
  let pA: string; // stock 1000 at shop, godown and otherShop
  let pB: string; // stock 10 at shop only

  const makeBranch = async (label: string, isActive: boolean) => {
    const { data, error } = await admin
      .from("branches")
      .insert({
        name: `${tmp}branch-${label}-${Date.now()}`,
        code: `T${Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, "0")}`,
        kind: "shop",
        is_active: isActive,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return data.id as string;
  };

  const stock = async (branch: string, product: string, quantity: number) => {
    const { error } = await admin
      .from("stock_movements")
      .insert({ branch_id: branch, product_id: product, type: "purchase", quantity, created_by: ACTOR });
    if (error) throw new Error(error.message);
  };

  const onHand = async (branch: string, product: string) => {
    const { data, error } = await admin
      .from("stock_movements")
      .select("quantity")
      .eq("branch_id", branch)
      .eq("product_id", product);
    if (error) throw new Error(error.message);
    return (data ?? []).reduce((sum, r) => sum + Number(r.quantity), 0);
  };

  /** A Pending order placed through place_order, as the website does it. */
  const newOrder = async (
    over: { fulfilment?: "pickup" | "delivery"; payment?: "cod" | "bank_transfer"; branch?: string; lines?: Row[] } = {},
  ): Promise<NewOrder> => {
    const fulfilment = over.fulfilment ?? "pickup";
    const { data, error } = await clients.anon.rpc("place_order", {
      p_customer: {
        name: `${CUSTOMER}${Date.now()}`,
        phone: "0300 1234567",
        fulfilment,
        payment_method: over.payment ?? "cod",
        ...(fulfilment === "pickup"
          ? { branch_id: over.branch ?? shop }
          : { delivery_address: "House 1, Street 2, Lahore" }),
      },
      p_lines: over.lines ?? [{ product_id: pA, quantity: 2 }],
    });
    expect(error).toBeNull();
    const row = (data as Row[])[0];
    return { id: row.order_id as string, number: row.order_number as string };
  };

  const change = (actor: Actor, id: string, to: Status, reason?: string | null, branch?: string | null) =>
    clients[actor].rpc("change_order_status", {
      p_order_id: id,
      p_to: to,
      p_reason: reason ?? null,
      p_branch_id: branch ?? null,
    });

  const ok = async (actor: Actor, id: string, to: Status, reason?: string | null, branch?: string | null) => {
    const { data, error } = await change(actor, id, to, reason, branch);
    expect(error).toBeNull();
    expect(data).toEqual([{ changed_order_id: id, new_status: to }]);
  };

  /** A refused call: the error code and message (the app maps `order:<code>`). */
  const refused = async (
    actor: Actor,
    id: string,
    to: Status,
    expected: { code: string; message?: string },
    reason?: string | null,
    branch?: string | null,
  ) => {
    const { data, error } = await change(actor, id, to, reason, branch);
    expect(error?.code).toBe(expected.code);
    if (expected.message) expect(error?.message).toBe(expected.message);
    expect(data).toBeNull();
    return error!;
  };

  const orderCode = (code: string) => ({ code: CHECK_VIOLATION, message: `order:${code}` });

  /** Everything a successful move would have changed, to prove a refusal changed nothing. */
  const snapshot = async (order: NewOrder) => {
    const { data: o } = await admin.from("orders").select("status, branch_id").eq("id", order.id).single();
    const count = async (table: string, column: string, value: string) => {
      const { count: c, error } = await admin
        .from(table)
        .select("*", { count: "exact", head: true })
        .eq(column, value);
      if (error) throw new Error(error.message);
      return c;
    };
    return {
      order: o,
      history: await count("order_status_history", "order_id", order.id),
      audit: await count("audit_log", "entity_id", order.id),
      movements: await count("stock_movements", "reference", order.number),
    };
  };

  const expectUnchanged = async (order: NewOrder, run: () => Promise<unknown>) => {
    const before = await snapshot(order);
    await run();
    expect(await snapshot(order)).toEqual(before);
  };

  const movements = async (order: NewOrder) => {
    const { data, error } = await admin
      .from("stock_movements")
      .select("branch_id, product_id, type, quantity, reason, reference, created_by")
      .eq("reference", order.number)
      .order("type");
    if (error) throw new Error(error.message);
    return (data ?? []).map((m) => ({ ...m, quantity: Number(m.quantity) }));
  };

  /** Move an order along a path of statuses as the owner (a delivery Confirm names `branch`). */
  const walk = async (order: NewOrder, path: Status[], branch?: string) => {
    for (const to of path) await ok("owner", order.id, to, null, to === "confirmed" ? branch : null);
  };

  const cleanup = async () => {
    await cleanupTestOrders(CUSTOMER);
    await cleanupTestProducts(tmp);
    await admin.from("branches").delete().like("name", `${tmp}%`);
  };

  beforeAll(async () => {
    await cleanup();
    clients = await signedInClients(ALL_ACTORS);
    userIds = await seedUserIds();
    ({ shop, godown } = await seedBranchIds());
    otherShop = await makeBranch("other", true);
    emptyShop = await makeBranch("empty", true);
    closedShop = await makeBranch("closed", false);

    pA = await createTestProduct(tmp, "a", true, 1000);
    pB = await createTestProduct(tmp, "b", true, 250);
    for (const branch of [shop, godown, otherShop]) await stock(branch, pA, 1000);
    await stock(shop, pB, 10);
  });

  afterAll(async () => {
    await cleanup();
  });

  describe("who may call it", () => {
    it("anonymous cannot execute the function", async () => {
      const order = await newOrder();
      await expectUnchanged(order, () => refused("anon", order.id, "confirmed", { code: PERMISSION_DENIED }));
    });

    it.each(["cashier", "inactive"] as const)("%s is refused, even for an order that exists", async (actor) => {
      const order = await newOrder();
      await expectUnchanged(order, () => refused(actor, order.id, "confirmed", { code: PERMISSION_DENIED }));
      await expectUnchanged(order, () => refused(actor, order.id, "cancelled", { code: PERMISSION_DENIED }));
    });

    it.each(["owner", "manager", "online"] as const)("%s gets not_found for an unknown order", async (actor) => {
      await refused(actor, "00000000-0000-0000-0000-000000000000", "confirmed", orderCode("not_found"));
    });

    it("a null order id or target status is a bad transition", async () => {
      const order = await newOrder();
      const { error: noId } = await clients.owner.rpc("change_order_status", { p_order_id: null, p_to: "confirmed" });
      expect(noId).toMatchObject({ code: CHECK_VIOLATION, message: "order:bad_transition" });
      const { error: noTo } = await clients.owner.rpc("change_order_status", { p_order_id: order.id, p_to: null });
      expect(noTo).toMatchObject({ code: CHECK_VIOLATION, message: "order:bad_transition" });
    });

    it("an unknown status value is refused by the database", async () => {
      const order = await newOrder();
      const { error } = await clients.owner.rpc("change_order_status", { p_order_id: order.id, p_to: "shipped" });
      expect(error).not.toBeNull();
      expect((await snapshot(order)).order).toMatchObject({ status: "pending" });
    });
  });

  describe("the moves (P1)", () => {
    const FORWARD: Record<Status, Status[]> = {
      pending: ["confirmed", "cancelled"],
      confirmed: ["processing", "cancelled"],
      processing: ["ready", "cancelled"],
      ready: ["completed", "cancelled"], // pickup; delivery has dispatched instead of completed
      dispatched: ["completed", "cancelled"],
      completed: [],
      cancelled: [],
    };
    const ALL: Status[] = ["pending", "confirmed", "processing", "ready", "dispatched", "completed", "cancelled"];

    it("a pickup order goes Pending to Completed, skipping Dispatched", async () => {
      const order = await newOrder();
      await walk(order, ["confirmed", "processing", "ready", "completed"]);
      const { data } = await admin.from("order_status_history").select("from_status, to_status").eq("order_id", order.id);
      expect(data).toHaveLength(5);
    });

    it("a delivery order goes Pending to Completed through Dispatched", async () => {
      const order = await newOrder({ fulfilment: "delivery" });
      await walk(order, ["confirmed", "processing", "ready", "dispatched", "completed"], godown);
    });

    it("a pickup order cannot be Dispatched, and a delivery order cannot go Ready to Completed", async () => {
      const pickup = await newOrder();
      await walk(pickup, ["confirmed", "processing", "ready"]);
      await expectUnchanged(pickup, () => refused("owner", pickup.id, "dispatched", orderCode("bad_transition")));

      const delivery = await newOrder({ fulfilment: "delivery" });
      await walk(delivery, ["confirmed", "processing", "ready"], godown);
      await expectUnchanged(delivery, () => refused("owner", delivery.id, "completed", orderCode("bad_transition")));
    });

    it.each(["pending", "confirmed", "processing", "ready"] as const)(
      "from %s every move that is not in the table is refused and changes nothing",
      async (from) => {
        const order = await newOrder({ fulfilment: "delivery" });
        const path: Status[] = ["confirmed", "processing", "ready"].slice(0, ["pending", "confirmed", "processing", "ready"].indexOf(from)) as Status[];
        await walk(order, path, godown);
        const allowed = new Set<Status>(FORWARD[from]);
        if (from === "ready") {
          allowed.delete("completed");
          allowed.add("dispatched");
        }
        for (const to of ALL.filter((s) => !allowed.has(s))) {
          await expectUnchanged(order, () => refused("owner", order.id, to, orderCode("bad_transition")));
        }
      },
      120_000,
    );

    it.each(["completed", "cancelled"] as const)("%s is final", async (final) => {
      const order = await newOrder();
      if (final === "completed") await walk(order, ["confirmed", "processing", "ready", "completed"]);
      else await walk(order, ["cancelled"]);
      for (const to of ALL) {
        await expectUnchanged(order, () => refused("owner", order.id, to, orderCode("bad_transition")));
      }
    }, 120_000);

    it("a second call for the same move is refused (stale page)", async () => {
      const order = await newOrder();
      await ok("owner", order.id, "confirmed");
      await expectUnchanged(order, () => refused("owner", order.id, "confirmed", orderCode("bad_transition")));
      expect(await movements(order)).toHaveLength(1);
    });

    it("two Confirms at the same moment: one wins, stock is deducted once", async () => {
      const order = await newOrder();
      const before = await onHand(shop, pA);
      const [a, b] = await Promise.all([change("owner", order.id, "confirmed"), change("online", order.id, "confirmed")]);
      const errors = [a.error, b.error].filter(Boolean);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatchObject({ code: CHECK_VIOLATION, message: "order:bad_transition" });
      expect(await onHand(shop, pA)).toBe(before - 2);
      expect(await movements(order)).toHaveLength(1);
    });
  });

  describe("roles (P2)", () => {
    it("online_staff, manager and owner may move an order forward", async () => {
      const order = await newOrder();
      await ok("online", order.id, "confirmed");
      await ok("manager", order.id, "processing");
      await ok("owner", order.id, "ready");
      await ok("online", order.id, "completed");
    });

    it("online_staff may cancel a Pending order but not a confirmed one", async () => {
      const pending = await newOrder();
      await ok("online", pending.id, "cancelled");

      for (const upTo of [["confirmed"], ["confirmed", "processing"], ["confirmed", "processing", "ready"]] as Status[][]) {
        const order = await newOrder({ fulfilment: "delivery" });
        await walk(order, upTo, shop);
        await expectUnchanged(order, () =>
          refused("online", order.id, "cancelled", { code: PERMISSION_DENIED }),
        );
      }
      const dispatched = await newOrder({ fulfilment: "delivery" });
      await walk(dispatched, ["confirmed", "processing", "ready", "dispatched"], shop);
      await expectUnchanged(dispatched, () =>
        refused("online", dispatched.id, "cancelled", { code: PERMISSION_DENIED }, "customer refused"),
      );
    });

    it("a manager acts on orders of their own shop", async () => {
      const order = await newOrder({ branch: shop });
      await ok("manager", order.id, "confirmed");
      await ok("manager", order.id, "processing");
      await ok("manager", order.id, "cancelled");
    });

    it("a manager cannot see, so cannot move, a pickup order of another shop", async () => {
      const order = await newOrder({ branch: otherShop });
      for (const to of ["confirmed", "cancelled"] as Status[]) {
        await expectUnchanged(order, () => refused("manager", order.id, to, orderCode("not_found")));
      }
      // The owner can, and a manager cannot touch it afterwards either.
      await ok("owner", order.id, "confirmed");
      await expectUnchanged(order, () => refused("manager", order.id, "cancelled", orderCode("not_found")));
    });

    it("a manager may cancel a Pending delivery order that has no branch yet", async () => {
      const order = await newOrder({ fulfilment: "delivery" });
      await ok("manager", order.id, "cancelled");
    });

    it("a manager confirms a delivery order only at their own shop", async () => {
      for (const branch of [godown, otherShop]) {
        const order = await newOrder({ fulfilment: "delivery" });
        await expectUnchanged(order, () =>
          refused("manager", order.id, "confirmed", { code: PERMISSION_DENIED }, null, branch),
        );
      }
      const order = await newOrder({ fulfilment: "delivery" });
      await ok("manager", order.id, "confirmed", null, shop);
      const { data } = await admin.from("orders").select("branch_id").eq("id", order.id).single();
      expect(data!.branch_id).toBe(shop);
    });

    it("a manager cannot move a delivery order that was confirmed at another branch", async () => {
      const order = await newOrder({ fulfilment: "delivery" });
      await ok("owner", order.id, "confirmed", null, godown);
      await expectUnchanged(order, () => refused("manager", order.id, "processing", orderCode("not_found")));
    });

    it("owner and online_staff may pick any active branch for a delivery Confirm", async () => {
      const a = await newOrder({ fulfilment: "delivery" });
      await ok("owner", a.id, "confirmed", null, otherShop);
      const b = await newOrder({ fulfilment: "delivery" });
      await ok("online", b.id, "confirmed", null, godown);
    });
  });

  describe("Confirm (P3)", () => {
    it("deducts one online_order movement per line at the pickup shop", async () => {
      const order = await newOrder({
        lines: [
          { product_id: pA, quantity: 3 },
          { product_id: pB, quantity: 1 },
        ],
      });
      const beforeA = await onHand(shop, pA);
      const beforeB = await onHand(shop, pB);
      await ok("online", order.id, "confirmed");

      expect(await onHand(shop, pA)).toBe(beforeA - 3);
      expect(await onHand(shop, pB)).toBe(beforeB - 1);
      const moves = await movements(order);
      expect(moves).toHaveLength(2);
      expect(moves).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ branch_id: shop, product_id: pA, type: "online_order", quantity: -3, reference: order.number, created_by: userIds.online }),
          expect.objectContaining({ branch_id: shop, product_id: pB, type: "online_order", quantity: -1, reference: order.number }),
        ]),
      );
    });

    it("a delivery order gets the chosen branch, and the stock is deducted there only", async () => {
      const order = await newOrder({ fulfilment: "delivery" });
      const beforeGodown = await onHand(godown, pA);
      const beforeShop = await onHand(shop, pA);
      await ok("owner", order.id, "confirmed", null, godown);

      const { data } = await admin.from("orders").select("status, branch_id").eq("id", order.id).single();
      expect(data).toEqual({ status: "confirmed", branch_id: godown });
      expect(await onHand(godown, pA)).toBe(beforeGodown - 2);
      expect(await onHand(shop, pA)).toBe(beforeShop);
    });

    it("a delivery Confirm needs an active branch", async () => {
      const order = await newOrder({ fulfilment: "delivery" });
      const unknown = "00000000-0000-0000-0000-000000000009";
      for (const branch of [null, closedShop, unknown]) {
        await expectUnchanged(order, () =>
          refused("owner", order.id, "confirmed", orderCode("bad_branch"), null, branch),
        );
      }
    });

    it("a pickup Confirm may repeat the shop or leave it out, but not name another", async () => {
      const order = await newOrder({ branch: shop });
      await expectUnchanged(order, () =>
        refused("owner", order.id, "confirmed", orderCode("bad_branch"), null, otherShop),
      );
      await ok("owner", order.id, "confirmed", null, shop);
      const second = await newOrder({ branch: shop });
      await ok("owner", second.id, "confirmed");
    });

    it("a branch is only accepted on Confirm", async () => {
      const order = await newOrder();
      await ok("owner", order.id, "confirmed");
      await expectUnchanged(order, () =>
        refused("owner", order.id, "processing", orderCode("bad_branch"), null, shop),
      );
      const pending = await newOrder();
      await expectUnchanged(pending, () =>
        refused("owner", pending.id, "cancelled", orderCode("bad_branch"), null, shop),
      );
    });

    it("too little stock on one line refuses the whole Confirm and writes nothing", async () => {
      const order = await newOrder({
        lines: [
          { product_id: pA, quantity: 2 },
          { product_id: pB, quantity: 999 }, // only 10 at the shop
        ],
      });
      const beforeA = await onHand(shop, pA);
      await expectUnchanged(order, async () => {
        const error = await refused("owner", order.id, "confirmed", orderCode("out_of_stock"));
        expect(error.details).toBe(pB);
      });
      expect(await onHand(shop, pA)).toBe(beforeA);
    });

    it("a delivery order cannot be confirmed at a branch that has no stock", async () => {
      const order = await newOrder({ fulfilment: "delivery" });
      await expectUnchanged(order, async () => {
        const error = await refused("owner", order.id, "confirmed", orderCode("out_of_stock"), null, emptyShop);
        expect(error.details).toBe(pA);
      });
      // The same order can still be confirmed at a branch that has stock.
      await ok("owner", order.id, "confirmed", null, shop);
    });

    it("stock may be taken down to exactly zero, never below", async () => {
      const product = await createTestProduct(tmp, "edge", true, 100);
      await stock(shop, product, 3);
      const a = await newOrder({ lines: [{ product_id: product, quantity: 3 }] });
      const b = await newOrder({ lines: [{ product_id: product, quantity: 1 }] });
      await ok("owner", a.id, "confirmed");
      expect(await onHand(shop, product)).toBe(0);
      await refused("owner", b.id, "confirmed", orderCode("out_of_stock"));
      expect(await onHand(shop, product)).toBe(0);
    });

    it("a product made inactive after the order was placed can still be confirmed", async () => {
      const product = await createTestProduct(tmp, "later-off", true, 100);
      await stock(shop, product, 5);
      const order = await newOrder({ lines: [{ product_id: product, quantity: 2 }] });
      await admin.from("products").update({ is_active: false }).eq("id", product);
      await ok("owner", order.id, "confirmed");
      expect(await onHand(shop, product)).toBe(3);
    });
  });

  describe("bank transfer slip gate (invariant 7)", () => {
    const flag = async (order: NewOrder, value: string | null) => {
      const { error } = await admin.from("orders").update({ payment_proof_status: value }).eq("id", order.id);
      expect(error).toBeNull();
    };

    it.each([null, "submitted", "rejected"])("a bank-transfer order with the flag %s cannot be confirmed", async (value) => {
      const order = await newOrder({ payment: "bank_transfer" });
      await flag(order, value);
      await expectUnchanged(order, () => refused("owner", order.id, "confirmed", orderCode("slip_not_approved")));
    });

    it("an approved bank-transfer order is confirmed and deducts stock", async () => {
      const order = await newOrder({ payment: "bank_transfer" });
      await flag(order, "approved");
      await ok("manager", order.id, "confirmed");
      expect(await movements(order)).toHaveLength(1);
    });

    it("a bank-transfer order without an approved slip can still be cancelled", async () => {
      const order = await newOrder({ payment: "bank_transfer" });
      await ok("online", order.id, "cancelled");
    });

    it("a COD order is confirmed without any flag, and the flag cannot be set on COD", async () => {
      const order = await newOrder({ payment: "cod" });
      const { error } = await admin.from("orders").update({ payment_proof_status: "approved" }).eq("id", order.id);
      expect(error?.code).toBe(CHECK_VIOLATION);
      await ok("owner", order.id, "confirmed");
    });
  });

  describe("Cancel (P4, P5)", () => {
    const PATHS: Record<string, Status[]> = {
      confirmed: ["confirmed"],
      processing: ["confirmed", "processing"],
      ready: ["confirmed", "processing", "ready"],
      dispatched: ["confirmed", "processing", "ready", "dispatched"],
    };

    it.each(Object.keys(PATHS))("cancelling a %s order returns the stock at the same branch", async (from) => {
      const order = await newOrder({
        fulfilment: "delivery",
        lines: [
          { product_id: pA, quantity: 4 },
          { product_id: pB, quantity: 1 },
        ],
      });
      const beforeA = await onHand(shop, pA);
      const beforeB = await onHand(shop, pB);
      await walk(order, PATHS[from], shop);
      expect(await onHand(shop, pA)).toBe(beforeA - 4);

      await ok("manager", order.id, "cancelled", "  customer changed their mind \n");

      expect(await onHand(shop, pA)).toBe(beforeA);
      expect(await onHand(shop, pB)).toBe(beforeB);
      const moves = await movements(order);
      expect(moves.filter((m) => m.type === "online_order")).toHaveLength(2);
      const returns = moves.filter((m) => m.type === "return");
      expect(returns).toHaveLength(2);
      expect(returns).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ branch_id: shop, product_id: pA, quantity: 4, reason: "customer changed their mind", reference: order.number, created_by: userIds.manager }),
          expect.objectContaining({ branch_id: shop, product_id: pB, quantity: 1 }),
        ]),
      );
      const { data } = await admin.from("orders").select("status, branch_id").eq("id", order.id).single();
      expect(data).toEqual({ status: "cancelled", branch_id: shop });
    });

    it("the owner may cancel after Confirm too, and the stock returns to the godown it left", async () => {
      const order = await newOrder({ fulfilment: "delivery" });
      const before = await onHand(godown, pA);
      await walk(order, ["confirmed", "processing"], godown);
      await ok("owner", order.id, "cancelled");
      expect(await onHand(godown, pA)).toBe(before);
    });

    it("cancelling a Pending order writes no stock movement", async () => {
      const order = await newOrder();
      const before = await onHand(shop, pA);
      await ok("owner", order.id, "cancelled", "duplicate order");
      expect(await movements(order)).toEqual([]);
      expect(await onHand(shop, pA)).toBe(before);
    });

    describe("a Dispatched order", () => {
      const dispatched = async () => {
        const order = await newOrder({ fulfilment: "delivery" });
        await walk(order, ["confirmed", "processing", "ready", "dispatched"], shop);
        return order;
      };

      it.each([null, "", "   ", " \t\r\n "])("cannot be cancelled without a reason (%j)", async (reason) => {
        const order = await dispatched();
        await expectUnchanged(order, () =>
          refused("owner", order.id, "cancelled", orderCode("reason_required"), reason),
        );
      });

      it("cannot be cancelled with a reason over 500 characters, but 500 is fine", async () => {
        const order = await dispatched();
        await expectUnchanged(order, () =>
          refused("owner", order.id, "cancelled", orderCode("bad_reason"), "x".repeat(501)),
        );
        await ok("owner", order.id, "cancelled", "x".repeat(500));
      });

      it("is cancelled with a reason, kept in the history, the audit log and the return movements", async () => {
        const order = await dispatched();
        const before = await onHand(shop, pA);
        await ok("manager", order.id, "cancelled", "address not found");

        const { data: history } = await admin
          .from("order_status_history")
          .select("from_status, to_status, reason, changed_by")
          .eq("order_id", order.id)
          .order("created_at", { ascending: false })
          .limit(1);
        expect(history).toEqual([
          { from_status: "dispatched", to_status: "cancelled", reason: "address not found", changed_by: userIds.manager },
        ]);
        const { data: audit } = await admin
          .from("audit_log")
          .select("new_values")
          .eq("entity_id", order.id)
          .eq("new_values->>status", "cancelled");
        expect(audit).toHaveLength(1);
        expect(audit![0].new_values).toMatchObject({ reason: "address not found" });
        expect(await onHand(shop, pA)).toBe(before + 2);
      });
    });

    it("any other move may carry a reason, up to 500 characters", async () => {
      const order = await newOrder();
      await ok("owner", order.id, "confirmed", " checked by phone ");
      await refused("owner", order.id, "processing", orderCode("bad_reason"), "y".repeat(501));
      const { data } = await admin
        .from("order_status_history")
        .select("reason")
        .eq("order_id", order.id)
        .eq("to_status", "confirmed");
      expect(data).toEqual([{ reason: "checked by phone" }]);
    });

    it("a blank reason is stored as nothing", async () => {
      const order = await newOrder();
      await ok("owner", order.id, "confirmed", "  \n ");
      const { data } = await admin
        .from("order_status_history")
        .select("reason")
        .eq("order_id", order.id)
        .eq("to_status", "confirmed");
      expect(data).toEqual([{ reason: null }]);
    });
  });

  describe("history and audit log (P6)", () => {
    it("every move writes one history row and one audit row, with who and what changed", async () => {
      const order = await newOrder({ fulfilment: "delivery" });
      await ok("online", order.id, "confirmed", null, godown);
      await ok("owner", order.id, "processing", "packing");

      const { data: history } = await admin
        .from("order_status_history")
        .select("from_status, to_status, reason, changed_by")
        .eq("order_id", order.id)
        .order("created_at");
      expect(history).toEqual([
        { from_status: null, to_status: "pending", reason: null, changed_by: null },
        { from_status: "pending", to_status: "confirmed", reason: null, changed_by: userIds.online },
        { from_status: "confirmed", to_status: "processing", reason: "packing", changed_by: userIds.owner },
      ]);

      const { data: audit } = await admin
        .from("audit_log")
        .select("actor_id, entity, action, old_values, new_values")
        .eq("entity_id", order.id)
        .order("id");
      expect(audit).toEqual([
        {
          actor_id: userIds.online,
          entity: "orders",
          action: "order_status_change",
          old_values: { status: "pending", branch_id: null },
          new_values: { number: order.number, status: "confirmed", branch_id: godown, reason: null },
        },
        {
          actor_id: userIds.owner,
          entity: "orders",
          action: "order_status_change",
          old_values: { status: "confirmed", branch_id: godown },
          new_values: { number: order.number, status: "processing", branch_id: godown, reason: "packing" },
        },
      ]);
    });
  });

  describe("nobody writes the order tables directly", () => {
    it.each(ALL_ACTORS)("%s cannot update status, branch or the slip flag", async (actor) => {
      const order = await newOrder({ payment: "bank_transfer" });
      for (const patch of [
        { status: "completed" },
        { branch_id: godown },
        { payment_proof_status: "approved" },
      ]) {
        await expectUnchanged(order, async () => {
          const { error } = await clients[actor].from("orders").update(patch).eq("id", order.id);
          expect(error?.code).toBe(PERMISSION_DENIED);
        });
      }
      const { data } = await admin.from("orders").select("payment_proof_status").eq("id", order.id).single();
      expect(data!.payment_proof_status).toBeNull();
    });

    it.each(["owner", "online"] as const)("%s cannot write history, audit or online_order movements", async (actor) => {
      const order = await newOrder();
      const insertHistory = await clients[actor]
        .from("order_status_history")
        .insert({ order_id: order.id, from_status: "pending", to_status: "completed" });
      expect(insertHistory.error?.code).toBe(PERMISSION_DENIED);
      const insertAudit = await clients[actor]
        .from("audit_log")
        .insert({ entity: "orders", entity_id: order.id, action: "order_status_change" });
      expect(insertAudit.error?.code).toBe(PERMISSION_DENIED);
      const insertMovement = await clients[actor]
        .from("stock_movements")
        .insert({ branch_id: shop, product_id: pA, type: "online_order", quantity: -1 });
      expect(insertMovement.error?.code).toBe(PERMISSION_DENIED);
      expect(await snapshot(order)).toMatchObject({ history: 1, audit: 0, movements: 0 });
    });
  });
});
