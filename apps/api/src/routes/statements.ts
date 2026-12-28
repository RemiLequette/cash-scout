import { zValidator } from "@hono/zod-validator";
import {
  columnMappingSchema,
  importRequestSchema,
  lineFingerprints,
  matchFormat,
  proposeMapping,
  readStatement,
  money,
  previewOf,
  reviewChangesSchema,
  toDecimalString,
} from "@cash-scout/domain";
import { and, desc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { withUser, type Db, type Tx } from "../db/client.js";
import { importBatch, importFormat, importLine } from "../db/schema.js";
import type { AppEnv } from "../http.js";
import { readTable } from "../statements/file.js";
import { formatOf, formatsOf, statementFormatRoutes } from "./statement-formats.js";
import { statementRuleRoutes } from "./statement-rules.js";
import {
  applyChanges,
  applyRules,
  batchOf,
  importBatchLines,
  lineLabelsOf,
  linesOf,
  openingOf,
  partsOf,
  proposals,
  undoImport,
  type CandidateEntry,
} from "../statements/review.js";
import { idOf, requireRole } from "./access.js";
import { accountOf, bookCurrencyOf, usable } from "./journal.js";

/** A statement is a few hundred lines: a megabyte is far more than a year of them. */
const MAX_BYTES = 5 * 1024 * 1024;

/** Stops reading an upload past MAX_BYTES, before it is held in memory. */
const uploadLimit = bodyLimit({
  maxSize: MAX_BYTES,
  onError: (c) => c.json({ error: "The file is too large" }, 413),
});

/** Lines go into the database a few hundred at a time, within the parameter limit. */
const CHUNK = 500;

/** The first lines of a file sent back by the analysis: enough to map its columns. */
const ANALYSED_ROWS = 40;

/** An uploaded file's bytes and name. */
function readUpload(query: Record<string, string>, body: ArrayBuffer) {
  const content = new Uint8Array(body);
  if (content.length === 0) {
    throw new HTTPException(400, { message: "The file is empty" });
  }
  if (content.length > MAX_BYTES) {
    throw new HTTPException(413, { message: "The file is too large" });
  }
  return { content, name: (query.name ?? "statement.csv").slice(0, 200) };
}

/** The file as a table of cells; a spreadsheet that cannot be read is a 400. */
function tableOf(content: Uint8Array) {
  try {
    return readTable(content);
  } catch (error) {
    if (error instanceof RangeError) throw new HTTPException(400, { message: error.message });
    throw error;
  }
}

/**
 * The mapping a preview reads with: a format of the book (`format`), or one being
 * made on the mapping screen (`mapping`, as JSON).
 */
async function mappingOf(tx: Tx, bookId: string, query: Record<string, string>) {
  if (query.format) {
    const format = await formatOf(tx, bookId, idOf(query.format, "Format"));
    return { name: format.name, id: format.id, mapping: columnMappingSchema.parse(format.mapping) };
  }
  if (query.mapping) {
    let json: unknown;
    try {
      json = JSON.parse(query.mapping);
    } catch {
      throw new HTTPException(400, { message: "Invalid mapping" });
    }
    const mapping = columnMappingSchema.safeParse(json);
    if (!mapping.success) throw new HTTPException(400, { message: "Invalid mapping" });
    return { name: null, id: null, mapping: mapping.data };
  }
  throw new HTTPException(400, { message: "Unknown statement format" });
}

/** Reads the file's lines with a mapping; a file the mapping does not fit is a 400. */
function parseWith(
  table: string[][],
  format: Awaited<ReturnType<typeof mappingOf>>,
  currency: string,
) {
  try {
    return readStatement(table, format.mapping, currency);
  } catch (error) {
    if (error instanceof RangeError) {
      throw new HTTPException(400, {
        message: format.name
          ? `This file does not look like a ${format.name} statement: ${error.message}`
          : error.message,
      });
    }
    throw error;
  }
}

/**
 * Bank statements, mounted under /books/:bookId/statements. Only editors and
 * owners reach them: a statement holds account numbers and labels. Reading a
 * file for a preview writes nothing; a batch keeps the lines to review.
 */
export function statementRoutes(db: Db) {
  return (
    new Hono<AppEnv>()
      .route("/rules", statementRuleRoutes(db))

      .route("/formats", statementFormatRoutes(db))

      // Reads a file without a format: its first lines, the format of the book
      // whose headers are exactly the file's, and a mapping to start from when
      // none is. Nothing is saved.
      .post("/analyse", uploadLimit, async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const file = readUpload(c.req.query(), await c.req.arrayBuffer());
        const formats = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          return formatsOf(tx, bookId);
        });
        const { kind, table } = tableOf(file.content);
        if (table.length === 0) throw new HTTPException(400, { message: "The file is empty" });
        const known = matchFormat(
          table,
          formats.map((f) => ({ ...f, mapping: columnMappingSchema.parse(f.mapping) })),
        );
        return c.json({
          kind,
          rows: table.slice(0, ANALYSED_ROWS),
          formatId: known?.id ?? null,
          proposal: proposeMapping(table),
        });
      })

      // The body is the file itself; the query names the format (or a mapping being
      // made) and the account, whose currency the amounts are read in.
      .post("/preview", uploadLimit, async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const query = c.req.query();
        const file = readUpload(query, await c.req.arrayBuffer());
        const accountId = idOf(query.account ?? "", "Account");
        const { account, format } = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          return {
            account: await usable(accountOf(tx, bookId, accountId), "account"),
            format: await mappingOf(tx, bookId, query),
          };
        });
        const parsed = parseWith(tableOf(file.content).table, format, account.currency);
        return c.json(previewOf(parsed, account.currency));
      })

      // Keeps a statement file as an import batch to review, with its lines.
      .post("/batches", uploadLimit, async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const query = c.req.query();
        const file = readUpload(query, await c.req.arrayBuffer());
        const accountId = idOf(query.account ?? "", "Account");
        // A batch is kept with a format of the book, never a mapping being made.
        if (!query.format) throw new HTTPException(400, { message: "Unknown statement format" });
        const { table } = tableOf(file.content);
        const created = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          const account = await usable(accountOf(tx, bookId, accountId), "account");
          const format = await mappingOf(tx, bookId, { format: query.format! });
          const parsed = parseWith(table, format, account.currency);
          if (parsed.lines.length === 0) {
            throw new HTTPException(400, { message: "The file holds no line to import" });
          }
          const [batch] = await tx
            .insert(importBatch)
            .values({
              bookId,
              accountId,
              formatId: format.id,
              formatName: format.name!,
              headers: table[format.mapping.headerRow] ?? [],
              fileName: file.name,
              createdBy: me,
            })
            .returning({ id: importBatch.id });
          await tx
            .update(importFormat)
            .set({ lastUsedAt: new Date() })
            .where(eq(importFormat.id, format.id!));
          const prints = lineFingerprints(parsed.lines);
          const rows = parsed.lines.map((line, i) => ({
            bookId,
            batchId: batch!.id,
            row: line.row,
            date: line.date,
            amount: line.amount,
            label: line.label,
            counterparty: line.counterparty,
            balance: line.balance,
            accountNumber: line.accountNumber,
            raw: line.raw,
            fingerprint: prints[i]!,
          }));
          for (let i = 0; i < rows.length; i += CHUNK) {
            await tx.insert(importLine).values(rows.slice(i, i + CHUNK));
          }
          const proposed = await applyRules(tx, bookId, batch!.id);
          return { id: batch!.id, lines: rows.length, skipped: parsed.errors.length, proposed };
        });
        return c.json(created, 201);
      })

      // The batches of the book, with how far their review is.
      .get("/batches", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const rows = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          return tx
            .select({
              id: importBatch.id,
              accountId: importBatch.accountId,
              formatName: importBatch.formatName,
              fileName: importBatch.fileName,
              createdAt: importBatch.createdAt,
              lines: sql<number>`count(${importLine.id})::int`,
              toReview: sql<number>`(count(${importLine.id}) filter (where ${importLine.status} = 'review'))::int`,
              from: sql<string | null>`min(${importLine.date})`,
              to: sql<string | null>`max(${importLine.date})`,
            })
            .from(importBatch)
            .leftJoin(importLine, eq(importLine.batchId, importBatch.id))
            .where(eq(importBatch.bookId, bookId))
            .groupBy(importBatch.id)
            .orderBy(desc(importBatch.createdAt));
        });
        return c.json(rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })));
      })

      // One batch with its lines, what was decided for them, the entries of the
      // journal they may be, and the opening balance the statement gives. A line
      // is flagged as a duplicate when an earlier batch of the same account
      // already holds it (same date, amount, label and rank).
      .get("/batches/:id", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Batch");
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          const batch = await batchOf(tx, bookId, id);
          const seen = await tx.execute<{ id: string }>(sql`
            select line.id from import_line line
            where line.batch_id = ${id} and exists (
              select 1 from import_line other
              join import_batch earlier on earlier.id = other.batch_id
              where other.book_id = ${bookId}
                and other.fingerprint = line.fingerprint
                and earlier.account_id = ${batch.accountId}
                and (earlier.created_at, earlier.id) < (${batch.createdAt.toISOString()}::timestamptz, ${batch.id}::uuid)
            )`);
          const lines = await linesOf(tx, id);
          return {
            batch,
            lines,
            parts: await partsOf(
              tx,
              lines.map((l) => l.id),
            ),
            labels: await lineLabelsOf(
              tx,
              lines.map((l) => l.id),
            ),
            duplicates: new Set([...seen].map((r) => r.id)),
            ...(await proposals(tx, bookId, batch.accountId, lines)),
            opening: await openingOf(tx, batch.accountId, lines),
            bookCurrency: await bookCurrencyOf(tx, bookId),
          };
        });
        const { batch, entries, matches, forecasts, unmatched, opening } = result;
        const { currency } = batch.account;
        const text = (minor: bigint) => toDecimalString(money(minor, currency));
        const outEntry = (entry: CandidateEntry) => ({
          id: entry.id,
          date: entry.date,
          // Of a split, the bank amount of the whole.
          amount: text(entry.amount),
          description: entry.description,
          subCategoryId: entry.subCategoryId,
          reconciled: entry.reconciled,
          transfer: entry.transferId !== null,
          split:
            entry.split?.map((part) => ({
              subCategoryId: part.subCategoryId,
              description: part.description,
              amount: text(part.amount),
            })) ?? null,
        });
        const entryOf = (entryId: string) => outEntry(entries.get(entryId)!);
        return c.json({
          id: batch.id,
          accountId: batch.accountId,
          formatId: batch.formatId,
          formatName: batch.formatName,
          // The header texts of the file, naming each line's cells.
          headers: batch.headers ?? [],
          fileName: batch.fileName,
          createdAt: batch.createdAt.toISOString(),
          currency,
          bookCurrency: result.bookCurrency,
          lines: result.lines.map((l) => ({
            id: l.id,
            row: l.row,
            date: l.date,
            amount: text(l.amount),
            label: l.label,
            counterparty: l.counterparty,
            cells: l.raw,
            balance: l.balance === null ? null : text(l.balance),
            status: l.status,
            subCategoryId: l.subCategoryId,
            description: l.description,
            ruleId: l.ruleId,
            labels: (result.labels.get(l.id) ?? []).map(({ projectId, ruleId }) => ({
              projectId,
              ruleId,
            })),
            transferAccountId: l.transferAccountId,
            // The fixed parts of the split to create; the line's sub-category is the remainder's.
            parts:
              result.parts.get(l.id)?.map((part) => ({
                subCategoryId: part.subCategoryId,
                description: part.description,
                amount: text(part.amount),
              })) ?? null,
            entry: l.entryId && entries.has(l.entryId) ? entryOf(l.entryId) : null,
            candidates: (matches.get(l.id) ?? []).map(entryOf),
            duplicate: result.duplicates.has(l.id),
          })),
          // Forecasts no line is: to choose by hand, and the ones the statement should hold.
          forecasts: forecasts.filter((e) => e.transferId === null).map(outEntry),
          unmatched: unmatched.map(outEntry),
          opening: opening && {
            date: opening.date,
            balance: text(opening.balance),
            current: text(batch.account.openingBalance),
            proposed: text(opening.proposed),
            suggested: opening.suggested,
          },
        });
      })

      // Tries the rules again on the lines that have nothing chosen yet.
      .post("/batches/:id/rules", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Batch");
        const applied = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          await batchOf(tx, bookId, id);
          return applyRules(tx, bookId, id);
        });
        return c.json({ applied });
      })

      // The user's decisions on some lines: all are applied, or none.
      .patch("/batches/:id/lines", zValidator("json", reviewChangesSchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Batch");
        const { changes } = c.req.valid("json");
        await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          await applyChanges(tx, bookId, id, changes);
        });
        return c.body(null, 204);
      })

      .post("/batches/:id/import", zValidator("json", importRequestSchema), async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Batch");
        const request = c.req.valid("json");
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          return importBatchLines(tx, bookId, id, request);
        });
        return c.json(result);
      })

      // Gives the journal back what the import changed.
      .post("/batches/:id/undo", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Batch");
        const result = await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          return undoImport(tx, bookId, id);
        });
        return c.json(result);
      })

      .delete("/batches/:id", async (c) => {
        const me = c.var.user.id;
        const bookId = idOf(c.req.param("bookId"));
        const id = idOf(c.req.param("id"), "Batch");
        await withUser(db, me, async (tx) => {
          await requireRole(tx, bookId, me, "editor");
          // Its lines go with it.
          const deleted = await tx
            .delete(importBatch)
            .where(and(eq(importBatch.id, id), eq(importBatch.bookId, bookId)))
            .returning({ id: importBatch.id });
          if (deleted.length === 0) {
            throw new HTTPException(404, { message: "Batch not found" });
          }
        });
        return c.body(null, 204);
      })
  );
}
