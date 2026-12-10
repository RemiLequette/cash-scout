-- A viewer exports the whole book, so the database lets them read what the import
-- keeps. Writing stays with editors (the *_all policies), and so do the routes.

CREATE POLICY import_batch_select ON import_batch FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY import_line_select ON import_line FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY import_line_part_select ON import_line_part FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY import_rule_select ON import_rule FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY import_rule_part_select ON import_rule_part FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY import_format_select ON import_format FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));
