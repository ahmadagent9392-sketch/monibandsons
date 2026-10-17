CREATE TYPE "public"."inquiry_topic" AS ENUM('general', 'associates', 'solution_hub', 'social_media', 'products');--> statement-breakpoint
CREATE TABLE "inquiries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"email" text,
	"topic" "inquiry_topic" DEFAULT 'general' NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"handled_at" timestamp with time zone,
	"handled_by" uuid,
	CONSTRAINT "inquiries_name_length" CHECK (char_length("inquiries"."name") between 1 and 100),
	CONSTRAINT "inquiries_phone_format" CHECK ("inquiries"."phone" ~ '^[0-9+ -]{7,20}$'),
	CONSTRAINT "inquiries_email_format" CHECK ("inquiries"."email" is null or (char_length("inquiries"."email") <= 200 and "inquiries"."email" ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$')),
	CONSTRAINT "inquiries_message_length" CHECK (char_length("inquiries"."message") between 1 and 2000),
	CONSTRAINT "inquiries_handled_pair" CHECK (("inquiries"."handled_at" is null) = ("inquiries"."handled_by" is null))
);
--> statement-breakpoint
ALTER TABLE "inquiries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "inquiries_created_at_idx" ON "inquiries" USING btree ("created_at" DESC NULLS LAST);