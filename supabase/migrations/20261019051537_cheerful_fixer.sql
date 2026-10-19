CREATE TYPE "public"."order_fulfilment" AS ENUM('pickup', 'delivery');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('pending', 'confirmed', 'processing', 'ready', 'dispatched', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('cod', 'bank_transfer');--> statement-breakpoint
CREATE TABLE "order_counters" (
	"year" integer PRIMARY KEY NOT NULL,
	"last_seq" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "order_counters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"product_name" text NOT NULL,
	"unit" text NOT NULL,
	"unit_price_paisa" bigint NOT NULL,
	"quantity" integer NOT NULL,
	"line_total_paisa" bigint NOT NULL,
	CONSTRAINT "order_items_order_product_unique" UNIQUE("order_id","product_id"),
	CONSTRAINT "order_items_quantity_range" CHECK ("order_items"."quantity" between 1 and 999),
	CONSTRAINT "order_items_amounts_non_negative" CHECK ("order_items"."unit_price_paisa" >= 0 and "order_items"."line_total_paisa" >= 0),
	CONSTRAINT "order_items_line_total_matches" CHECK ("order_items"."line_total_paisa" = "order_items"."unit_price_paisa" * "order_items"."quantity")
);
--> statement-breakpoint
ALTER TABLE "order_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "order_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"from_status" "order_status",
	"to_status" "order_status" NOT NULL,
	"reason" text,
	"changed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "order_status_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" text NOT NULL,
	"year" integer NOT NULL,
	"seq" integer NOT NULL,
	"status" "order_status" DEFAULT 'pending' NOT NULL,
	"fulfilment" "order_fulfilment" NOT NULL,
	"payment_method" "payment_method" NOT NULL,
	"branch_id" uuid,
	"customer_name" text NOT NULL,
	"customer_phone" text NOT NULL,
	"customer_email" text,
	"delivery_address" text,
	"note" text,
	"total_paisa" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_number_unique" UNIQUE("number"),
	CONSTRAINT "orders_year_seq_unique" UNIQUE("year","seq"),
	CONSTRAINT "orders_customer_name_length" CHECK (char_length("orders"."customer_name") between 1 and 100),
	CONSTRAINT "orders_customer_phone_format" CHECK ("orders"."customer_phone" ~ '^[0-9+ -]{7,20}$'),
	CONSTRAINT "orders_customer_email_format" CHECK ("orders"."customer_email" is null or (char_length("orders"."customer_email") <= 200 and "orders"."customer_email" ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$')),
	CONSTRAINT "orders_note_length" CHECK ("orders"."note" is null or char_length("orders"."note") between 1 and 500),
	CONSTRAINT "orders_total_non_negative" CHECK ("orders"."total_paisa" >= 0),
	CONSTRAINT "orders_fulfilment_fields" CHECK (("orders"."fulfilment" = 'pickup' and "orders"."branch_id" is not null and "orders"."delivery_address" is null)
        or ("orders"."fulfilment" = 'delivery' and "orders"."delivery_address" is not null and char_length("orders"."delivery_address") between 1 and 500))
);
--> statement-breakpoint
ALTER TABLE "orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_status_history_order_idx" ON "order_status_history" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE INDEX "orders_status_created_at_idx" ON "orders" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "orders_branch_idx" ON "orders" USING btree ("branch_id");