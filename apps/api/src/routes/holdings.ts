import { zValidator } from "@hono/zod-validator";
import {
  allocationInputSchema,
  allocationUpdateSchema,
  assumptionsSchema,
  assumptionsUpdateSchema,
  holdingArchiveSchema,
  holdingInputSchema,
  holdingQuerySchema,
  holdingUpdateSchema,
  money,
  parseAmount,
  toDecimalString,
  valuationDue,
  valuationInputSchema,
  valuationUpdateSchema,
  returnsQuerySchema,
} from "@cash-scout/domain";
import { and, asc, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";
import { withUser, type Db, type Tx } from "../db/client.js";
import {
  allocation,
  allocationHolding,
  allocationShare,
  category,
  holding,
  holdingSubCategory,
  holdingType,
  journalEntry,
  loan,
  nature,
  subCategory,
  taxRegime,
  valuation,
} from "../db/schema.js";
import type { AppEnv } from "../http.js";
import { checked, idOf, missing, requireRole, rowOf } from "./access.js";
import { requireUnused } from "./in-use.js";
import { bookCurrencyOf, bookTodayOf } from "./journal.js";
import { checkHoldingType, mergedNames, validNames } from "./reference.js";
import { returnsOf } from "./returns.js";

const amountAssumptions = [
  "purchasePrice",
  "depreciation",
  "contributed",
  "salePrice",
  "penalty",
] as const;

type HoldingRow = typeof holding.$inferSelect;
type ValuationRow = typeof valuation.$inferSelect;
type Values = z.output<typeof holdingInputSchema>;

/** An amount in the book currency, as the minor units stored. */
const minorOf = (text: string, currency: string) =>
  checked(() => parseAmount(text, currency)).minor;
const textOf = (minor: bigint, currency: string) => toDecimalString(money(minor, currency));

const outValuation = (row: ValuationRow, currency: string) => ({
  id: row.id,
  version: row.version,
  date: row.date,
  value: textOf(row.value, currency),
  note: row.note,
});

/**
 * The holdings of a book as they stand at `date`: their sub-categories and loans,
 * their latest value, the one of that day and the one before it.
 */
async function loadHoldings(tx: Tx, bookId: string, date: string, id?: string) {
  const currency = await bookCurrencyOf(tx, bookId);
  const rows = await tx
    .select({ row: holding, frequency: holdingType.frequency, position: holdingType.position })
    .from(holding)
    .innerJoin(holdingType, eq(holdingType.id, holding.typeId))
    .where(and(eq(holding.bookId, bookId), id ? eq(holding.id, id) : undefined))
    .orderBy(asc(holdingType.position), asc(holding.createdAt), asc(holding.id));
  const subCategories = await tx
    .select()
    .from(holdingSubCategory)
    .where(eq(holdingSubCategory.bookId, bookId));
  const loans = await tx
    .select({ id: loan.id, holdingId: loan.holdingId })
    .from(loan)
    .where(eq(loan.bookId, bookId))
    .orderBy(asc(loan.start), asc(loan.name));
  const values = await tx
    .select()
    .from(valuation)
    .where(eq(valuation.bookId, bookId))
    .orderBy(desc(valuation.date));
  return rows.map(({ row, frequency }) => {
    const own = values.filter((value) => value.holdingId === row.id);
    const out = (found: ValuationRow | undefined) => (found ? outValuation(found, currency) : null);
    const last = own.find((value) => value.date <= date);
    return {
      id: row.id,
      version: row.version,
      names: row.names,
      typeId: row.typeId,
      archived: row.archivedAt !== null,
      acquisitionDate: row.acquisitionDate,
      acquisitionCost: row.acquisitionCost === null ? null : textOf(row.acquisitionCost, currency),
      subCategories: subCategories
        .filter((c) => c.holdingId === row.id)
        .map(({ subCategoryId, role, kind }) => ({ subCategoryId, role, kind })),
      taxRegimeId: row.taxRegimeId,
      assumptions: assumptionsSchema.parse(row.assumptions ?? {}),
      loanIds: loans.filter((l) => l.holdingId === row.id).map((l) => l.id),
      /** The value the holding is worth at the date: the last one on or before it. */
      last: out(last),
      /** The value entered on the date itself, if any. */
      current: out(own.find((value) => value.date === date)),
      /** The last value before the date. */
      previous: out(own.find((value) => value.date < date)),
      /** Its last value is older than its type's frequency. */
      due: row.archivedAt === null && valuationDue(last?.date, frequency, date),
    };
  });
}

async function holdingOf(tx: Tx, bookId: string, id: string): Promise<HoldingRow> {
  const [found] = await tx
    .select()
    .from(holding)
    .where(and(eq(holding.id, id), eq(holding.bookId, bookId)));
  if (!found) {
    throw new HTTPException(404, { message: "Holding not found" });
  }
  return found;
}

/** One value a day: a second one is refused, with a message that says so. */
async function checkDate(tx: Tx, bookId: string, id: string, date: string, except?: string) {
  const [found] = await tx
    .select({ id: valuation.id })
    .from(valuation)
    .where(
      and(eq(valuation.bookId, bookId), eq(valuation.holdingId, id), eq(valuation.date, date)),
    );
  if (found && found.id !== except) {
    throw new HTTPException(409, { message: "The holding already has a value on that day" });
  }
}

async function respond(tx: Tx, bookId: string, id: string) {
  const [found] = await loadHoldings(tx, bookId, await bookTodayOf(tx, bookId), id);
  if (!found) {
    throw new HTTPException(404, { message: "Holding not found" });
  }
  return found;
}

/** Sub-categories of the book, outside the transfer natures, whose entries are not flows. */
async function checkSubCategories(tx: Tx, bookId: string, ids: string[]) {
  if (ids.length === 0) return;
  const found = await tx
    .select({ id: subCategory.id, transfer: nature.transfer })
    .from(subCategory)
    .innerJoin(category, eq(category.id, subCategory.categoryId))
    .innerJoin(nature, eq(nature.id, category.natureId))
    .where(and(eq(subCategory.bookId, bookId), inArray(subCategory.id, ids)));
  if (found.length !== ids.length) {
    throw new HTTPException(400, { message: "Unknown sub-category" });
  }
  if (found.some((c) => c.transfer)) {
    throw new HTTPException(400, { message: "A holding cannot use a transfer sub-category" });
  }
}

/** A tax regime of the book, not archived unless the holding already has it. */
async function checkTaxRegime(tx: Tx, bookId: string, id: string, current: string | null) {
  const [found] = await tx
    .select({ archivedAt: taxRegime.archivedAt })
    .from(taxRegime)
    .where(and(eq(taxRegime.id, id), eq(taxRegime.bookId, bookId)));
  if (!found) {
    throw new HTTPException(400, { message: "Unknown tax regime" });
  }
  if (found.archivedAt && id !== current) {
    throw new HTTPException(400, { message: "The tax regime is archived" });
  }
}

/** A category must be one a holding can be allocated a share of: not a transfer. */
async function checkCategories(tx: Tx, bookId: string, ids: string[]) {
  if (ids.length === 0) return;
  const found = await tx
    .select({ id: category.id, transfer: nature.transfer })
    .from(category)
    .innerJoin(nature, eq(nature.id, category.natureId))
    .where(and(eq(category.bookId, bookId), inArray(category.id, ids)));
  if (found.length !== ids.length) {
    throw new HTTPException(400, { message: "Unknown category" });
  }
  if (found.some((c) => c.transfer)) {
    throw new HTTPException(400, { message: "A holding cannot use a transfer category" });
  }
}

/** The sub-categories and loans of a holding, replacing those it had. */
async function writeLinks(tx: Tx, bookId: string, id: string, values: Values) {
  const ids = values.subCategories.map((c) => c.subCategoryId);
  await checkSubCategories(tx, bookId, ids);
  if (ids.length > 0) {
    const [elsewhere] = await tx
      .select({ id: holdingSubCategory.subCategoryId })
      .from(holdingSubCategory)
      .where(
        and(
          eq(holdingSubCategory.bookId, bookId),
          inArray(holdingSubCategory.subCategoryId, ids),
          sql`${holdingSubCategory.holdingId} <> ${id}`,
        ),
      )
      .limit(1);
    if (elsewhere) {
      throw new HTTPException(400, { message: "A sub-category belongs to another holding" });
    }
    const [shared] = await tx
      .select({ id: allocation.id })
      .from(allocation)
      .innerJoin(subCategory, eq(subCategory.categoryId, allocation.categoryId))
      .where(and(eq(allocation.bookId, bookId), inArray(subCategory.id, ids)))
      .limit(1);
    if (shared) {
      throw new HTTPException(400, {
        message: "A sub-category belongs to a category shared by several holdings",
      });
    }
  }
  // The marks are set apart from the form: a sub-category kept keeps its own.
  const marked = await tx
    .select({ id: holdingSubCategory.subCategoryId, kind: holdingSubCategory.kind })
    .from(holdingSubCategory)
    .where(eq(holdingSubCategory.holdingId, id));
  const kindOf = new Map(marked.map((row) => [row.id, row.kind]));
  await tx.delete(holdingSubCategory).where(eq(holdingSubCategory.holdingId, id));
  if (values.subCategories.length > 0) {
    await tx.insert(holdingSubCategory).values(
      values.subCategories.map((c) => ({
        ...c,
        bookId,
        holdingId: id,
        kind: c.role === "income" ? (kindOf.get(c.subCategoryId) ?? null) : null,
      })),
    );
  }

  const loanIds = values.loanIds;
  if (loanIds.length > 0) {
    const found = await tx
      .select({ id: loan.id, holdingId: loan.holdingId })
      .from(loan)
      .where(and(eq(loan.bookId, bookId), inArray(loan.id, loanIds)));
    if (found.length !== loanIds.length) {
      throw new HTTPException(400, { message: "Unknown loan" });
    }
    if (found.some((l) => l.holdingId !== null && l.holdingId !== id)) {
      throw new HTTPException(400, { message: "A loan finances another holding" });
    }
  }
  // Only the loans whose link changes are written, so the others keep their revision.
  await tx
    .update(loan)
    .set({ holdingId: null })
    .where(
      and(
        eq(loan.bookId, bookId),
        eq(loan.holdingId, id),
        loanIds.length > 0 ? notInArray(loan.id, loanIds) : undefined,
      ),
    );
  if (loanIds.length > 0) {
    await tx
      .update(loan)
      .set({ holdingId: id })
      .where(
        and(
          eq(loan.bookId, bookId),
          inArray(loan.id, loanIds),
          sql`${loan.holdingId} IS DISTINCT FROM ${id}`,
        ),
      );
  }
}

async function acquisitionOf(tx: Tx, bookId: string, values: Values) {
  const currency = await bookCurrencyOf(tx, bookId);
  return {
    acquisitionDate: values.acquisitionDate,
    acquisitionCost:
      values.acquisitionCost === null ? null : minorOf(values.acquisitionCost, currency),
  };
}

/** The journal entries of a holding's sub-categories, with the role of each, in the book currency. */
async function flowsOf(tx: Tx, bookId: string, id: string, currency: string) {
  const rows = await tx
    .select({
      id: journalEntry.id,
      date: journalEntry.date,
      description: journalEntry.description,
      amount: journalEntry.bookAmount,
      reconciled: journalEntry.reconciled,
      subCategoryId: journalEntry.subCategoryId,
      categoryId: subCategory.categoryId,
      role: holdingSubCategory.role,
    })
    .from(journalEntry)
    .innerJoin(subCategory, eq(subCategory.id, journalEntry.subCategoryId))
    .innerJoin(holdingSubCategory, eq(holdingSubCategory.subCategoryId, subCategory.id))
    .where(and(eq(journalEntry.bookId, bookId), eq(holdingSubCategory.holdingId, id)))
    .orderBy(desc(journalEntry.date), asc(journalEntry.createdAt), asc(journalEntry.id));
  return rows.map((row) => ({ ...row, amount: textOf(row.amount, currency) }));
}

// ---------------------------------------------------------------------------
// Allocated categories
// ---------------------------------------------------------------------------

type AllocationValues = z.output<typeof allocationInputSchema>;

async function loadAllocations(tx: Tx, bookId: string, id?: string) {
  const rows = await tx
    .select()
    .from(allocation)
    .where(and(eq(allocation.bookId, bookId), id ? eq(allocation.id, id) : undefined))
    .orderBy(asc(allocation.createdAt), asc(allocation.id));
  const holdings = await tx
    .select()
    .from(allocationHolding)
    .where(eq(allocationHolding.bookId, bookId));
  const shares = await tx
    .select()
    .from(allocationShare)
    .where(eq(allocationShare.bookId, bookId))
    .orderBy(asc(allocationShare.year));
  return rows.map((row) => {
    const own = shares.filter((share) => share.allocationId === row.id);
    return {
      id: row.id,
      version: row.version,
      categoryId: row.categoryId,
      holdingIds: holdings.filter((h) => h.allocationId === row.id).map((h) => h.holdingId),
      years: [...new Set(own.map((share) => share.year))].map((year) => ({
        year,
        shares: own
          .filter((share) => share.year === year)
          .map(({ holdingId, percent }) => ({ holdingId, percent })),
      })),
    };
  });
}

/** A category can be allocated when no holding owns one of its sub-categories and it is not allocated elsewhere. */
async function checkAllocated(tx: Tx, bookId: string, values: AllocationValues, id?: string) {
  await checkCategories(tx, bookId, [values.categoryId]);
  const [owned] = await tx
    .select({ id: holdingSubCategory.holdingId })
    .from(holdingSubCategory)
    .innerJoin(subCategory, eq(subCategory.id, holdingSubCategory.subCategoryId))
    .where(
      and(eq(holdingSubCategory.bookId, bookId), eq(subCategory.categoryId, values.categoryId)),
    );
  if (owned) {
    throw new HTTPException(400, {
      message: "A sub-category of the category belongs to a holding",
    });
  }
  const [other] = await tx
    .select({ id: allocation.id })
    .from(allocation)
    .where(and(eq(allocation.bookId, bookId), eq(allocation.categoryId, values.categoryId)));
  if (other && other.id !== id) {
    throw new HTTPException(400, { message: "The category is already shared" });
  }
  const found = await tx
    .select({ id: holding.id })
    .from(holding)
    .where(and(eq(holding.bookId, bookId), inArray(holding.id, values.holdingIds)));
  if (found.length !== values.holdingIds.length) {
    throw new HTTPException(400, { message: "Unknown holding" });
  }
}

/** The holdings and percentages of an allocation, replacing those it had. */
async function writeShares(tx: Tx, bookId: string, id: string, values: AllocationValues) {
  await tx.delete(allocationShare).where(eq(allocationShare.allocationId, id));
  await tx.delete(allocationHolding).where(eq(allocationHolding.allocationId, id));
  await tx
    .insert(allocationHolding)
    .values(values.holdingIds.map((holdingId) => ({ bookId, allocationId: id, holdingId })));
  const shares = values.years.flatMap(({ year, shares: ofYear }) =>
    ofYear.map((share) => ({ ...share, year, bookId, allocationId: id })),
  );
  if (shares.length > 0) await tx.insert(allocationShare).values(shares);
}

/**
 * Holdings of a book, mounted under /books/:bookId/holdings (see
 * docs/wealth.md). Members read; editors and owners write.
 */
export function holdingRoutes(db: Db) {
  return (
    new Hono<AppEnv>()
      // Every holding, as it stands at a date (today by default).
      .get("/", zValidator("query", holdingQuerySchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const { date } = c.req.valid("query");
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "viewer");
          return loadHoldings(tx, bookId, date ?? (await bookTodayOf(tx, bookId)));
        });
        return c.json(result);
      })

      .post("/", zValidator("json", holdingInputSchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const input = c.req.valid("json");
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          const names = await validNames(tx, bookId, input.names);
          await checkHoldingType(tx, bookId, input.typeId);
          const [created] = await tx
            .insert(holding)
            .values({
              bookId,
              names,
              typeId: input.typeId,
              ...(await acquisitionOf(tx, bookId, input)),
            })
            .returning({ id: holding.id });
          await writeLinks(tx, bookId, created!.id, input);
          return respond(tx, bookId, created!.id);
        });
        return c.json(result, 201);
      })

      // What each holding returned: before "/:id" too.
      .get("/returns", zValidator("query", returnsQuerySchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const { today: at } = c.req.valid("query");
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "viewer");
          return returnsOf(tx, bookId, at);
        });
        return c.json(result);
      })

      // Allocated categories: before "/:id", which would take their path.
      .get("/allocations", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "viewer");
          return loadAllocations(tx, bookId);
        });
        return c.json(result);
      })
      .post("/allocations", zValidator("json", allocationInputSchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const input = c.req.valid("json");
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          await checkAllocated(tx, bookId, input);
          const [created] = await tx
            .insert(allocation)
            .values({ bookId, categoryId: input.categoryId })
            .returning({ id: allocation.id });
          await writeShares(tx, bookId, created!.id, input);
          return (await loadAllocations(tx, bookId, created!.id))[0]!;
        });
        return c.json(result, 201);
      })
      .patch("/allocations/:id", zValidator("json", allocationUpdateSchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Allocation");
        const { version, ...input } = c.req.valid("json");
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          await checkAllocated(tx, bookId, input, id);
          const [updated] = await tx
            .update(allocation)
            .set({ categoryId: input.categoryId })
            .where(rowOf(allocation, bookId, id, version))
            .returning({ id: allocation.id });
          if (!updated) return missing("Allocation", version);
          await writeShares(tx, bookId, id, input);
          return (await loadAllocations(tx, bookId, id))[0]!;
        });
        return c.json(result);
      })
      .delete("/allocations/:id", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Allocation");
        await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          const [deleted] = await tx
            .delete(allocation)
            .where(rowOf(allocation, bookId, id))
            .returning({ id: allocation.id });
          if (!deleted) return missing("Allocation");
        });
        return c.body(null, 204);
      })

      // A holding's valuations and the journal entries of its sub-categories.
      .get("/:id", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Holding");
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "viewer");
          await holdingOf(tx, bookId, id);
          const currency = await bookCurrencyOf(tx, bookId);
          const values = await tx
            .select()
            .from(valuation)
            .where(and(eq(valuation.bookId, bookId), eq(valuation.holdingId, id)))
            .orderBy(desc(valuation.date));
          return {
            valuations: values.map((value) => outValuation(value, currency)),
            flows: await flowsOf(tx, bookId, id, currency),
          };
        });
        return c.json(result);
      })

      .patch("/:id", zValidator("json", holdingUpdateSchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Holding");
        const { version, ...input } = c.req.valid("json");
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          const current = await holdingOf(tx, bookId, id);
          const names = await mergedNames(tx, bookId, holding, id, input.names);
          await checkHoldingType(tx, bookId, input.typeId, current.typeId);
          const [updated] = await tx
            .update(holding)
            .set({
              names,
              typeId: input.typeId,
              ...(await acquisitionOf(tx, bookId, input)),
            })
            .where(rowOf(holding, bookId, id, version))
            .returning({ id: holding.id });
          if (!updated) return missing("Holding", version);
          await writeLinks(tx, bookId, id, input);
          return respond(tx, bookId, id);
        });
        return c.json(result);
      })

      // What is assumed of a holding, its tax regime and the marks of its income.
      .put("/:id/assumptions", zValidator("json", assumptionsUpdateSchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Holding");
        const { taxRegimeId, assumptions, kinds, version } = c.req.valid("json");
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          const current = await holdingOf(tx, bookId, id);
          if (taxRegimeId) await checkTaxRegime(tx, bookId, taxRegimeId, current.taxRegimeId);
          const currency = await bookCurrencyOf(tx, bookId);
          for (const key of amountAssumptions) {
            const value = assumptions[key];
            if (value !== null) minorOf(value, currency);
          }
          const [updated] = await tx
            .update(holding)
            .set({ taxRegimeId, assumptions })
            .where(rowOf(holding, bookId, id, version))
            .returning({ id: holding.id });
          if (!updated) return missing("Holding", version);
          for (const { subCategoryId, kind } of kinds) {
            const [marked] = await tx
              .update(holdingSubCategory)
              .set({ kind })
              .where(
                and(
                  eq(holdingSubCategory.bookId, bookId),
                  eq(holdingSubCategory.holdingId, id),
                  eq(holdingSubCategory.subCategoryId, subCategoryId),
                  eq(holdingSubCategory.role, "income"),
                ),
              )
              .returning({ id: holdingSubCategory.subCategoryId });
            if (!marked) {
              throw new HTTPException(400, {
                message: "Not an income sub-category of the holding",
              });
            }
          }
          return respond(tx, bookId, id);
        });
        return c.json(result);
      })

      .post("/:id/archive", zValidator("json", holdingArchiveSchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Holding");
        const { archived, version } = c.req.valid("json");
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          const [updated] = await tx
            .update(holding)
            .set({ archivedAt: archived ? new Date() : null })
            .where(rowOf(holding, bookId, id, version))
            .returning({ id: holding.id });
          if (!updated) return missing("Holding", version);
          return respond(tx, bookId, id);
        });
        return c.json(result);
      })

      .delete("/:id", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Holding");
        await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          await requireUnused(tx, holding, bookId, id);
          const [deleted] = await tx
            .delete(holding)
            .where(rowOf(holding, bookId, id))
            .returning({ id: holding.id });
          if (!deleted) return missing("Holding");
        });
        return c.body(null, 204);
      })

      .post("/:id/valuations", zValidator("json", valuationInputSchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Holding");
        const input = c.req.valid("json");
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          await holdingOf(tx, bookId, id);
          await checkDate(tx, bookId, id, input.date);
          const currency = await bookCurrencyOf(tx, bookId);
          const [created] = await tx
            .insert(valuation)
            .values({
              bookId,
              holdingId: id,
              date: input.date,
              value: minorOf(input.value, currency),
              note: input.note,
            })
            .returning();
          return outValuation(created!, currency);
        });
        return c.json(result, 201);
      })

      .patch(
        "/:id/valuations/:valuationId",
        zValidator("json", valuationUpdateSchema),
        async (c) => {
          const me = c.var.user.id;
          const bookId = idOf(c.req.param("bookId"));
          const id = idOf(c.req.param("id"), "Holding");
          const valuationId = idOf(c.req.param("valuationId"), "Valuation");
          const { version, ...input } = c.req.valid("json");
          const result = await withUser(db, me, async (tx) => {
            await requireRole(tx, bookId, me, "editor");
            await checkDate(tx, bookId, id, input.date, valuationId);
            const currency = await bookCurrencyOf(tx, bookId);
            const [updated] = await tx
              .update(valuation)
              .set({
                date: input.date,
                value: minorOf(input.value, currency),
                note: input.note,
              })
              .where(
                and(rowOf(valuation, bookId, valuationId, version), eq(valuation.holdingId, id)),
              )
              .returning();
            if (!updated) return missing("Valuation", version);
            return outValuation(updated, currency);
          });
          return c.json(result);
        },
      )

      .delete("/:id/valuations/:valuationId", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Holding");
        const valuationId = idOf(c.req.param("valuationId"), "Valuation");
        await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          const [deleted] = await tx
            .delete(valuation)
            .where(and(rowOf(valuation, bookId, valuationId), eq(valuation.holdingId, id)))
            .returning({ id: valuation.id });
          if (!deleted) return missing("Valuation");
        });
        return c.body(null, 204);
      })
  );
}
