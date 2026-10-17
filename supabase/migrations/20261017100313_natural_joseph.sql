CREATE TABLE "invoice_counters" (
	"branch_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"last_seq" integer NOT NULL,
	CONSTRAINT "invoice_counters_branch_id_year_pk" PRIMARY KEY("branch_id","year")
);
--> statement-breakpoint
ALTER TABLE "invoice_counters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoice_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"product_name" text NOT NULL,
	"unit" text NOT NULL,
	"unit_price_paisa" bigint NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"line_total_paisa" bigint NOT NULL,
	CONSTRAINT "invoice_items_quantity_positive" CHECK ("invoice_items"."quantity" > 0),
	CONSTRAINT "invoice_items_amounts_non_negative" CHECK ("invoice_items"."unit_price_paisa" >= 0 and "invoice_items"."line_total_paisa" >= 0)
);
--> statement-breakpoint
ALTER TABLE "invoice_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" uuid NOT NULL,
	"number" text NOT NULL,
	"year" integer NOT NULL,
	"seq" integer NOT NULL,
	"customer_name" text,
	"customer_phone" text,
	"subtotal_paisa" bigint NOT NULL,
	"discount_paisa" bigint NOT NULL,
	"total_paisa" bigint NOT NULL,
	"cash_received_paisa" bigint NOT NULL,
	"created_by" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_number_unique" UNIQUE("number"),
	CONSTRAINT "invoices_branch_year_seq_unique" UNIQUE("branch_id","year","seq"),
	CONSTRAINT "invoices_amounts_non_negative" CHECK ("invoices"."subtotal_paisa" >= 0 and "invoices"."discount_paisa" >= 0 and "invoices"."total_paisa" >= 0 and "invoices"."cash_received_paisa" >= 0),
	CONSTRAINT "invoices_discount_within_subtotal" CHECK ("invoices"."discount_paisa" <= "invoices"."subtotal_paisa"),
	CONSTRAINT "invoices_total_matches" CHECK ("invoices"."total_paisa" = "invoices"."subtotal_paisa" - "invoices"."discount_paisa"),
	CONSTRAINT "invoices_cash_covers_total" CHECK ("invoices"."cash_received_paisa" >= "invoices"."total_paisa")
);
--> statement-breakpoint
ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Hand-adjusted (004): existing branches need a code before NOT NULL + UNIQUE.
-- Backfill: first 4 letters/digits of the name, upper-case ('BR' if fewer than 2),
-- with a 2, 3, ... suffix when several branches would get the same code.
ALTER TABLE "branches" ADD COLUMN "code" text;--> statement-breakpoint
UPDATE "branches" AS b
SET "code" = c.base || CASE WHEN c.n > 1 THEN c.n::text ELSE '' END
FROM (
	SELECT
		id,
		base,
		row_number() OVER (PARTITION BY base ORDER BY created_at, id) AS n
	FROM (
		SELECT
			id,
			created_at,
			CASE
				WHEN length(regexp_replace(upper(name), '[^A-Z0-9]', '', 'g')) < 2 THEN 'BR'
				ELSE left(regexp_replace(upper(name), '[^A-Z0-9]', '', 'g'), 4)
			END AS base
		FROM "branches"
	) AS s
) AS c
WHERE b.id = c.id;--> statement-breakpoint
ALTER TABLE "branches" ALTER COLUMN "code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice_counters" ADD CONSTRAINT "invoice_counters_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invoice_items_invoice_idx" ON "invoice_items" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "invoices_branch_created_at_idx" ON "invoices" USING btree ("branch_id","created_at");--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_code_unique" UNIQUE("code");--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_code_format" CHECK ("branches"."code" ~ '^[A-Z0-9]{2,8}$');