CREATE TABLE "featured_products" (
	"product_id" uuid PRIMARY KEY NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "featured_products_sort_order_range" CHECK ("featured_products"."sort_order" between -1000 and 1000)
);
--> statement-breakpoint
ALTER TABLE "featured_products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "site_banners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"subtitle" text,
	"image_path" text NOT NULL,
	"link_url" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_banners_title_length" CHECK (char_length(btrim("site_banners"."title")) >= 1 and char_length("site_banners"."title") <= 80),
	CONSTRAINT "site_banners_subtitle_length" CHECK ("site_banners"."subtitle" is null or (char_length(btrim("site_banners"."subtitle")) >= 1 and char_length("site_banners"."subtitle") <= 200)),
	CONSTRAINT "site_banners_image_path_length" CHECK (char_length("site_banners"."image_path") between 1 and 300),
	CONSTRAINT "site_banners_link_url_format" CHECK ("site_banners"."link_url" is null or (
        char_length("site_banners"."link_url") <= 500
        and strpos("site_banners"."link_url", chr(92)) = 0
        and ("site_banners"."link_url" ~ '^/([^/[:space:]][^[:space:]]*)?$'
             or "site_banners"."link_url" ~ '^https://[^/[:space:]][^[:space:]]*$')
      )),
	CONSTRAINT "site_banners_sort_order_range" CHECK ("site_banners"."sort_order" between -1000 and 1000)
);
--> statement-breakpoint
ALTER TABLE "site_banners" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "featured_products" ADD CONSTRAINT "featured_products_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_banners_active_order_idx" ON "site_banners" USING btree ("is_active","sort_order");