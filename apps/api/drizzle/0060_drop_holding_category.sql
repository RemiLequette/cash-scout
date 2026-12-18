-- Actions that changed it can no longer be undone: their history goes.
DELETE FROM undo_action WHERE id IN (SELECT action_id FROM undo_change WHERE table_name = 'holding_category');
--> statement-breakpoint
DROP TABLE "holding_category" CASCADE;
