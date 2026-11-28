CREATE TYPE "public"."holding_role" AS ENUM('capital', 'income');--> statement-breakpoint
CREATE TABLE "allocation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "allocation_id_book_id_unique" UNIQUE("id","book_id"),
	CONSTRAINT "allocation_category_unique" UNIQUE("category_id")
);
--> statement-breakpoint
CREATE TABLE "allocation_holding" (
	"book_id" uuid NOT NULL,
	"allocation_id" uuid NOT NULL,
	"holding_id" uuid NOT NULL,
	CONSTRAINT "allocation_holding_allocation_id_holding_id_pk" PRIMARY KEY("allocation_id","holding_id")
);
--> statement-breakpoint
CREATE TABLE "allocation_share" (
	"book_id" uuid NOT NULL,
	"allocation_id" uuid NOT NULL,
	"holding_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"percent" numeric NOT NULL,
	CONSTRAINT "allocation_share_allocation_id_year_holding_id_pk" PRIMARY KEY("allocation_id","year","holding_id"),
	CONSTRAINT "allocation_share_percent_check" CHECK ("allocation_share"."percent" BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE TABLE "holding" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"names" jsonb NOT NULL,
	"type_id" uuid NOT NULL,
	"acquisition_date" date,
	"acquisition_cost" bigint,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "holding_id_book_id_unique" UNIQUE("id","book_id"),
	CONSTRAINT "holding_acquisition_check" CHECK (("holding"."acquisition_date" IS NULL) = ("holding"."acquisition_cost" IS NULL) AND ("holding"."acquisition_cost" IS NULL OR "holding"."acquisition_cost" >= 0))
);
--> statement-breakpoint
CREATE TABLE "holding_category" (
	"book_id" uuid NOT NULL,
	"holding_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"role" "holding_role" NOT NULL,
	CONSTRAINT "holding_category_category_id_pk" PRIMARY KEY("category_id")
);
--> statement-breakpoint
CREATE TABLE "holding_type" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"names" jsonb NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"frequency" integer,
	"archived_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "holding_type_id_book_id_unique" UNIQUE("id","book_id"),
	CONSTRAINT "holding_type_frequency_check" CHECK ("holding_type"."frequency" BETWEEN 1 AND 120)
);
--> statement-breakpoint
CREATE TABLE "valuation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" uuid NOT NULL,
	"holding_id" uuid NOT NULL,
	"date" date NOT NULL,
	"value" bigint NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "valuation_id_book_id_unique" UNIQUE("id","book_id"),
	CONSTRAINT "valuation_holding_date_unique" UNIQUE("holding_id","date"),
	CONSTRAINT "valuation_value_check" CHECK ("valuation"."value" >= 0)
);
--> statement-breakpoint
ALTER TABLE "book_account" ADD COLUMN "holding_type_id" uuid;--> statement-breakpoint
ALTER TABLE "loan" ADD COLUMN "holding_id" uuid;--> statement-breakpoint
ALTER TABLE "allocation" ADD CONSTRAINT "allocation_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation" ADD CONSTRAINT "allocation_category_id_book_id_category_id_book_id_fk" FOREIGN KEY ("category_id","book_id") REFERENCES "public"."category"("id","book_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_holding" ADD CONSTRAINT "allocation_holding_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_holding" ADD CONSTRAINT "allocation_holding_allocation_id_book_id_allocation_id_book_id_fk" FOREIGN KEY ("allocation_id","book_id") REFERENCES "public"."allocation"("id","book_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_holding" ADD CONSTRAINT "allocation_holding_holding_id_book_id_holding_id_book_id_fk" FOREIGN KEY ("holding_id","book_id") REFERENCES "public"."holding"("id","book_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_share" ADD CONSTRAINT "allocation_share_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_share" ADD CONSTRAINT "allocation_share_allocation_id_book_id_allocation_id_book_id_fk" FOREIGN KEY ("allocation_id","book_id") REFERENCES "public"."allocation"("id","book_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_share" ADD CONSTRAINT "allocation_share_holding_id_book_id_holding_id_book_id_fk" FOREIGN KEY ("holding_id","book_id") REFERENCES "public"."holding"("id","book_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holding" ADD CONSTRAINT "holding_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holding" ADD CONSTRAINT "holding_type_id_book_id_holding_type_id_book_id_fk" FOREIGN KEY ("type_id","book_id") REFERENCES "public"."holding_type"("id","book_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holding_category" ADD CONSTRAINT "holding_category_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holding_category" ADD CONSTRAINT "holding_category_holding_id_book_id_holding_id_book_id_fk" FOREIGN KEY ("holding_id","book_id") REFERENCES "public"."holding"("id","book_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holding_category" ADD CONSTRAINT "holding_category_category_id_book_id_category_id_book_id_fk" FOREIGN KEY ("category_id","book_id") REFERENCES "public"."category"("id","book_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holding_type" ADD CONSTRAINT "holding_type_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "valuation" ADD CONSTRAINT "valuation_book_id_book_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."book"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "valuation" ADD CONSTRAINT "valuation_holding_id_book_id_holding_id_book_id_fk" FOREIGN KEY ("holding_id","book_id") REFERENCES "public"."holding"("id","book_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "allocation_book_idx" ON "allocation" USING btree ("book_id");--> statement-breakpoint
CREATE INDEX "holding_book_idx" ON "holding" USING btree ("book_id");--> statement-breakpoint
CREATE INDEX "holding_category_holding_idx" ON "holding_category" USING btree ("holding_id");--> statement-breakpoint
CREATE INDEX "holding_type_book_idx" ON "holding_type" USING btree ("book_id");--> statement-breakpoint
CREATE INDEX "valuation_book_idx" ON "valuation" USING btree ("book_id");--> statement-breakpoint
ALTER TABLE "book_account" ADD CONSTRAINT "book_account_holding_type_id_book_id_holding_type_id_book_id_fk" FOREIGN KEY ("holding_type_id","book_id") REFERENCES "public"."holding_type"("id","book_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loan" ADD CONSTRAINT "loan_holding_id_book_id_holding_id_book_id_fk" FOREIGN KEY ("holding_id","book_id") REFERENCES "public"."holding"("id","book_id") ON DELETE no action ON UPDATE no action;