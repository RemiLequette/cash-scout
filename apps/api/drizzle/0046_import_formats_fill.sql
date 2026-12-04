-- Import formats replace the presets of the code (see docs/bank-import.md).
-- Book isolation as for the rules: editors and owners manage them.

ALTER TABLE import_format ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY import_format_all ON import_format FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint

-- The presets of the code are not copied: a book starts without formats, and
-- the first file read makes one. Batches already kept name the bank they were read as.
UPDATE import_batch SET format_name = CASE preset
    WHEN 'boursorama' THEN 'Boursorama'
    WHEN 'caisse-epargne' THEN 'Caisse d''Epargne'
    WHEN 'abn-amro' THEN 'ABN AMRO'
    ELSE preset
  END
WHERE format_name IS NULL;
