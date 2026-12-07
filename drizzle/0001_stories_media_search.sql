CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS unaccent;--> statement-breakpoint
CREATE TABLE "search_docs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"chunk" integer DEFAULT 0 NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"url" text NOT NULL,
	"public_url" text DEFAULT '' NOT NULL,
	"sub" text DEFAULT '' NOT NULL,
	"facets" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"visibility" text DEFAULT 'internal' NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"mda_id" uuid,
	"area_path" text,
	"thumb_key" text,
	"restricted" boolean DEFAULT false NOT NULL,
	"tsv" "tsvector",
	"embedding" vector(768),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text DEFAULT 'impact' NOT NULL,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"dek" text DEFAULT '' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"quotes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"hero_media_id" uuid,
	"before_media_id" uuid,
	"after_media_id" uuid,
	"project_id" uuid,
	"mda_id" uuid,
	"area_id" uuid,
	"links" jsonb DEFAULT '{"projects":[],"mdas":[],"areas":[],"indicators":[]}'::jsonb NOT NULL,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"byline" text,
	"featured" boolean DEFAULT false NOT NULL,
	"lifecycle" "lifecycle" DEFAULT 'draft' NOT NULL,
	"prev_lifecycle" "lifecycle",
	"published_at" timestamp with time zone,
	"author_id" uuid,
	"approved_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "areas" ADD COLUMN "cover_media_id" uuid;--> statement-breakpoint
ALTER TABLE "mdas" ADD COLUMN "cover_media_id" uuid;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "ai_caption" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "stage" text;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "approved" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "public_key" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "cover_media_id" uuid;--> statement-breakpoint
ALTER TABLE "stories" ADD CONSTRAINT "stories_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stories" ADD CONSTRAINT "stories_mda_id_mdas_id_fk" FOREIGN KEY ("mda_id") REFERENCES "public"."mdas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stories" ADD CONSTRAINT "stories_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "search_entity_uq" ON "search_docs" USING btree ("entity_type","entity_id","chunk");--> statement-breakpoint
CREATE INDEX "search_tsv_idx" ON "search_docs" USING gin ("tsv");--> statement-breakpoint
CREATE INDEX "search_vis_idx" ON "search_docs" USING btree ("visibility","published");--> statement-breakpoint
CREATE INDEX "search_embed_idx" ON "search_docs" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "stories_slug_uq" ON "stories" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "stories_lc_idx" ON "stories" USING btree ("lifecycle");--> statement-breakpoint
CREATE INDEX "stories_project_idx" ON "stories" USING btree ("project_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "search_title_trgm_idx" ON "search_docs" USING gin ("title" gin_trgm_ops);
