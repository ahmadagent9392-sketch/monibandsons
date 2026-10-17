CREATE TYPE "public"."stock_movement_type" AS ENUM('purchase', 'sale', 'adjustment', 'online_order', 'return', 'transfer_out', 'transfer_in');--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"type" "stock_movement_type" NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"reason" text,
	"reference" text,
	"created_by" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_movements_quantity_sign" CHECK (("stock_movements"."type" in ('purchase', 'return', 'transfer_in') and "stock_movements"."quantity" > 0)
        or ("stock_movements"."type" in ('sale', 'online_order', 'transfer_out') and "stock_movements"."quantity" < 0)
        or ("stock_movements"."type" = 'adjustment' and "stock_movements"."quantity" <> 0)),
	CONSTRAINT "stock_movements_adjustment_reason" CHECK ("stock_movements"."type" <> 'adjustment' or length(btrim("stock_movements"."reason")) > 0)
);
--> statement-breakpoint
ALTER TABLE "stock_movements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stock_thresholds" (
	"branch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"min_quantity" numeric(12, 3) NOT NULL,
	"updated_by" uuid DEFAULT auth.uid(),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_thresholds_branch_id_product_id_pk" PRIMARY KEY("branch_id","product_id"),
	CONSTRAINT "stock_thresholds_min_quantity_non_negative" CHECK ("stock_thresholds"."min_quantity" >= 0)
);
--> statement-breakpoint
ALTER TABLE "stock_thresholds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_thresholds" ADD CONSTRAINT "stock_thresholds_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_thresholds" ADD CONSTRAINT "stock_thresholds_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_movements_branch_product_idx" ON "stock_movements" USING btree ("branch_id","product_id");--> statement-breakpoint
CREATE INDEX "stock_movements_created_at_idx" ON "stock_movements" USING btree ("created_at");