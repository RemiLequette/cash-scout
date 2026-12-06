ALTER TABLE "category" DROP CONSTRAINT "category_book_code_unique";--> statement-breakpoint
ALTER TABLE "category" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- The order the codes gave becomes the position, so nothing moves on screen.
UPDATE "category" SET "position" = ranked."position"
FROM (
  SELECT "id", (row_number() OVER (PARTITION BY "book_id" ORDER BY "code", "id") - 1)::integer AS "position"
  FROM "category"
) AS ranked
WHERE "category"."id" = ranked."id";
