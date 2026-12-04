-- Undo and redo (ARCHITECTURE.md, Concurrent use). A trigger on every table of a book records
-- each row a transaction changes, as it was and as it became. A transaction is
-- one action of its user in a book; the last ones of each user and book are
-- kept, and `undo_apply` plays an action backwards or forwards again.

CREATE TABLE undo_action (
  id bigserial PRIMARY KEY,
  book_id uuid NOT NULL REFERENCES book(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  -- The transaction that made the action.
  tx bigint NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  undone boolean NOT NULL DEFAULT false,
  UNIQUE (tx, book_id)
);--> statement-breakpoint
CREATE INDEX undo_action_user_idx ON undo_action (book_id, user_id, id);--> statement-breakpoint

CREATE TABLE undo_change (
  id bigserial PRIMARY KEY,
  action_id bigint NOT NULL REFERENCES undo_action(id) ON DELETE CASCADE,
  table_name text NOT NULL,
  -- I, U or D; the row before is empty for an insert, the row after for a delete.
  op char(1) NOT NULL,
  old_row jsonb,
  new_row jsonb
);--> statement-breakpoint
CREATE INDEX undo_change_action_idx ON undo_change (action_id, id);--> statement-breakpoint

-- A user sees and changes only their own actions, in books they can still edit.
-- Rows are written by the trigger, which runs as the owner.
ALTER TABLE undo_action ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY undo_action_own ON undo_action FOR ALL
  USING (user_id = app_user_id() AND book_id IN (SELECT app_book_ids('editor')))
  WITH CHECK (user_id = app_user_id() AND book_id IN (SELECT app_book_ids('editor')));--> statement-breakpoint
ALTER TABLE undo_change ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY undo_change_own ON undo_change FOR ALL
  USING (action_id IN (SELECT id FROM undo_action));--> statement-breakpoint

-- Records a changed row. Nothing is recorded without a user (migrations,
-- administration), while an action is being undone or redone, or when the
-- request turned it off (app.undo = 'off': a book being created or imported).
CREATE FUNCTION undo_record() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  me text := nullif(current_setting('app.user_id', true), '');
  row_book uuid;
  action bigint;
BEGIN
  IF me IS NULL OR current_setting('app.undo', true) = 'off' THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'DELETE' THEN
    row_book := OLD.book_id;
  ELSE
    row_book := NEW.book_id;
  END IF;
  -- The book itself is being deleted: its actions go with it.
  IF NOT EXISTS (SELECT 1 FROM book WHERE id = row_book) THEN
    RETURN NULL;
  END IF;
  SELECT id INTO action FROM undo_action WHERE tx = txid_current() AND book_id = row_book;
  IF action IS NULL THEN
    -- A new action: what was undone can no longer be redone, and only the
    -- last 20 actions are kept.
    DELETE FROM undo_action WHERE book_id = row_book AND user_id = me AND undone;
    INSERT INTO undo_action (book_id, user_id, tx)
      VALUES (row_book, me, txid_current())
      RETURNING id INTO action;
    DELETE FROM undo_action
      WHERE book_id = row_book AND user_id = me AND id <= (
        SELECT id FROM undo_action
          WHERE book_id = row_book AND user_id = me
          ORDER BY id DESC OFFSET 20 LIMIT 1);
  END IF;
  INSERT INTO undo_change (action_id, table_name, op, old_row, new_row) VALUES (
    action,
    TG_TABLE_NAME,
    left(TG_OP, 1),
    CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
  RETURN NULL;
END $$;--> statement-breakpoint

-- Undoes the last action of the current user in a book ('undo'), or redoes the
-- first one undone ('redo'). Returns the action, or NULL when there is none.
-- Runs with the rights of the user, so row-level security applies. Each row
-- must still be as the action left it (as it was, for a redo), its revision
-- aside; otherwise someone changed it since and nothing is done (CS409).
CREATE FUNCTION undo_apply(direction text, target_book uuid) RETURNS bigint
LANGUAGE plpgsql
AS $$
DECLARE
  me text := app_user_id();
  act bigint;
  c record;
  expected jsonb;
  target jsonb;
  cur jsonb;
  keys text;
  cols text;
  versioned boolean;
BEGIN
  IF direction = 'undo' THEN
    SELECT id INTO act FROM undo_action
      WHERE book_id = target_book AND user_id = me AND NOT undone
      ORDER BY id DESC LIMIT 1;
  ELSE
    SELECT id INTO act FROM undo_action
      WHERE book_id = target_book AND user_id = me AND undone
      ORDER BY id LIMIT 1;
  END IF;
  IF act IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM set_config('app.undo', 'off', true);
  -- Rows come back in the order they were changed, not that of their
  -- references: these are checked once all of them are in place.
  SET CONSTRAINTS ALL DEFERRED;

  FOR c IN
    SELECT * FROM undo_change WHERE action_id = act
      ORDER BY CASE WHEN direction = 'undo' THEN -id ELSE id END
  LOOP
    IF direction = 'undo' THEN
      expected := c.new_row;
      target := c.old_row;
    ELSE
      expected := c.old_row;
      target := c.new_row;
    END IF;

    SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY k.n) INTO keys
      FROM pg_index i
      CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum, n)
      JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
      WHERE i.indrelid = c.table_name::regclass AND i.indisprimary;
    SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum),
           bool_or(attname = 'version')
      INTO cols, versioned
      FROM pg_attribute
      WHERE attrelid = c.table_name::regclass AND attnum > 0 AND NOT attisdropped;

    EXECUTE format(
      'SELECT to_jsonb(t) FROM %1$I t WHERE (%2$s) = (SELECT %2$s FROM jsonb_populate_record(NULL::%1$I, $1))',
      c.table_name, keys)
      INTO cur USING coalesce(expected, target);
    -- Already as it must become: a cascade of an earlier row did it.
    IF (cur - 'version') IS NOT DISTINCT FROM (target - 'version') THEN
      CONTINUE;
    END IF;
    IF (cur IS NULL) <> (expected IS NULL)
       OR (cur - 'version') IS DISTINCT FROM (expected - 'version') THEN
      RAISE EXCEPTION 'Changed since by someone else' USING ERRCODE = 'CS409';
    END IF;

    IF target IS NULL THEN
      EXECUTE format(
        'DELETE FROM %1$I WHERE (%2$s) = (SELECT %2$s FROM jsonb_populate_record(NULL::%1$I, $1))',
        c.table_name, keys)
        USING expected;
    ELSIF expected IS NULL THEN
      EXECUTE format(
        'INSERT INTO %1$I SELECT * FROM jsonb_populate_record(NULL::%1$I, $1)',
        c.table_name)
        USING target;
    ELSE
      EXECUTE format(
        'UPDATE %1$I SET (%3$s) = (SELECT %3$s FROM jsonb_populate_record(NULL::%1$I, $1)) WHERE (%2$s) = (SELECT %2$s FROM jsonb_populate_record(NULL::%1$I, $1))',
        c.table_name, keys, cols)
        USING target;
      -- A new revision, so that windows holding the one undone get a conflict.
      IF versioned THEN
        EXECUTE format(
          'UPDATE %1$I SET version = $2 WHERE (%2$s) = (SELECT %2$s FROM jsonb_populate_record(NULL::%1$I, $1))',
          c.table_name, keys)
          USING target, (cur->>'version')::int + 1;
      END IF;
    END IF;
  END LOOP;

  -- A row refers to one gone since, or is referred to by one added since.
  SET CONSTRAINTS ALL IMMEDIATE;
  UPDATE undo_action SET undone = (direction = 'undo') WHERE id = act;
  PERFORM set_config('app.undo', '', true);
  RETURN act;
END $$;--> statement-breakpoint

-- References are checked as usual, but can wait for the end of an undo.
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conrelid::regclass AS tbl, conname FROM pg_constraint
      WHERE contype = 'f' AND connamespace = 'public'::regnamespace AND NOT condeferrable
  LOOP
    EXECUTE format('ALTER TABLE %s ALTER CONSTRAINT %I DEFERRABLE', c.tbl, c.conname);
  END LOOP;
END $$;--> statement-breakpoint

CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON category_group FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON nature FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON balance FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON balance_nature FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON category FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON sub_category FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON holding_type FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON book_account FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON transfer FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON compensation FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON split FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON holding FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON holding_category FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON allocation FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON allocation_holding FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON allocation_share FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON valuation FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON loan FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON loan_event FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON journal_entry FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON import_rule FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON import_batch FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON import_line FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON category_budget FOR EACH ROW EXECUTE FUNCTION undo_record();--> statement-breakpoint
CREATE TRIGGER undo_record AFTER INSERT OR UPDATE OR DELETE ON budget_settlement FOR EACH ROW EXECUTE FUNCTION undo_record();
