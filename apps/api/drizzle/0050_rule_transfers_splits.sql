-- Rules propose transfers and splits; a line of a statement may become a split (docs/bank-import.md).
CREATE TABLE "import_line_part" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"line_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"sub_category_id" uuid NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"amount" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_rule_part" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"sub_category_id" uuid NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"amount" numeric NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "import_rule" ADD COLUMN "transfer_account_id" uuid;--> statement-breakpoint
ALTER TABLE "import_line" ADD CONSTRAINT "import_line_id_book_id_unique" UNIQUE("id","book_id");--> statement-breakpoint
ALTER TABLE "import_line_part" ADD CONSTRAINT "import_line_part_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "import_line_part" ADD CONSTRAINT "import_line_part_sub_category_id_sub_category_id_fk" FOREIGN KEY ("sub_category_id") REFERENCES "public"."sub_category"("id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "import_line_part" ADD CONSTRAINT "import_line_part_line_id_book_id_import_line_id_book_id_fk" FOREIGN KEY ("line_id","book_id") REFERENCES "public"."import_line"("id","book_id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "import_rule_part" ADD CONSTRAINT "import_rule_part_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "import_rule_part" ADD CONSTRAINT "import_rule_part_sub_category_id_sub_category_id_fk" FOREIGN KEY ("sub_category_id") REFERENCES "public"."sub_category"("id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "import_rule_part" ADD CONSTRAINT "import_rule_part_rule_id_book_id_import_rule_id_book_id_fk" FOREIGN KEY ("rule_id","book_id") REFERENCES "public"."import_rule"("id","book_id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
CREATE INDEX "import_line_part_line_idx" ON "import_line_part" USING btree ("line_id");--> statement-breakpoint
CREATE INDEX "import_rule_part_rule_idx" ON "import_rule_part" USING btree ("rule_id");--> statement-breakpoint
ALTER TABLE "import_rule" ADD CONSTRAINT "import_rule_transfer_account_id_book_account_id_fk" FOREIGN KEY ("transfer_account_id") REFERENCES "public"."book_account"("id") ON DELETE set null ON UPDATE no action DEFERRABLE;--> statement-breakpoint--> statement-breakpoint
-- Book isolation as for the rules and the lines: editors and owners.
ALTER TABLE import_rule_part ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY import_rule_part_all ON import_rule_part FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint
ALTER TABLE import_line_part ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY import_line_part_all ON import_line_part FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint
-- Book data: changes can be undone (0044_undo.sql).
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON import_rule_part FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON import_line_part FOR EACH ROW EXECUTE FUNCTION undo_record();
