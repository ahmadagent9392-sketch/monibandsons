import { describe, expect, it } from "vitest";
import {
  createStaffSchema,
  setStaffActiveSchema,
  staffFormToObject,
  updateStaffSchema,
} from "./schema";

const A = "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f";
const B = "7a2a9c7f-7d6d-4e2d-8b5f-3c2a4d5e6f70";
const USER = "8b3b0d80-8e7e-4f3e-9c60-4d3b5e6f7081";

const base = { email: "A@Example.com ", fullName: " Ali ", password: "longenough" };

describe("createStaffSchema branch rules (D2)", () => {
  it("cashier needs exactly one branch", () => {
    expect(createStaffSchema.safeParse({ ...base, role: "cashier", branchIds: [] }).success).toBe(false);
    expect(createStaffSchema.safeParse({ ...base, role: "cashier", branchIds: [A, B] }).success).toBe(false);
    expect(createStaffSchema.safeParse({ ...base, role: "cashier", branchIds: [A] }).success).toBe(true);
  });

  it("branch_manager needs at least one branch", () => {
    expect(createStaffSchema.safeParse({ ...base, role: "branch_manager", branchIds: [] }).success).toBe(false);
    expect(createStaffSchema.safeParse({ ...base, role: "branch_manager", branchIds: [A] }).success).toBe(true);
    expect(createStaffSchema.safeParse({ ...base, role: "branch_manager", branchIds: [A, B] }).success).toBe(true);
  });

  it("online_staff may have zero or more branches", () => {
    expect(createStaffSchema.safeParse({ ...base, role: "online_staff", branchIds: [] }).success).toBe(true);
    expect(createStaffSchema.safeParse({ ...base, role: "online_staff", branchIds: [A, B] }).success).toBe(true);
  });

  it("owner must have no branches", () => {
    expect(createStaffSchema.safeParse({ ...base, role: "owner", branchIds: [] }).success).toBe(true);
    expect(createStaffSchema.safeParse({ ...base, role: "owner", branchIds: [A] }).success).toBe(false);
  });

  it("reports the branch error on the branchIds field", () => {
    const result = createStaffSchema.safeParse({ ...base, role: "cashier", branchIds: [] });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path[0] === "branchIds")).toBe(true);
    }
  });

  it("de-duplicates repeated branch ids before counting", () => {
    const result = createStaffSchema.safeParse({ ...base, role: "cashier", branchIds: [A, A] });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.branchIds).toEqual([A]);
  });
});

describe("createStaffSchema fields", () => {
  it("normalises email and name", () => {
    const result = createStaffSchema.parse({ ...base, role: "online_staff", branchIds: [] });
    expect(result.email).toBe("a@example.com");
    expect(result.fullName).toBe("Ali");
  });

  it("rejects a short password, an over-long password and a bad email", () => {
    const ok = { ...base, role: "online_staff", branchIds: [] };
    expect(createStaffSchema.safeParse({ ...ok, password: "short" }).success).toBe(false);
    expect(createStaffSchema.safeParse({ ...ok, password: "x".repeat(73) }).success).toBe(false);
    expect(createStaffSchema.safeParse({ ...ok, email: "not-an-email" }).success).toBe(false);
  });

  it("rejects an unknown role and a non-uuid branch id", () => {
    expect(createStaffSchema.safeParse({ ...base, role: "admin", branchIds: [] }).success).toBe(false);
    expect(createStaffSchema.safeParse({ ...base, role: "cashier", branchIds: ["nope"] }).success).toBe(false);
  });
});

describe("updateStaffSchema", () => {
  it("applies the same branch rules and needs a uuid user id", () => {
    expect(updateStaffSchema.safeParse({ userId: USER, fullName: "Ali", role: "cashier", branchIds: [] }).success).toBe(false);
    expect(updateStaffSchema.safeParse({ userId: USER, fullName: "Ali", role: "cashier", branchIds: [A] }).success).toBe(true);
    expect(updateStaffSchema.safeParse({ userId: "x", fullName: "Ali", role: "cashier", branchIds: [A] }).success).toBe(false);
  });
});

describe("setStaffActiveSchema and staffFormToObject", () => {
  it("turns the form string into a boolean", () => {
    expect(setStaffActiveSchema.parse({ userId: USER, active: "false" }).active).toBe(false);
    expect(setStaffActiveSchema.safeParse({ userId: USER, active: "maybe" }).success).toBe(false);
  });

  it("collects repeated branchIds checkboxes into an array", () => {
    const fd = new FormData();
    fd.append("role", "branch_manager");
    fd.append("branchIds", A);
    fd.append("branchIds", B);
    expect(staffFormToObject(fd).branchIds).toEqual([A, B]);
  });
});
