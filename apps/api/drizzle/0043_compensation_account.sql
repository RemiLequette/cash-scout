ALTER TABLE "journal_entry" DROP CONSTRAINT "journal_entry_account_check";--> statement-breakpoint
-- A compensation now sits on an account. The existing ones go to the book's
-- account in the book currency that holds the most entries, open accounts first.
UPDATE "journal_entry" AS e SET "account_id" = (
	SELECT a."id" FROM "book_account" a
	JOIN "book" b ON b."id" = a."book_id"
	WHERE a."book_id" = e."book_id" AND a."currency" = b."currency"
	ORDER BY a."archived_at" IS NOT NULL,
		(SELECT count(*) FROM "journal_entry" x WHERE x."account_id" = a."id") DESC,
		a."id"
	LIMIT 1
)
WHERE e."account_id" IS NULL;--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM "journal_entry" WHERE "account_id" IS NULL) THEN
		RAISE EXCEPTION 'A book has compensations but no account in its currency: add one, then migrate again';
	END IF;
END $$;--> statement-breakpoint
ALTER TABLE "journal_entry" ALTER COLUMN "account_id" SET NOT NULL;
