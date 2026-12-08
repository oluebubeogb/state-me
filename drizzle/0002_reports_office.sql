CREATE TYPE "public"."report_period" AS ENUM('annual', 'quarterly', 'monthly');--> statement-breakpoint
CREATE TABLE "leaders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"title" text NOT NULL,
	"grouping" text DEFAULT 'executive' NOT NULL,
	"bio" text,
	"photo_media_id" uuid,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"visible" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "me_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"period_type" "report_period" NOT NULL,
	"year" integer NOT NULL,
	"quarter" integer,
	"month" integer,
	"summary" text DEFAULT '' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"highlights" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mda_id" uuid,
	"sector_id" uuid,
	"cover_media_id" uuid,
	"file_key" text,
	"file_name" text,
	"publisher" text,
	"lifecycle" "lifecycle" DEFAULT 'draft' NOT NULL,
	"prev_lifecycle" "lifecycle",
	"published_at" timestamp with time zone,
	"author_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "featured" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN "cover_media_id" uuid;--> statement-breakpoint
ALTER TABLE "me_reports" ADD CONSTRAINT "me_reports_mda_id_mdas_id_fk" FOREIGN KEY ("mda_id") REFERENCES "public"."mdas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "me_reports" ADD CONSTRAINT "me_reports_sector_id_sectors_id_fk" FOREIGN KEY ("sector_id") REFERENCES "public"."sectors"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "me_reports_slug_uq" ON "me_reports" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "me_reports_period_idx" ON "me_reports" USING btree ("period_type","year","lifecycle");