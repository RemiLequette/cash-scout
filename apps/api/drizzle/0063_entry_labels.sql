-- An entry may now have several labels: a key on the entry becomes a link table.
ALTER TABLE "journal_entry" ADD CONSTRAINT "journal_entry_id_book_id_unique" UNIQUE("id","book_id");--> statement-breakpoint
CREATE TABLE "import_line_project" (
	"book_id" uuid NOT NULL,
	"line_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"rule_id" uuid,
	"added" boolean DEFAULT false NOT NULL,
	CONSTRAINT "import_line_project_line_id_project_id_pk" PRIMARY KEY("line_id","project_id")
);
--> statement-breakpoint
CREATE TABLE "journal_entry_project" (
	"book_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	CONSTRAINT "journal_entry_project_entry_id_project_id_pk" PRIMARY KEY("entry_id","project_id")
);
--> statement-breakpoint
ALTER TABLE "journal_entry" DROP CONSTRAINT "journal_entry_project_check";--> statement-breakpoint
ALTER TABLE "import_line" DROP CONSTRAINT "import_line_project_id_project_id_fk";
--> statement-breakpoint
ALTER TABLE "import_line" DROP CONSTRAINT "import_line_project_rule_id_import_rule_id_fk";
--> statement-breakpoint
ALTER TABLE "journal_entry" DROP CONSTRAINT "journal_entry_project_id_book_id_project_id_book_id_fk";
--> statement-breakpoint
DROP INDEX "journal_entry_project_idx";--> statement-breakpoint
ALTER TABLE "import_line_project" ADD CONSTRAINT "import_line_project_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "import_line_project" ADD CONSTRAINT "import_line_project_rule_id_import_rule_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."import_rule"("id") ON DELETE set null ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "import_line_project" ADD CONSTRAINT "import_line_project_line_id_book_id_import_line_id_book_id_fk" FOREIGN KEY ("line_id","book_id") REFERENCES "public"."import_line"("id","book_id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "import_line_project" ADD CONSTRAINT "import_line_project_project_id_book_id_project_id_book_id_fk" FOREIGN KEY ("project_id","book_id") REFERENCES "public"."project"("id","book_id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "journal_entry_project" ADD CONSTRAINT "journal_entry_project_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "journal_entry_project" ADD CONSTRAINT "journal_entry_project_entry_id_book_id_journal_entry_id_book_id_fk" FOREIGN KEY ("entry_id","book_id") REFERENCES "public"."journal_entry"("id","book_id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "journal_entry_project" ADD CONSTRAINT "journal_entry_project_project_id_book_id_project_id_book_id_fk" FOREIGN KEY ("project_id","book_id") REFERENCES "public"."project"("id","book_id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
CREATE INDEX "journal_entry_project_project_idx" ON "journal_entry_project" USING btree ("project_id");--> statement-breakpoint
INSERT INTO journal_entry_project (book_id, entry_id, project_id)
  SELECT book_id, id, project_id FROM journal_entry WHERE project_id IS NOT NULL;--> statement-breakpoint
INSERT INTO import_line_project (book_id, line_id, project_id, rule_id, added)
  SELECT book_id, id, project_id, project_rule_id, project_added FROM import_line WHERE project_id IS NOT NULL;--> statement-breakpoint
ALTER TABLE "import_line" DROP COLUMN "project_id";--> statement-breakpoint
ALTER TABLE "import_line" DROP COLUMN "project_rule_id";--> statement-breakpoint
ALTER TABLE "import_line" DROP COLUMN "project_added";--> statement-breakpoint
ALTER TABLE "journal_entry" DROP COLUMN "project_id";
--> statement-breakpoint

-- Undo history: the actions that changed a label can no longer be undone, their
-- history goes. The other actions forget the columns, or their rows would no
-- longer compare with the ones of today and every one would read as changed since.
DELETE FROM undo_action WHERE id IN (
  SELECT action_id FROM undo_change
  WHERE table_name IN ('journal_entry', 'import_line')
    AND (old_row->>'project_id') IS DISTINCT FROM (new_row->>'project_id'));--> statement-breakpoint
UPDATE undo_change
  SET old_row = old_row - ARRAY['project_id', 'project_rule_id', 'project_added'],
      new_row = new_row - ARRAY['project_id', 'project_rule_id', 'project_added']
  WHERE table_name IN ('journal_entry', 'import_line');--> statement-breakpoint

-- Book isolation (see 0038_splits_isolation.sql): members read; editors and owners write.
ALTER TABLE journal_entry_project ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY journal_entry_project_select ON journal_entry_project FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY journal_entry_project_write ON journal_entry_project FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON journal_entry_project FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint

-- Book isolation (see 0038_splits_isolation.sql): members read; editors and owners write.
ALTER TABLE import_line_project ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY import_line_project_select ON import_line_project FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY import_line_project_write ON import_line_project FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON import_line_project FOR EACH ROW EXECUTE FUNCTION undo_record();
