import { randomUUID } from "node:crypto";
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

// Bank-transfer slips (011): payment_slip_target, submit_payment_proof,
// review_payment_proof, the payment_proofs table and the private payment-slips
// bucket. Test products, branches and orders carry the prefixes below and are
// removed (with their slips and files) in afterAll, and before the run in case
// an earlier run died. Order counter rows stay: numbers are never reused.

vi.setConfig({ testTimeout: 120_000 });

const tmp = "rls-tmp-slip-";
const CUSTOMER = "rls-tmp-slip-cust-";
const PHONE = "0300 1234567";
const CHECK_VIOLATION = "23514";
const BUCKET = "payment-slips";
const ZERO_UUID = "00000000-0000-0000-0000-000000000000";
// A few bytes with a PNG signature; the database only checks name, size and type.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 7)]);

type Row = Record<string, unknown>;
type NewOrder = { id: string; number: string };
type Slip = { path: string; size: number; contentType: string };

describe("bank-transfer slips (011)", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;
  let userIds: Record<UserKey, string>;
  let shop: string; // seed shop; the manager is linked to it
  let otherShop: string; // active shop the manager is NOT linked to
  let pA: string;

  const makeBranch = async () => {
    const { data, error } = await admin
      .from("branches")
      .insert({
        name: `${tmp}branch-${Date.now()}`,
        code: `T${Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, "0")}`,
        kind: "shop",
        is_active: true,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return data.id as string;
  };

  /** A Pending order placed through place_order, as the website does it. */
  const newOrder = async (
    over: { fulfilment?: "pickup" | "delivery"; payment?: "cod" | "bank_transfer"; branch?: string } = {},
  ): Promise<NewOrder> => {
    const fulfilment = over.fulfilment ?? "pickup";
    const { data, error } = await admin.rpc("place_order", {
      p_customer: {
        name: `${CUSTOMER}${Date.now()}`,
        phone: PHONE,
        fulfilment,
        payment_method: over.payment ?? "bank_transfer",
        ...(fulfilment === "pickup"
          ? { branch_id: over.branch ?? shop }
          : { delivery_address: "House 1, Street 2, Lahore" }),
      },
      p_lines: [{ product_id: pA, quantity: 1 }],
    });
    expect(error).toBeNull();
    const row = (data as Row[])[0];
    return { id: row.order_id as string, number: row.order_number as string };
  };

  /** Put a file in the bucket as the server action would (secret key). */
  const upload = async (order: NewOrder, over: { bytes?: Buffer; type?: string; ext?: string } = {}): Promise<Slip> => {
    const bytes = over.bytes ?? PNG;
    const contentType = over.type ?? "image/png";
    const path = `${order.id}/${randomUUID()}.${over.ext ?? "png"}`;
    const { error } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType });
    expect(error).toBeNull();
    return { path, size: bytes.length, contentType };
  };

  // payment_slip_target and submit_payment_proof are server-only (014 D1): the upload
  // action calls them with the secret key, so the tests do the same. Other actors are
  // refused in "server-only" below.
  const target = (number: string, phone: string | null = PHONE) =>
    admin.rpc("payment_slip_target", { p_number: number, p_phone: phone });

  const submit = (number: string, slip: Slip, phone: string | null = PHONE, over: Row = {}) =>
    admin.rpc("submit_payment_proof", {
      p_number: number,
      p_phone: phone,
      p_path: slip.path,
      p_content_type: slip.contentType,
      p_size: slip.size,
      ...over,
    });

  const review = (actor: Actor, id: string, decision: string | null, reason?: string | null) =>
    clients[actor].rpc("review_payment_proof", { p_order_id: id, p_decision: decision, p_reason: reason ?? null });

  const orderCode = (code: string) => ({ code: CHECK_VIOLATION, message: `order:${code}` });

  /** A submitted slip: file uploaded and recorded. */
  const submitted = async (order: NewOrder) => {
    const slip = await upload(order);
    const { data, error } = await submit(order.number, slip);
    expect(error).toBeNull();
    return { slip, proofId: data as string };
  };

  const files = async (order: NewOrder) => {
    const { data, error } = await admin.storage.from(BUCKET).list(order.id);
    if (error) throw new Error(error.message);
    return data.length;
  };

  /** Everything an upload or a review would change, to prove a refusal changed nothing. */
  const snapshot = async (order: NewOrder) => {
    const { data: o } = await admin
      .from("orders")
      .select("status, payment_proof_status")
      .eq("id", order.id)
      .single();
    const { data: proofs } = await admin
      .from("payment_proofs")
      .select("id, status, review_reason, reviewed_by")
      .eq("order_id", order.id)
      .order("id");
    const count = async (table: string, column: string) => {
      const { count: c, error } = await admin
        .from(table)
        .select("*", { count: "exact", head: true })
        .eq(column, order.id);
      if (error) throw new Error(error.message);
      return c;
    };
    return {
      order: o,
      proofs,
      history: await count("order_status_history", "order_id"),
      audit: await count("audit_log", "entity_id"),
      files: await files(order),
    };
  };

  const expectUnchanged = async (order: NewOrder, run: () => Promise<unknown>) => {
    const before = await snapshot(order);
    await run();
    expect(await snapshot(order)).toEqual(before);
  };

  const audit = async (order: NewOrder, action: string) => {
    const { data, error } = await admin
      .from("audit_log")
      .select("actor_id, old_values, new_values")
      .eq("entity_id", order.id)
      .eq("action", action);
    if (error) throw new Error(error.message);
    return data ?? [];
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
    ({ shop } = await seedBranchIds());
    otherShop = await makeBranch();
    pA = await createTestProduct(tmp, "a", true, 1000);
    for (const branch of [shop, otherShop]) {
      const { error } = await admin
        .from("stock_movements")
        .insert({ branch_id: branch, product_id: pA, type: "purchase", quantity: 100, created_by: userIds.owner });
      if (error) throw new Error(error.message);
    }
  });

  afterAll(async () => {
    await cleanup();
  });

  describe("payment_slip_target", () => {
    it("returns the order id for a Pending bank-transfer order, matching the phone by its digits", async () => {
      const order = await newOrder();
      for (const phone of [PHONE, "0300-1234567", "03001234567", " 0300 123 4567 "]) {
        const { data, error } = await target(order.number, phone);
        expect(error).toBeNull();
        expect(data).toBe(order.id);
      }
    });

    it("gives the same refusal for a wrong number, wrong phone, empty phone and null input", async () => {
      const order = await newOrder();
      for (const [number, phone] of [
        ["WEB-0000-000000", PHONE],
        [order.number, "0300 7654321"],
        [order.number, "+92 300 1234567"],
        [order.number, ""],
        [order.number, "abc"],
        [order.number, null],
      ] as const) {
        const { data, error } = await target(number, phone);
        expect(error).toMatchObject(orderCode("slip_not_accepted"));
        expect(data).toBeNull();
      }
      const { error } = await admin.rpc("payment_slip_target", { p_number: null, p_phone: PHONE });
      expect(error).toMatchObject(orderCode("slip_not_accepted"));
    });

    it("refuses a COD order with the same message", async () => {
      const cod = await newOrder({ payment: "cod" });
      const { error } = await target(cod.number);
      expect(error).toMatchObject(orderCode("slip_not_accepted"));
    });

    it("refuses an order that is no longer Pending", async () => {
      const order = await newOrder();
      const { error: cancelError } = await clients.owner.rpc("change_order_status", {
        p_order_id: order.id,
        p_to: "cancelled",
      });
      expect(cancelError).toBeNull();
      const { error } = await target(order.number);
      expect(error).toMatchObject(orderCode("slip_not_accepted"));
    });

    it("refuses while a slip is submitted or approved, and accepts again after a rejection", async () => {
      const order = await newOrder();
      await submitted(order);
      expect((await target(order.number)).error).toMatchObject(orderCode("slip_not_accepted"));

      expect((await review("owner", order.id, "rejected")).error).toBeNull();
      expect((await target(order.number)).data).toBe(order.id);

      await submitted(order);
      expect((await review("owner", order.id, "approved")).error).toBeNull();
      expect((await target(order.number)).error).toMatchObject(orderCode("slip_not_accepted"));
    });

    it("writes nothing", async () => {
      const order = await newOrder();
      await expectUnchanged(order, async () => {
        await target(order.number);
      });
    });
  });

  describe("submit_payment_proof", () => {
    it("records the slip, sets the flag, audits it, and leaves status and history alone", async () => {
      const order = await newOrder();
      const before = await snapshot(order);
      const slip = await upload(order);
      const { data, error } = await submit(order.number, slip, "0300-1234567");
      expect(error).toBeNull();
      expect(data).toEqual(expect.any(String));

      const { data: proofs } = await admin.from("payment_proofs").select("*").eq("order_id", order.id);
      expect(proofs).toHaveLength(1);
      expect(proofs![0]).toMatchObject({
        id: data,
        storage_path: slip.path,
        content_type: "image/png",
        size_bytes: slip.size,
        status: "submitted",
        review_reason: null,
        reviewed_by: null,
        reviewed_at: null,
      });

      const after = await snapshot(order);
      expect(after.order).toEqual({ status: "pending", payment_proof_status: "submitted" });
      expect(after.history).toBe(before.history);

      const rows = await audit(order, "payment_proof_submit");
      expect(rows).toHaveLength(1);
      expect(rows[0].actor_id).toBeNull();
      expect(rows[0].new_values).toMatchObject({ number: order.number, proof_id: data, path: slip.path });
    });

    it.each(ALL_ACTORS)("%s cannot call it directly (server-only)", async (actor) => {
      const order = await newOrder();
      const slip = await upload(order);
      const args = { p_number: order.number, p_phone: PHONE };
      const t = await clients[actor].rpc("payment_slip_target", args);
      expect(t.error?.code).toBe(PERMISSION_DENIED);
      const sub = await clients[actor].rpc("submit_payment_proof", {
        ...args,
        p_path: slip.path,
        p_content_type: slip.contentType,
        p_size: slip.size,
      });
      expect(sub.error?.code).toBe(PERMISSION_DENIED);
      expect((await snapshot(order)).order).toEqual({ status: "pending", payment_proof_status: null });
    });

    it("refuses a second slip while the first waits for review", async () => {
      const order = await newOrder();
      await submitted(order);
      const second = await upload(order);
      await expectUnchanged(order, async () => {
        const { error } = await submit(order.number, second);
        expect(error).toMatchObject(orderCode("slip_not_accepted"));
      });
    });

    it("refuses a wrong phone, wrong number, COD order and cancelled order, writing nothing", async () => {
      const order = await newOrder();
      const slip = await upload(order);
      await expectUnchanged(order, async () => {
        for (const [number, phone] of [
          [order.number, "0300 7654321"],
          [order.number, ""],
          ["WEB-0000-000000", PHONE],
        ] as const) {
          const { data, error } = await submit(number, slip, phone);
          expect(error).toMatchObject(orderCode("slip_not_accepted"));
          expect(data).toBeNull();
        }
      });

      const cod = await newOrder({ payment: "cod" });
      const codSlip = await upload(cod);
      await expectUnchanged(cod, async () => {
        expect((await submit(cod.number, codSlip)).error).toMatchObject(orderCode("slip_not_accepted"));
      });

      const cancelled = await newOrder();
      const cancelledSlip = await upload(cancelled);
      await clients.owner.rpc("change_order_status", { p_order_id: cancelled.id, p_to: "cancelled" });
      await expectUnchanged(cancelled, async () => {
        expect((await submit(cancelled.number, cancelledSlip)).error).toMatchObject(
          orderCode("slip_not_accepted"),
        );
      });
    });

    it("refuses a bad file reference with bad_slip, writing nothing", async () => {
      const order = await newOrder();
      const other = await newOrder();
      const slip = await upload(order);
      const foreign = await upload(other); // a real file, but in another order's folder
      const cases: [string, Slip, Row][] = [
        ["other order's folder", foreign, {}],
        ["missing object", { ...slip, path: `${order.id}/${randomUUID()}.png` }, {}],
        ["wrong size", slip, { p_size: slip.size + 1 }],
        ["zero size", slip, { p_size: 0 }],
        ["over 5 MB", slip, { p_size: 5_242_881 }],
        ["bad content type", slip, { p_content_type: "text/html" }],
        ["null content type", slip, { p_content_type: null }],
        ["null path", slip, { p_path: null }],
        ["null size", slip, { p_size: null }],
        ["no folder", { ...slip, path: "x.png" }, {}],
      ];
      await expectUnchanged(order, async () => {
        for (const [label, file, over] of cases) {
          const { data, error } = await submit(order.number, file, PHONE, over);
          expect(error, label).toMatchObject(orderCode("bad_slip"));
          expect(data).toBeNull();
        }
      });
    });

    it("a file in the bucket under a path that only starts like the order id is refused", async () => {
      const order = await newOrder();
      const slip = await upload(order);
      const lookalike: Slip = { ...slip, path: slip.path.replace("/", "x") };
      const { error } = await submit(order.number, lookalike);
      expect(error).toMatchObject(orderCode("bad_slip"));
    });

    it("after a rejection a new slip is accepted and both are kept", async () => {
      const order = await newOrder();
      const first = await submitted(order);
      expect((await review("manager", order.id, "rejected", "Blurry")).error).toBeNull();

      const second = await upload(order);
      const { error } = await submit(order.number, second);
      expect(error).toBeNull();

      const { data: proofs } = await admin
        .from("payment_proofs")
        .select("storage_path, status, review_reason")
        .eq("order_id", order.id)
        .order("created_at");
      expect(proofs).toEqual([
        { storage_path: first.slip.path, status: "rejected", review_reason: "Blurry" },
        { storage_path: second.path, status: "submitted", review_reason: null },
      ]);
      const { data: o } = await admin.from("orders").select("payment_proof_status").eq("id", order.id).single();
      expect(o!.payment_proof_status).toBe("submitted");
      expect(await files(order)).toBe(2);
    });

    it("two uploads at the same moment give one winner and one proof", async () => {
      const order = await newOrder();
      const a = await upload(order);
      const b = await upload(order);
      const [ra, rb] = await Promise.all([submit(order.number, a), submit(order.number, b)]);
      expect([ra.error, rb.error].filter((e) => e === null)).toHaveLength(1);
      const failed = ra.error ?? rb.error;
      expect(failed).toMatchObject(orderCode("slip_not_accepted"));
      const { count } = await admin
        .from("payment_proofs")
        .select("*", { count: "exact", head: true })
        .eq("order_id", order.id);
      expect(count).toBe(1);
    });
  });

  describe("review_payment_proof", () => {
    it("owner approves: proof, flag and audit are updated, status and history are not", async () => {
      const order = await newOrder();
      const { proofId } = await submitted(order);
      const before = await snapshot(order);
      const { data, error } = await review("owner", order.id, "approved");
      expect(error).toBeNull();
      expect(data).toEqual([{ changed_order_id: order.id, new_proof_status: "approved" }]);

      const { data: proof } = await admin.from("payment_proofs").select("*").eq("id", proofId).single();
      expect(proof).toMatchObject({ status: "approved", review_reason: null, reviewed_by: userIds.owner });
      expect(proof!.reviewed_at).not.toBeNull();
      const after = await snapshot(order);
      expect(after.order).toEqual({ status: "pending", payment_proof_status: "approved" });
      expect(after.history).toBe(before.history);

      const rows = await audit(order, "payment_proof_review");
      expect(rows).toHaveLength(1);
      expect(rows[0].actor_id).toBe(userIds.owner);
      expect(rows[0].old_values).toEqual({ payment_proof_status: "submitted" });
      expect(rows[0].new_values).toMatchObject({ proof_id: proofId, payment_proof_status: "approved", reason: null });
    });

    it("a manager of the shop rejects with a trimmed reason; a blank reason is stored as nothing", async () => {
      const order = await newOrder();
      const { proofId } = await submitted(order);
      expect((await review("manager", order.id, "rejected", "  Amount is wrong  ")).error).toBeNull();
      const { data: proof } = await admin.from("payment_proofs").select("*").eq("id", proofId).single();
      expect(proof).toMatchObject({ status: "rejected", review_reason: "Amount is wrong", reviewed_by: userIds.manager });

      const second = await newOrder();
      await submitted(second);
      expect((await review("owner", second.id, "rejected", "   ")).error).toBeNull();
      const { data: p2 } = await admin.from("payment_proofs").select("review_reason").eq("order_id", second.id).single();
      expect(p2!.review_reason).toBeNull();
    });

    it("a manager may review a Pending delivery order that has no branch yet", async () => {
      const order = await newOrder({ fulfilment: "delivery" });
      await submitted(order);
      expect((await review("manager", order.id, "approved")).error).toBeNull();
    });

    it("online_staff, cashier, inactive and anonymous are refused, writing nothing", async () => {
      const order = await newOrder();
      await submitted(order);
      await expectUnchanged(order, async () => {
        for (const actor of ["online", "cashier", "inactive", "anon"] as const) {
          const { data, error } = await review(actor, order.id, "approved");
          expect(error?.code, actor).toBe(PERMISSION_DENIED);
          expect(data).toBeNull();
        }
      });
    });

    it("a manager gets not_found for another shop's order", async () => {
      const order = await newOrder({ branch: otherShop });
      await submitted(order);
      await expectUnchanged(order, async () => {
        expect((await review("manager", order.id, "approved")).error).toMatchObject(orderCode("not_found"));
      });
      expect((await review("owner", order.id, "approved")).error).toBeNull();
    });

    it("an unknown or null order id is not_found", async () => {
      for (const actor of ["owner", "manager"] as const) {
        expect((await review(actor, ZERO_UUID, "approved")).error).toMatchObject(orderCode("not_found"));
      }
      const { error } = await clients.owner.rpc("review_payment_proof", { p_order_id: null, p_decision: "approved" });
      expect(error).toMatchObject(orderCode("not_found"));
    });

    it("only approved or rejected are decisions; the reason is at most 500 characters", async () => {
      const order = await newOrder();
      await submitted(order);
      await expectUnchanged(order, async () => {
        expect((await review("owner", order.id, "submitted")).error).toMatchObject(orderCode("bad_decision"));
        expect((await review("owner", order.id, null)).error).toMatchObject(orderCode("bad_decision"));
        expect((await review("owner", order.id, "rejected", "x".repeat(501))).error).toMatchObject(
          orderCode("bad_reason"),
        );
      });
      expect((await review("owner", order.id, "rejected", "x".repeat(500))).error).toBeNull();
    });

    it("refuses when there is no submitted slip: none yet, already decided, COD, or not Pending", async () => {
      const none = await newOrder();
      await expectUnchanged(none, async () => {
        expect((await review("owner", none.id, "approved")).error).toMatchObject(orderCode("bad_transition"));
      });

      const decided = await newOrder();
      await submitted(decided);
      expect((await review("owner", decided.id, "approved")).error).toBeNull();
      await expectUnchanged(decided, async () => {
        // Also the stale page: the second reviewer arrives after the first.
        expect((await review("owner", decided.id, "rejected")).error).toMatchObject(orderCode("bad_transition"));
        expect((await review("manager", decided.id, "approved")).error).toMatchObject(orderCode("bad_transition"));
      });

      const cod = await newOrder({ payment: "cod" });
      expect((await review("owner", cod.id, "approved")).error).toMatchObject(orderCode("bad_transition"));

      const cancelled = await newOrder();
      await submitted(cancelled);
      await clients.owner.rpc("change_order_status", { p_order_id: cancelled.id, p_to: "cancelled" });
      await expectUnchanged(cancelled, async () => {
        expect((await review("owner", cancelled.id, "approved")).error).toMatchObject(orderCode("bad_transition"));
      });
    });

    it("two reviews at the same moment give one winner", async () => {
      const order = await newOrder();
      await submitted(order);
      const [a, b] = await Promise.all([review("owner", order.id, "approved"), review("manager", order.id, "rejected")]);
      expect([a.error, b.error].filter((e) => e === null)).toHaveLength(1);
      expect(a.error ?? b.error).toMatchObject(orderCode("bad_transition"));
      expect(await audit(order, "payment_proof_review")).toHaveLength(1);
    });

    it("only the newest slip is reviewed; an older rejected one stays as it was", async () => {
      const order = await newOrder();
      const first = await submitted(order);
      await review("owner", order.id, "rejected", "Too dark");
      const second = await submitted(order);
      expect((await review("owner", order.id, "approved")).error).toBeNull();

      const { data: proofs } = await admin.from("payment_proofs").select("id, status, review_reason");
      const mine = (proofs ?? []).filter((p) => [first.proofId, second.proofId].includes(p.id as string));
      expect(mine.find((p) => p.id === first.proofId)).toMatchObject({ status: "rejected", review_reason: "Too dark" });
      expect(mine.find((p) => p.id === second.proofId)).toMatchObject({ status: "approved" });
    });
  });

  describe("the Confirm gate (010) with real slips", () => {
    it("Confirm is refused while submitted or rejected and works once approved", async () => {
      const order = await newOrder();
      const confirm = () => clients.owner.rpc("change_order_status", { p_order_id: order.id, p_to: "confirmed" });

      expect((await confirm()).error).toMatchObject(orderCode("slip_not_approved"));
      await submitted(order);
      expect((await confirm()).error).toMatchObject(orderCode("slip_not_approved"));
      await review("owner", order.id, "rejected");
      expect((await confirm()).error).toMatchObject(orderCode("slip_not_approved"));
      await submitted(order);
      await review("owner", order.id, "approved");
      expect((await confirm()).error).toBeNull();
    });

    it("an approved order that is confirmed no longer takes a slip", async () => {
      const order = await newOrder();
      await submitted(order);
      await review("owner", order.id, "approved");
      await clients.owner.rpc("change_order_status", { p_order_id: order.id, p_to: "confirmed" });
      expect((await target(order.number)).error).toMatchObject(orderCode("slip_not_accepted"));
    });
  });

  describe("who can read slips", () => {
    it("owner, online_staff and the manager of the shop read the rows; others read none", async () => {
      const mine = await newOrder();
      const theirs = await newOrder({ branch: otherShop });
      const a = await submitted(mine);
      const b = await submitted(theirs);

      const ids = async (actor: Actor) => {
        const { data, error } = await clients[actor].from("payment_proofs").select("id");
        return { error, ids: (data ?? []).map((r) => r.id as string) };
      };

      for (const actor of ["owner", "online"] as const) {
        const { error, ids: seen } = await ids(actor);
        expect(error).toBeNull();
        expect(seen).toEqual(expect.arrayContaining([a.proofId, b.proofId]));
      }
      const manager = await ids("manager");
      expect(manager.ids).toContain(a.proofId);
      expect(manager.ids).not.toContain(b.proofId);

      for (const actor of ["cashier", "inactive"] as const) {
        const { error, ids: seen } = await ids(actor);
        expect(error).toBeNull();
        expect(seen).toEqual([]);
      }
      const anon = await ids("anon");
      expect(anon.error?.code).toBe(PERMISSION_DENIED);
    });

    it("the file is readable by the same people, through a signed link or a download", async () => {
      const mine = await newOrder();
      const theirs = await newOrder({ branch: otherShop });
      const a = await submitted(mine);
      const b = await submitted(theirs);
      const read = async (actor: Actor, path: string) => {
        const signed = await clients[actor].storage.from(BUCKET).createSignedUrl(path, 60);
        const download = await clients[actor].storage.from(BUCKET).download(path);
        return { signed: !signed.error && !!signed.data?.signedUrl, download: !download.error };
      };

      for (const actor of ["owner", "online"] as const) {
        expect(await read(actor, a.slip.path)).toEqual({ signed: true, download: true });
        expect(await read(actor, b.slip.path)).toEqual({ signed: true, download: true });
      }
      expect(await read("manager", a.slip.path)).toEqual({ signed: true, download: true });
      expect(await read("manager", b.slip.path)).toEqual({ signed: false, download: false });
      for (const actor of ["cashier", "inactive", "anon"] as const) {
        expect(await read(actor, a.slip.path)).toEqual({ signed: false, download: false });
      }
    });

    it("a signed link is a link to the real bytes", async () => {
      const order = await newOrder();
      const { slip } = await submitted(order);
      const { data } = await clients.owner.storage.from(BUCKET).createSignedUrl(slip.path, 60);
      const response = await fetch(data!.signedUrl);
      expect(response.status).toBe(200);
      expect(Buffer.from(await response.arrayBuffer()).equals(PNG)).toBe(true);
    });

    it("the bucket is private with the 5 MB and type limits", async () => {
      const { data, error } = await admin.storage.getBucket(BUCKET);
      expect(error).toBeNull();
      expect(data).toMatchObject({
        public: false,
        file_size_limit: 5_242_880,
        allowed_mime_types: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
      });
      const order = await newOrder();
      const { slip } = await submitted(order);
      const { data: pub } = clients.anon.storage.from(BUCKET).getPublicUrl(slip.path);
      expect((await fetch(pub.publicUrl)).status).not.toBe(200);
    });
  });

  describe("nobody writes directly", () => {
    it.each(ALL_ACTORS)("%s cannot insert, update or delete payment_proofs", async (actor) => {
      const order = await newOrder();
      const { proofId, slip } = await submitted(order);
      const client = clients[actor];

      const insert = await client
        .from("payment_proofs")
        .insert({ order_id: order.id, storage_path: `${order.id}/${randomUUID()}.png`, content_type: "image/png", size_bytes: 10 });
      expect(insert.error?.code).toBe(PERMISSION_DENIED);
      const update = await client.from("payment_proofs").update({ status: "approved" }).eq("id", proofId);
      expect(update.error?.code).toBe(PERMISSION_DENIED);
      const remove = await client.from("payment_proofs").delete().eq("id", proofId);
      expect(remove.error?.code).toBe(PERMISSION_DENIED);

      const { data } = await admin.from("payment_proofs").select("status, storage_path").eq("id", proofId).single();
      expect(data).toEqual({ status: "submitted", storage_path: slip.path });
    });

    it.each(ALL_ACTORS)("%s cannot set the flag on the order directly", async (actor) => {
      const order = await newOrder();
      const { error } = await clients[actor].from("orders").update({ payment_proof_status: "approved" }).eq("id", order.id);
      expect(error?.code).toBe(PERMISSION_DENIED);
      const { data } = await admin.from("orders").select("payment_proof_status").eq("id", order.id).single();
      expect(data!.payment_proof_status).toBeNull();
    });

    it.each(ALL_ACTORS)("%s cannot upload, overwrite or remove files in the bucket", async (actor) => {
      const order = await newOrder();
      const { slip } = await submitted(order);
      const client = clients[actor];

      const up = await client.storage.from(BUCKET).upload(`${order.id}/${randomUUID()}.png`, PNG, { contentType: "image/png" });
      expect(up.error).not.toBeNull();
      const over = await client.storage.from(BUCKET).upload(slip.path, Buffer.alloc(10), {
        contentType: "image/png",
        upsert: true,
      });
      expect(over.error).not.toBeNull();
      await client.storage.from(BUCKET).remove([slip.path]);

      expect(await files(order)).toBe(1);
      const { data } = await admin.storage.from(BUCKET).download(slip.path);
      expect(Buffer.from(await data!.arrayBuffer()).equals(PNG)).toBe(true);
    });

    it("the audit rows of a slip cannot be inserted by staff", async () => {
      const order = await newOrder();
      const { error } = await clients.owner
        .from("audit_log")
        .insert({ entity: "orders", entity_id: order.id, action: "payment_proof_review" });
      expect(error).not.toBeNull();
      expect(await audit(order, "payment_proof_review")).toHaveLength(0);
    });
  });
});
