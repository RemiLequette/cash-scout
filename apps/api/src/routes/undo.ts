import { and, eq, sql } from "drizzle-orm";
import { pgTable, bigserial, boolean, text, uuid } from "drizzle-orm/pg-core";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { withUser, type Db, type Tx } from "../db/client.js";
import type { AppEnv } from "../http.js";
import { idOf, requireRole } from "./access.js";

/**
 * The actions a user can undo, written by the database itself
 * (`0044_undo.sql`): read here only, so they stay out of the schema.
 */
const undoAction = pgTable("undo_action", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  bookId: uuid("book_id").notNull(),
  userId: text("user_id").notNull(),
  undone: boolean("undone").notNull(),
});

/** Nothing the transaction changes can be undone: creating or importing a whole book. */
export async function withoutUndo(tx: Tx) {
  await tx.execute(sql`select set_config('app.undo', 'off', true)`);
}

/** How many actions of the user in the book can be undone and redone. */
async function counts(tx: Tx, bookId: string, userId: string) {
  const rows = await tx
    .select({ undone: undoAction.undone, count: sql<number>`count(*)::int` })
    .from(undoAction)
    .where(and(eq(undoAction.bookId, bookId), eq(undoAction.userId, userId)))
    .groupBy(undoAction.undone);
  return {
    undo: rows.find((row) => !row.undone)?.count ?? 0,
    redo: rows.find((row) => row.undone)?.count ?? 0,
  };
}

/**
 * Undo and redo of the user's own last changes in a book, by editors. An action
 * is everything one request changed; the last 20 are kept, whatever window made
 * them. An action is refused (409) once someone changed its rows since.
 */
export function undoRoutes(db: Db) {
  const apply = (direction: "undo" | "redo", bookId: string, me: string) =>
    withUser(db, me, async (tx) => {
      await requireRole(tx, bookId, me, "editor");
      const [row] = await tx.execute<{ action: string | null }>(
        sql`select undo_apply(${direction}, ${bookId}::uuid) as action`,
      );
      if (row?.action == null) {
        throw new HTTPException(404, { message: `Nothing to ${direction}` });
      }
      return counts(tx, bookId, me);
    });

  return new Hono<AppEnv>()
    .get("/undo", async (c) => {
      const me = c.var.user.id;
      const bookId = idOf(c.req.param("bookId"));
      const result = await withUser(db, me, async (tx) => {
        const role = await requireRole(tx, bookId, me, "viewer");
        // A viewer changes nothing: there is nothing to undo.
        return role === "viewer" ? { undo: 0, redo: 0 } : counts(tx, bookId, me);
      });
      return c.json(result);
    })
    .post("/undo", async (c) =>
      c.json(await apply("undo", idOf(c.req.param("bookId")), c.var.user.id)),
    )
    .post("/redo", async (c) =>
      c.json(await apply("redo", idOf(c.req.param("bookId")), c.var.user.id)),
    );
}
