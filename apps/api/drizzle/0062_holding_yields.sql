CREATE TABLE "tax_regime" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"names" jsonb NOT NULL,
	"gain_taxes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"add_back_depreciation" boolean DEFAULT false NOT NULL,
	"distribution_rate" text DEFAULT '0' NOT NULL,
	"archived_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "tax_regime_id_book_id_unique" UNIQUE("id","book_id")
);
--> statement-breakpoint
ALTER TABLE "holding" ADD COLUMN "tax_regime_id" uuid;--> statement-breakpoint
ALTER TABLE "holding" ADD COLUMN "assumptions" jsonb;--> statement-breakpoint
ALTER TABLE "holding_sub_category" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "tax_regime" ADD CONSTRAINT "tax_regime_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
CREATE INDEX "tax_regime_book_idx" ON "tax_regime" USING btree ("book_id");--> statement-breakpoint
ALTER TABLE "holding" ADD CONSTRAINT "holding_tax_regime_id_book_id_tax_regime_id_book_id_fk" FOREIGN KEY ("tax_regime_id","book_id") REFERENCES "public"."tax_regime"("id","book_id") ON DELETE no action ON UPDATE no action DEFERRABLE;--> statement-breakpoint

-- Book isolation (see 0038_splits_isolation.sql): members read; editors and owners write.
ALTER TABLE tax_regime ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tax_regime_select ON tax_regime FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY tax_regime_write ON tax_regime FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint

-- Book data: its changes can be undone (0044_undo.sql).
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON tax_regime FOR EACH ROW EXECUTE FUNCTION undo_record();
