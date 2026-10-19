CREATE TYPE "public"."payment_proof_status" AS ENUM('submitted', 'approved', 'rejected');--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_proof_status" "payment_proof_status";--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_proof_only_bank_transfer" CHECK ("orders"."payment_method" = 'bank_transfer' or "orders"."payment_proof_status" is null);