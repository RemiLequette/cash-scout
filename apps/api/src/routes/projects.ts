import { zValidator } from "@hono/zod-validator";
import {
  money,
  projectInputSchema,
  projectUpdateSchema,
  toDecimalString,
} from "@cash-scout/domain";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { BUDGET_DATE } from "../db/budget-date.js";
import { withUser, type Db, type Tx } from "../db/client.js";
import { journalEntry, journalEntryProject, project } from "../db/schema.js";
import type { AppEnv } from "../http.js";
import { idOf, missing, requireRole, rowOf } from "./access.js";
import { bookCurrencyOf } from "./journal.js";

const columns = {
  id: project.id,
  version: project.version,
  name: project.name,
  startDate: project.startDate,
  endDate: project.endDate,
  archived: sql<boolean>`${project.archivedAt} is not null`,
};

/** Two projects of a book do not share a name. */
async function refuseDuplicate(tx: Tx, bookId: string, name: string, exceptId?: string) {
  const [found] = await tx
    .select({ id: project.id })
    .from(project)
    .where(
      and(
        eq(project.bookId, bookId),
        eq(project.name, name),
        exceptId ? ne(project.id, exceptId) : undefined,
      ),
    );
  if (found) {
    throw new HTTPException(409, { message: "A label with this name already exists" });
  }
}

/**
 * The projects of a book, mounted under /books/:bookId/projects (see
 * docs/projects.md). Members read; editors and owners write. The entries that
 * belong to a project are read through the journal (`?projectId=`).
 */
export function projectRoutes(db: Db) {
  return (
    new Hono<AppEnv>()
      .get("/", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "viewer");
          const bookCurrency = await bookCurrencyOf(tx, bookId);
          const rows = await tx
            .select({
              ...columns,
              entries: sql<number>`count(${journalEntry.id})::int`,
              net: sql<string>`coalesce(sum(${journalEntry.bookAmount}), 0)`,
              firstDate: sql<string | null>`min(${journalEntry.date})`,
              lastDate: sql<string | null>`max(${journalEntry.date})`,
            })
            .from(project)
            .leftJoin(journalEntryProject, eq(journalEntryProject.projectId, project.id))
            .leftJoin(journalEntry, eq(journalEntry.id, journalEntryProject.entryId))
            .where(eq(project.bookId, bookId))
            .groupBy(project.id)
            .orderBy(project.name);
          return {
            bookCurrency,
            projects: rows.map(({ net, ...row }) => ({
              ...row,
              // Money in minus money out: a cost reads as negative.
              net: toDecimalString(money(BigInt(net), bookCurrency)),
            })),
          };
        });
        return c.json(result);
      })

      // The labelled entries added up by their set of labels, sub-category and
      // budget month, in the book currency: from the set, a total over several
      // labels counts each entry once.
      .get("/grid", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "viewer");
          const bookCurrency = await bookCurrencyOf(tx, bookId);
          const labelled = tx
            .select({
              entryId: journalEntryProject.entryId,
              labels: sql<string[]>`array_agg(${journalEntryProject.projectId}::text
                order by ${journalEntryProject.projectId})`.as("labels"),
            })
            .from(journalEntryProject)
            .where(eq(journalEntryProject.bookId, bookId))
            .groupBy(journalEntryProject.entryId)
            .as("labelled");
          const month = sql<string>`to_char(${BUDGET_DATE}, 'YYYY-MM')`;
          const cells = await tx
            .select({
              projectIds: labelled.labels,
              subCategoryId: journalEntry.subCategoryId,
              month,
              total: sql<string>`sum(${journalEntry.bookAmount})`,
            })
            .from(journalEntry)
            .innerJoin(labelled, eq(labelled.entryId, journalEntry.id))
            .where(eq(journalEntry.bookId, bookId))
            .groupBy(labelled.labels, journalEntry.subCategoryId, month)
            .orderBy(month, journalEntry.subCategoryId, labelled.labels);
          return {
            bookCurrency,
            cells: cells.map((cell) => ({
              ...cell,
              total: toDecimalString(money(BigInt(cell.total), bookCurrency)),
            })),
          };
        });
        return c.json(result);
      })

      // One project, with its entries added up by sub-category and by month (the
      // entry's own date), in the book currency. The client groups them by category.
      .get("/:id", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Label");
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "viewer");
          const [found] = await tx
            .select(columns)
            .from(project)
            .where(and(eq(project.id, id), eq(project.bookId, bookId)));
          if (!found) throw new HTTPException(404, { message: "Label not found" });
          const bookCurrency = await bookCurrencyOf(tx, bookId);
          const month = sql<string>`to_char(${journalEntry.date}, 'YYYY-MM')`;
          const cells = await tx
            .select({
              subCategoryId: journalEntry.subCategoryId,
              month,
              entries: sql<number>`count(*)::int`,
              total: sql<string>`sum(${journalEntry.bookAmount})`,
            })
            .from(journalEntry)
            .innerJoin(journalEntryProject, eq(journalEntryProject.entryId, journalEntry.id))
            .where(and(eq(journalEntry.bookId, bookId), eq(journalEntryProject.projectId, id)))
            .groupBy(journalEntry.subCategoryId, month)
            .orderBy(month);
          return {
            project: found,
            bookCurrency,
            cells: cells.map((cell) => ({
              ...cell,
              total: toDecimalString(money(BigInt(cell.total), bookCurrency)),
            })),
          };
        });
        return c.json(result);
      })

      .post("/", zValidator("json", projectInputSchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const input = c.req.valid("json");
        const created = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          await refuseDuplicate(tx, bookId, input.name);
          const [row] = await tx
            .insert(project)
            .values({
              bookId,
              name: input.name,
              startDate: input.startDate ?? null,
              endDate: input.endDate ?? null,
              archivedAt: input.archived ? new Date() : null,
            })
            .returning(columns);
          return row!;
        });
        return c.json(created, 201);
      })

      .patch("/:id", zValidator("json", projectUpdateSchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Label");
        const { version, archived, ...input } = c.req.valid("json");
        const updated = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          const [current] = await tx
            .select({ ...columns, archivedAt: project.archivedAt })
            .from(project)
            .where(rowOf(project, bookId, id));
          if (!current) return missing("Label");
          if (input.name !== undefined) await refuseDuplicate(tx, bookId, input.name, id);
          const startDate = input.startDate === undefined ? current.startDate : input.startDate;
          const endDate = input.endDate === undefined ? current.endDate : input.endDate;
          if (startDate && endDate && startDate > endDate) {
            throw new HTTPException(400, { message: "The end is before the start" });
          }
          const [row] = await tx
            .update(project)
            .set({
              name: input.name,
              startDate: input.startDate,
              endDate: input.endDate,
              archivedAt:
                archived === undefined
                  ? undefined
                  : archived
                    ? (current.archivedAt ?? new Date())
                    : null,
            })
            .where(rowOf(project, bookId, id, version))
            .returning(columns);
          if (!row) return missing("Label", version);
          return row;
        });
        return c.json(updated);
      })

      // Deleting a project takes it off its entries; archiving is the usual way.
      .delete("/:id", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Label");
        await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          // Its entries change revision, as they lose the label.
          await tx
            .update(journalEntry)
            .set({ updatedAt: new Date() })
            .where(
              and(
                eq(journalEntry.bookId, bookId),
                inArray(
                  journalEntry.id,
                  tx
                    .select({ id: journalEntryProject.entryId })
                    .from(journalEntryProject)
                    .where(eq(journalEntryProject.projectId, id)),
                ),
              ),
            );
          await tx
            .delete(journalEntryProject)
            .where(
              and(eq(journalEntryProject.bookId, bookId), eq(journalEntryProject.projectId, id)),
            );
          const deleted = await tx
            .delete(project)
            .where(rowOf(project, bookId, id))
            .returning({ id: project.id });
          if (deleted.length === 0) return missing("Label");
        });
        return c.body(null, 204);
      })
  );
}
