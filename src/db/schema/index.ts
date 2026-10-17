import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import { auditLog } from "./audit";
import { branches } from "./branches";
import { categories, products } from "./catalog";
import { staffBranches, staffProfiles } from "./staff";
import { stockMovements, stockThresholds } from "./stock";

export * from "./enums";
export * from "./branches";
export * from "./staff";
export * from "./catalog";
export * from "./audit";
export * from "./stock";

export type Branch = InferSelectModel<typeof branches>;
export type NewBranch = InferInsertModel<typeof branches>;
export type StaffProfile = InferSelectModel<typeof staffProfiles>;
export type NewStaffProfile = InferInsertModel<typeof staffProfiles>;
export type StaffBranch = InferSelectModel<typeof staffBranches>;
export type NewStaffBranch = InferInsertModel<typeof staffBranches>;
export type Category = InferSelectModel<typeof categories>;
export type NewCategory = InferInsertModel<typeof categories>;
export type Product = InferSelectModel<typeof products>;
export type NewProduct = InferInsertModel<typeof products>;
export type AuditLogEntry = InferSelectModel<typeof auditLog>;
export type StockMovement = InferSelectModel<typeof stockMovements>;
export type NewStockMovement = InferInsertModel<typeof stockMovements>;
export type StockThreshold = InferSelectModel<typeof stockThresholds>;
export type NewStockThreshold = InferInsertModel<typeof stockThresholds>;
