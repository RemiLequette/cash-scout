CREATE TABLE "import_format" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"name" text NOT NULL,
	"headers" jsonb NOT NULL,
	"mapping" jsonb NOT NULL,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "import_format_id_book_id_unique" UNIQUE("id","book_id"),
	CONSTRAINT "import_format_book_id_name_unique" UNIQUE("book_id","name")
);
--> statement-breakpoint
ALTER TABLE "import_batch" ADD COLUMN "format_id" uuid;--> statement-breakpoint
ALTER TABLE "import_batch" ADD COLUMN "format_name" text;--> statement-breakpoint
ALTER TABLE "import_format" ADD CONSTRAINT "import_format_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "import_batch" ADD CONSTRAINT "import_batch_format_id_import_format_id_fk" FOREIGN KEY ("format_id") REFERENCES "public"."import_format"("id") ON DELETE set null ON UPDATE no action DEFERRABLE;--> statement-breakpoint
-- A format is book data: its changes can be undone (0044_undo.sql).
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON import_format FOR EACH ROW EXECUTE FUNCTION undo_record();
