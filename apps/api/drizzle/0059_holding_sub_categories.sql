CREATE TABLE "holding_sub_category" (
	"book_id" uuid NOT NULL,
	"holding_id" uuid NOT NULL,
	"sub_category_id" uuid NOT NULL,
	"role" "holding_role" NOT NULL,
	CONSTRAINT "holding_sub_category_sub_category_id_pk" PRIMARY KEY("sub_category_id")
);
--> statement-breakpoint
ALTER TABLE "holding_sub_category" ADD CONSTRAINT "holding_sub_category_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "holding_sub_category" ADD CONSTRAINT "holding_sub_category_holding_id_book_id_holding_id_book_id_fk" FOREIGN KEY ("holding_id","book_id") REFERENCES "public"."holding"("id","book_id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "holding_sub_category" ADD CONSTRAINT "holding_sub_category_sub_category_id_book_id_sub_category_id_book_id_fk" FOREIGN KEY ("sub_category_id","book_id") REFERENCES "public"."sub_category"("id","book_id") ON DELETE no action ON UPDATE no action DEFERRABLE;--> statement-breakpoint
CREATE INDEX "holding_sub_category_holding_idx" ON "holding_sub_category" USING btree ("holding_id");--> statement-breakpoint

-- A holding links the sub-categories of the categories it linked: the same entries, so no figure changes.
INSERT INTO holding_sub_category (book_id, holding_id, sub_category_id, role)
SELECT hc.book_id, hc.holding_id, sc.id, hc.role
FROM holding_category hc
JOIN sub_category sc ON sc.category_id = hc.category_id AND sc.book_id = hc.book_id;--> statement-breakpoint

-- Book isolation (see 0038_splits_isolation.sql): members read; editors and owners write.
ALTER TABLE holding_sub_category ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY holding_sub_category_select ON holding_sub_category FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY holding_sub_category_write ON holding_sub_category FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint

-- Book data: its changes can be undone (0044_undo.sql).
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON holding_sub_category FOR EACH ROW EXECUTE FUNCTION undo_record();
