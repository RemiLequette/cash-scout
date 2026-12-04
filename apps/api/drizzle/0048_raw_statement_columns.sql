-- Statement lines keep their original columns, and rules look at them (docs/bank-import.md).
ALTER TABLE "import_batch" ADD COLUMN "headers" jsonb;--> statement-breakpoint
ALTER TABLE "import_rule" ADD COLUMN "format_id" uuid;--> statement-breakpoint
ALTER TABLE "import_rule" ADD COLUMN "column" text;--> statement-breakpoint
ALTER TABLE "import_rule" ADD COLUMN "column_text" text;--> statement-breakpoint
ALTER TABLE "import_rule" ADD CONSTRAINT "import_rule_format_id_book_id_import_format_id_book_id_fk" FOREIGN KEY ("format_id","book_id") REFERENCES "public"."import_format"("id","book_id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
-- A batch names the cells of its lines; batches kept before take their format's headers.
UPDATE "import_batch" AS b SET "headers" = f."headers"
FROM "import_format" f WHERE f."id" = b."format_id";--> statement-breakpoint
-- The lines keep all their cells (raw): the fields read from them are not needed.
ALTER TABLE "import_line" DROP COLUMN "value_date";--> statement-breakpoint
ALTER TABLE "import_line" DROP COLUMN "memo";--> statement-breakpoint
ALTER TABLE "import_line" DROP COLUMN "reference";--> statement-breakpoint
ALTER TABLE "import_line" DROP COLUMN "bank_category";