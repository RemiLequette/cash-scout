-- A rule tests the cells of the line: a condition on the bank category becomes a
-- text of the line, when the rule has none (docs/bank-import.md).
UPDATE "import_rule" SET "text" = "bank_category"
WHERE "bank_category" IS NOT NULL AND "text" IS NULL;--> statement-breakpoint
ALTER TABLE "import_rule" DROP COLUMN "bank_category";