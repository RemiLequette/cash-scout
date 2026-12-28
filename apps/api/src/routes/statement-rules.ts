import { zValidator } from "@hono/zod-validator";
import {
  normaliseHeader,
  ruleInputSchema,
  ruleOrderSchema,
  type RuleFields,
} from "@cash-scout/domain";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { withUser, type Db, type Tx } from "../db/client.js";
import {
  bookAccount,
  importFormat,
  importLine,
  importLineProject,
  importRule,
  importRulePart,
  project,
} from "../db/schema.js";
import type { AppEnv } from "../http.js";
import { idOf, requireRole } from "./access.js";
import {
  clearLabelProposals,
  clearProposals,
  transferSubCategories,
} from "../statements/review.js";
import { refuseTransferSubCategory, subCategoryOf, usable } from "./journal.js";

const columns = {
  id: importRule.id,
  position: importRule.position,
  name: importRule.name,
  formatId: importRule.formatId,
  text: importRule.text,
  column: importRule.column,
  columnText: importRule.columnText,
  direction: importRule.direction,
  minAmount: importRule.minAmount,
  maxAmount: importRule.maxAmount,
  subCategoryId: importRule.subCategoryId,
  description: importRule.description,
  ignore: importRule.ignore,
  projectId: importRule.projectId,
  transferAccountId: importRule.transferAccountId,
};

/** The rules with the fixed parts of the splits they propose, null for none. */
async function withParts<T extends { id: string }>(tx: Tx, bookId: string, rows: T[]) {
  const parts =
    rows.length === 0
      ? []
      : await tx
          .select({
            ruleId: importRulePart.ruleId,
            subCategoryId: importRulePart.subCategoryId,
            description: importRulePart.description,
            amount: importRulePart.amount,
          })
          .from(importRulePart)
          .where(
            and(
              eq(importRulePart.bookId, bookId),
              inArray(
                importRulePart.ruleId,
                rows.map((r) => r.id),
              ),
            ),
          )
          .orderBy(asc(importRulePart.position));
  return rows.map((row) => {
    const own = parts
      .filter((p) => p.ruleId === row.id)
      .map((p) => ({
        subCategoryId: p.subCategoryId,
        description: p.description,
        amount: p.amount,
      }));
    return { ...row, parts: own.length > 0 ? own : null };
  });
}

/** Makes the fixed parts of a rule the given ones. */
async function writeParts(tx: Tx, bookId: string, ruleId: string, rule: RuleFields) {
  await tx.delete(importRulePart).where(eq(importRulePart.ruleId, ruleId));
  if (rule.parts) {
    await tx.insert(importRulePart).values(
      rule.parts.map((part, index) => ({
        bookId,
        ruleId,
        position: index + 1,
        subCategoryId: part.subCategoryId,
        description: part.description,
        amount: part.amount.replace(/^\+/, ""),
      })),
    );
  }
}

/**
 * The values to store: the sub-category and label must be of the book and usable, the
 * format of the book, and the column one of the format's.
 */
async function values(tx: Tx, bookId: string, rule: RuleFields) {
  if (rule.subCategoryId) {
    await usable(subCategoryOf(tx, bookId, rule.subCategoryId), "sub-category");
  }
  if (rule.projectId) {
    await usable(
      tx
        .select({ archivedAt: project.archivedAt })
        .from(project)
        .where(and(eq(project.id, rule.projectId), eq(project.bookId, bookId))),
      "label",
    );
  }
  if (rule.transferAccountId) {
    await usable(
      tx
        .select({ archivedAt: bookAccount.archivedAt })
        .from(bookAccount)
        .where(and(eq(bookAccount.id, rule.transferAccountId), eq(bookAccount.bookId, bookId))),
      "account",
    );
    if (!(await transferSubCategories(tx, bookId)).has(rule.subCategoryId!)) {
      throw new HTTPException(400, {
        message: "A transfer needs a sub-category of a transfer category",
      });
    }
  }
  if (
    rule.subCategoryId &&
    !rule.transferAccountId &&
    (await transferSubCategories(tx, bookId)).has(rule.subCategoryId)
  ) {
    throw new HTTPException(400, {
      message: "A sub-category of a transfer category needs the other account of the transfer",
    });
  }
  if (rule.parts) {
    await refuseTransferSubCategory(tx, bookId, rule.subCategoryId!);
    for (const part of rule.parts) {
      await usable(subCategoryOf(tx, bookId, part.subCategoryId), "sub-category");
      await refuseTransferSubCategory(tx, bookId, part.subCategoryId);
    }
  }
  if (rule.formatId) {
    const [format] = await tx
      .select({ headers: importFormat.headers })
      .from(importFormat)
      .where(and(eq(importFormat.id, rule.formatId), eq(importFormat.bookId, bookId)));
    if (!format) throw new HTTPException(400, { message: "Unknown import format" });
    const column = rule.column === null ? null : normaliseHeader(rule.column);
    if (column !== null && !format.headers.some((h) => normaliseHeader(h) === column)) {
      throw new HTTPException(400, { message: "The format has no such column" });
    }
  }
  return rule;
}

/**
 * The import rules of a book, mounted under /books/:bookId/statements/rules.
 * Editors and owners read and change them.
 */
export function statementRuleRoutes(db: Db) {
  return (
    new Hono<AppEnv>()
      .get("/", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const rows = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          return withParts(
            tx,
            bookId,
            await tx
              .select(columns)
              .from(importRule)
              .where(eq(importRule.bookId, bookId))
              .orderBy(asc(importRule.position), asc(importRule.createdAt)),
          );
        });
        return c.json(rows);
      })

      .post("/", zValidator("json", ruleInputSchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const rule = c.req.valid("json");
        const created = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          await values(tx, bookId, rule);
          const [last] = await tx
            .select({ max: sql<number>`coalesce(max(${importRule.position}), 0)::int` })
            .from(importRule)
            .where(eq(importRule.bookId, bookId));
          const { parts, ...fields } = rule;
          void parts;
          const [row] = await tx
            .insert(importRule)
            .values({ ...fields, bookId, position: last!.max + 1 })
            .returning(columns);
          await writeParts(tx, bookId, row!.id, rule);
          return (await withParts(tx, bookId, [row!]))[0]!;
        });
        return c.json(created, 201);
      })

      // The new order of the rules; every rule of the book must be named.
      .put("/order", zValidator("json", ruleOrderSchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const { ids } = c.req.valid("json");
        await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          const rows = await tx
            .select({ id: importRule.id })
            .from(importRule)
            .where(eq(importRule.bookId, bookId));
          if (new Set(ids).size !== ids.length || rows.length !== ids.length) {
            throw new HTTPException(400, { message: "Name every rule once" });
          }
          const known = new Set(rows.map((r) => r.id));
          if (ids.some((id) => !known.has(id))) {
            throw new HTTPException(400, { message: "Unknown rule" });
          }
          for (const [index, id] of ids.entries()) {
            await tx
              .update(importRule)
              .set({ position: index + 1 })
              .where(and(eq(importRule.id, id), eq(importRule.bookId, bookId)));
          }
        });
        return c.body(null, 204);
      })

      .put("/:id", zValidator("json", ruleInputSchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Rule");
        const rule = c.req.valid("json");
        const updated = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          await values(tx, bookId, rule);
          const { parts, ...fields } = rule;
          void parts;
          const [row] = await tx
            .update(importRule)
            .set(fields)
            .where(and(eq(importRule.id, id), eq(importRule.bookId, bookId)))
            .returning(columns);
          if (!row) throw new HTTPException(404, { message: "Rule not found" });
          await writeParts(tx, bookId, id, rule);
          return (await withParts(tx, bookId, [row]))[0]!;
        });
        return c.json(updated);
      })

      .delete("/:id", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Rule");
        await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          // The proposals it made to lines not yet accepted go with it.
          await clearProposals(tx, bookId, eq(importLine.ruleId, id));
          await clearLabelProposals(tx, bookId, eq(importLineProject.ruleId, id));
          const gone = await tx
            .delete(importRule)
            .where(and(eq(importRule.id, id), eq(importRule.bookId, bookId)))
            .returning({ id: importRule.id });
          if (gone.length === 0) throw new HTTPException(404, { message: "Rule not found" });
        });
        return c.body(null, 204);
      })
  );
}
