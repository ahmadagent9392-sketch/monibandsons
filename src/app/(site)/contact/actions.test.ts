import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/public", () => ({ createPublicClient: vi.fn() }));

import { createPublicClient } from "@/lib/supabase/public";
import { HONEYPOT_FIELD } from "@/lib/site/inquiry";
import { submitInquiry } from "./actions";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const valid = {
  name: " Ali Khan ",
  phone: "0300 1234567",
  email: "",
  topic: "products",
  message: "Do you stock 1/2 inch pipe?",
};

function fakeClient(result: { error: { code?: string; message: string } | null }) {
  const rpc = vi.fn(async () => ({ data: "new-id", ...result }));
  vi.mocked(createPublicClient).mockReturnValue({ rpc } as never);
  return rpc;
}

describe("submitInquiry", () => {
  beforeEach(() => vi.resetAllMocks());

  it("saves a valid inquiry through submit_inquiry with trimmed values", async () => {
    const rpc = fakeClient({ error: null });
    const state = await submitInquiry(undefined, form(valid));
    expect(state).toEqual({ success: true });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("submit_inquiry", {
      p_name: "Ali Khan",
      p_phone: "0300 1234567",
      p_email: null,
      p_topic: "products",
      p_message: "Do you stock 1/2 inch pipe?",
    });
  });

  it("returns field errors and the typed values, and calls nothing, for bad input", async () => {
    const rpc = fakeClient({ error: null });
    const state = await submitInquiry(undefined, form({ ...valid, name: "", phone: "abc" }));
    expect(rpc).not.toHaveBeenCalled();
    expect(state?.success).toBeUndefined();
    expect(state?.fieldErrors?.name?.[0]).toBe("Please enter your name");
    expect(state?.fieldErrors?.phone).toBeDefined();
    expect(state?.values?.message).toBe("Do you stock 1/2 inch pipe?");
    expect(state?.values?.phone).toBe("abc");
  });

  it("looks successful but saves nothing when the trap field is filled", async () => {
    const rpc = fakeClient({ error: null });
    const state = await submitInquiry(undefined, form({ ...valid, [HONEYPOT_FIELD]: "http://spam" }));
    expect(state).toEqual({ success: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("treats a missing topic as general", async () => {
    const rpc = fakeClient({ error: null });
    const noTopic: Record<string, string> = { ...valid };
    delete noTopic.topic;
    await submitInquiry(undefined, form(noTopic));
    expect(rpc).toHaveBeenCalledWith(
      "submit_inquiry",
      expect.objectContaining({ p_topic: "general" }),
    );
  });

  it("hides database text and keeps the typed values when the save fails", async () => {
    fakeClient({ error: { code: "XX000", message: "secret internal detail" } });
    const state = await submitInquiry(undefined, form(valid));
    expect(state?.success).toBeUndefined();
    expect(state?.error).toContain("could not send");
    expect(JSON.stringify(state)).not.toContain("secret internal detail");
    expect(state?.values?.name).toBe(" Ali Khan ");
  });

  it("gives a check message when the database rejects the input", async () => {
    fakeClient({ error: { code: "23514", message: "violates check constraint" } });
    const state = await submitInquiry(undefined, form(valid));
    expect(state?.error).toBe("Please check your details and try again.");
  });
});
