-- Book isolation for holdings, their allocations and valuations (see
-- 0038_splits_isolation.sql). Members read; editors and owners write.

ALTER TABLE holding_type ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY holding_type_select ON holding_type FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY holding_type_write ON holding_type FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint
ALTER TABLE holding ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY holding_select ON holding FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY holding_write ON holding FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint
ALTER TABLE holding_category ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY holding_category_select ON holding_category FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY holding_category_write ON holding_category FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint
ALTER TABLE allocation ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY allocation_select ON allocation FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY allocation_write ON allocation FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint
ALTER TABLE allocation_holding ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY allocation_holding_select ON allocation_holding FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY allocation_holding_write ON allocation_holding FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint
ALTER TABLE allocation_share ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY allocation_share_select ON allocation_share FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY allocation_share_write ON allocation_share FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint
ALTER TABLE valuation ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY valuation_select ON valuation FOR SELECT
  USING (book_id IN (SELECT app_book_ids()));--> statement-breakpoint
CREATE POLICY valuation_write ON valuation FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));
