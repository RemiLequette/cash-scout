ALTER TABLE "import_batch" ALTER COLUMN "format_name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "import_batch" DROP COLUMN "preset";