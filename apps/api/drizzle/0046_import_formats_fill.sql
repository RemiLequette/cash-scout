-- Import formats replace the presets of the code (see docs/bank-import.md).
-- Book isolation as for the rules: editors and owners manage them.

ALTER TABLE import_format ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY import_format_all ON import_format FOR ALL
  USING (book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint

-- The three presets become formats of every book that exists now; a new book starts with none.
-- ABN AMRO is read from its .xls file, whose amounts have a decimal point.
CREATE TEMPORARY TABLE preset_format (name text, preset text, headers jsonb, mapping jsonb);--> statement-breakpoint
INSERT INTO preset_format VALUES
    ('Boursorama', 'boursorama', '["Date Opération","Date Valeur","Libellé","Libellé Suggéré","Catégorie","Catégorie Parente","Solde","Commentaire","Numéro Compte","Libellé Compte","Solde","Pointage"]'::jsonb, '{"headerRow":0,"date":"Date Opération","valueDate":"Date Valeur","label":"Libellé","counterparty":"Libellé Suggéré","bankCategory":"Catégorie","amount":6,"balance":10,"accountNumber":"Numéro Compte","dateFormat":"iso","decimal":",","balanceDecimal":"."}'::jsonb),
    ('Caisse d''Epargne', 'caisse-epargne', '["Date de comptabilisation","Libelle simplifie","Libelle operation","Reference","Informations complementaires","Type operation","Categorie","Sous categorie","Debit","Credit","Date operation","Date de valeur","Pointage operation"]'::jsonb, '{"headerRow":0,"date":"Date operation","valueDate":"Date de valeur","label":"Libelle operation","counterparty":"Libelle simplifie","memo":"Informations complementaires","reference":"Reference","bankCategory":["Categorie","Sous categorie"],"debit":"Debit","credit":"Credit","dateFormat":"dmy","decimal":","}'::jsonb),
    ('ABN AMRO', 'abn-amro', '["accountNumber","mutationcode","transactiondate","valuedate","startsaldo","endsaldo","amount","description"]'::jsonb, '{"headerRow":0,"date":"transactiondate","valueDate":"valuedate","label":"description","counterpartyTag":"NAME","amount":"amount","balance":"endsaldo","accountNumber":"accountNumber","dateFormat":"yyyymmdd","decimal":"."}'::jsonb);--> statement-breakpoint
INSERT INTO import_format (book_id, name, headers, mapping, last_used_at)
SELECT book.id, preset_format.name, preset_format.headers, preset_format.mapping,
  (SELECT max(created_at) FROM import_batch
    WHERE import_batch.book_id = book.id AND import_batch.preset = preset_format.preset)
FROM book CROSS JOIN preset_format;--> statement-breakpoint

-- Batches name their format.
UPDATE import_batch SET format_id = import_format.id, format_name = import_format.name
FROM preset_format, import_format
WHERE preset_format.preset = import_batch.preset
  AND import_format.book_id = import_batch.book_id AND import_format.name = preset_format.name;--> statement-breakpoint
UPDATE import_batch SET format_name = preset WHERE format_name IS NULL;--> statement-breakpoint
DROP TABLE preset_format;
