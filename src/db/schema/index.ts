import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import { branches } from "./branches";
import { staffBranches, staffProfiles } from "./staff";

export * from "./enums";
export * from "./branches";
export * from "./staff";

export type Branch = InferSelectModel<typeof branches>;
export type NewBranch = InferInsertModel<typeof branches>;
export type StaffProfile = InferSelectModel<typeof staffProfiles>;
export type NewStaffProfile = InferInsertModel<typeof staffProfiles>;
export type StaffBranch = InferSelectModel<typeof staffBranches>;
export type NewStaffBranch = InferInsertModel<typeof staffBranches>;
