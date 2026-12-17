CREATE TABLE "project" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"name" text NOT NULL,
	"start_date" date,
	"end_date" date,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "project_id_book_id_unique" UNIQUE("id","book_id"),
	CONSTRAINT "project_book_name_unique" UNIQUE("book_id","name"),
	CONSTRAINT "project_dates_check" CHECK ("project"."start_date" IS NULL OR "project"."end_date" IS NULL OR "project"."start_date" <= "project"."end_date")
);
--> statement-breakpoint
ALTER TABLE "journal_entry" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "journal_entry" ADD CONSTRAINT "journal_entry_project_id_book_id_project_id_book_id_fk" FOREIGN KEY ("project_id","book_id") REFERENCES "public"."project"("id","book_id") ON DELETE no action ON UPDATE no action DEFERRABLE;--> statement-breakpoint
CREATE INDEX "journal_entry_project_idx" ON "journal_entry" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "journal_entry" ADD CONSTRAINT "journal_entry_project_check" CHECK ("journal_entry"."project_id" IS NULL OR "journal_entry"."transfer_id" IS NULL);--> statement-breakpoint

-- Book isolation (see 0038_splits_isolation.sql): members read; editors and owners write.
ALTER TABLE project ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY project_select ON project FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY project_write ON project FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint

-- A project is book data: its changes can be undone (0044_undo.sql).
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON project FOR EACH ROW EXECUTE FUNCTION undo_record();
