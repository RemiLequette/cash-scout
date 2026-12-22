ALTER TABLE "import_line" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "import_line" ADD COLUMN "project_rule_id" uuid;--> statement-breakpoint
ALTER TABLE "import_line" ADD COLUMN "project_added" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "import_rule" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "import_line" ADD CONSTRAINT "import_line_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE set null ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "import_line" ADD CONSTRAINT "import_line_project_rule_id_import_rule_id_fk" FOREIGN KEY ("project_rule_id") REFERENCES "public"."import_rule"("id") ON DELETE set null ON UPDATE no action DEFERRABLE;--> statement-breakpoint
ALTER TABLE "import_rule" ADD CONSTRAINT "import_rule_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE set null ON UPDATE no action DEFERRABLE;