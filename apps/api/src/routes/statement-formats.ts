import { zValidator } from "@hono/zod-validator";
import { importFormatInputSchema } from "@cash-scout/domain";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { withUser, type Db, type Tx } from "../db/client.js";
import { importFormat, importLine, importRule } from "../db/schema.js";
import type { AppEnv } from "../http.js";
import { idOf, requireRole } from "./access.js";

const columns = {
  id: importFormat.id,
  name: importFormat.name,
  headers: importFormat.headers,
  mapping: importFormat.mapping,
  lastUsedAt: importFormat.lastUsedAt,
};

/** The formats of a book, the most recently used first: the order detection tries them in. */
export function formatsOf(tx: Tx, bookId: string) {
  return tx
    .select(columns)
    .from(importFormat)
    .where(eq(importFormat.bookId, bookId))
    .orderBy(sql`${importFormat.lastUsedAt} desc nulls last`, asc(importFormat.name));
}

export async function formatOf(tx: Tx, bookId: string, id: string) {
  const [row] = await tx
    .select(columns)
    .from(importFormat)
    .where(and(eq(importFormat.id, id), eq(importFormat.bookId, bookId)));
  if (!row) throw new HTTPException(400, { message: "Unknown statement format" });
  return row;
}

const out = (row: Awaited<ReturnType<typeof formatOf>>) => ({
  ...row,
  lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
});

/** A second format of the same name is a 409, not a database error. */
async function nameFree(tx: Tx, bookId: string, name: string, except?: string) {
  const [same] = await tx
    .select({ id: importFormat.id })
    .from(importFormat)
    .where(and(eq(importFormat.bookId, bookId), eq(importFormat.name, name)));
  if (same && same.id !== except) {
    throw new HTTPException(409, { message: `A format is already called "${name}"` });
  }
}

/**
 * The import formats of a book, mounted under /books/:bookId/statements/formats.
 * Editors and owners read and change them. Deleting one leaves its statements,
 * which keep its name.
 */
export function statementFormatRoutes(db: Db) {
  return new Hono<AppEnv>()
    .get("/", async (c) => {
      const me = c.var.user.id;
      const bookId = idOf(c.req.param("bookId"));
      const rows = await withUser(db, me, async (tx) => {
        await requireRole(tx, bookId, me, "editor");
        return formatsOf(tx, bookId);
      });
      return c.json(rows.map(out));
    })

    .post("/", zValidator("json", importFormatInputSchema), async (c) => {
      const me = c.var.user.id;
      const bookId = idOf(c.req.param("bookId"));
      const input = c.req.valid("json");
      const created = await withUser(db, me, async (tx) => {
        await requireRole(tx, bookId, me, "editor");
        await nameFree(tx, bookId, input.name);
        const [row] = await tx
          .insert(importFormat)
          .values({ ...input, bookId })
          .returning(columns);
        return row!;
      });
      return c.json(out(created), 201);
    })

    .put("/:id", zValidator("json", importFormatInputSchema), async (c) => {
      const me = c.var.user.id;
      const bookId = idOf(c.req.param("bookId"));
      const id = idOf(c.req.param("id"), "Format");
      const input = c.req.valid("json");
      const updated = await withUser(db, me, async (tx) => {
        await requireRole(tx, bookId, me, "editor");
        await nameFree(tx, bookId, input.name, id);
        const [row] = await tx
          .update(importFormat)
          .set(input)
          .where(and(eq(importFormat.id, id), eq(importFormat.bookId, bookId)))
          .returning(columns);
        if (!row) throw new HTTPException(404, { message: "Format not found" });
        return row;
      });
      return c.json(out(updated));
    })

    .delete("/:id", async (c) => {
      const me = c.var.user.id;
      const bookId = idOf(c.req.param("bookId"));
      const id = idOf(c.req.param("id"), "Format");
      await withUser(db, me, async (tx) => {
        await requireRole(tx, bookId, me, "editor");
        // Its rules go with it, and the proposals they made to lines not yet accepted.
        await tx
          .update(importLine)
          .set({ ruleId: null, subCategoryId: null, description: null })
          .where(
            and(
              eq(importLine.bookId, bookId),
              eq(importLine.status, "review"),
              isNull(importLine.entryId),
              inArray(
                importLine.ruleId,
                tx
                  .select({ id: importRule.id })
                  .from(importRule)
                  .where(and(eq(importRule.bookId, bookId), eq(importRule.formatId, id))),
              ),
            ),
          );
        const gone = await tx
          .delete(importFormat)
          .where(and(eq(importFormat.id, id), eq(importFormat.bookId, bookId)))
          .returning({ id: importFormat.id });
        if (gone.length === 0) throw new HTTPException(404, { message: "Format not found" });
      });
      return c.body(null, 204);
    });
}
