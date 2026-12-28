import { getTableColumns, getTableName } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import {
  allocation,
  allocationHolding,
  allocationShare,
  balance,
  balanceNature,
  bookAccount,
  bookLanguage,
  bookMember,
  budgetSettlement,
  category,
  categoryBudget,
  categoryGroup,
  compensation,
  holding,
  holdingSubCategory,
  holdingType,
  importBatch,
  importFormat,
  importLine,
  importLinePart,
  importLineProject,
  importRule,
  importRulePart,
  journalEntry,
  journalEntryProject,
  loan,
  loanEvent,
  nature,
  project,
  split,
  subCategory,
  taxRegime,
  transfer,
  valuation,
} from "../db/schema.js";

/** A table of a book, as its export carries it (see docs/book-export.md). */
export interface ArchivedTable {
  table: PgTable;
  /** The columns that name a row of another table: they are renumbered on import. */
  references: Record<string, PgTable>;
}

/** In the order they can be written: a row only refers to rows written before it. */
export const ARCHIVED: readonly ArchivedTable[] = [
  // A group refers to its parent: one statement writes them all, so any order does.
  { table: categoryGroup, references: { parentId: categoryGroup } },
  { table: nature, references: {} },
  { table: balance, references: {} },
  { table: balanceNature, references: { balanceId: balance, natureId: nature } },
  { table: category, references: { groupId: categoryGroup, natureId: nature } },
  { table: subCategory, references: { categoryId: category } },
  { table: holdingType, references: {} },
  { table: bookAccount, references: { holdingTypeId: holdingType } },
  { table: taxRegime, references: {} },
  { table: holding, references: { typeId: holdingType, taxRegimeId: taxRegime } },
  { table: holdingSubCategory, references: { holdingId: holding, subCategoryId: subCategory } },
  { table: allocation, references: { categoryId: category } },
  { table: allocationHolding, references: { allocationId: allocation, holdingId: holding } },
  { table: allocationShare, references: { allocationId: allocation, holdingId: holding } },
  { table: valuation, references: { holdingId: holding } },
  { table: transfer, references: {} },
  { table: compensation, references: {} },
  { table: split, references: {} },
  { table: project, references: {} },
  { table: importFormat, references: {} },
  { table: importBatch, references: { accountId: bookAccount, formatId: importFormat } },
  {
    table: loan,
    references: {
      accountId: bookAccount,
      capitalSubCategoryId: subCategory,
      interestSubCategoryId: subCategory,
      insuranceSubCategoryId: subCategory,
      penaltySubCategoryId: subCategory,
      insuranceAccountId: bookAccount,
      holdingId: holding,
    },
  },
  { table: loanEvent, references: { loanId: loan, insuranceAccountId: bookAccount } },
  {
    table: journalEntry,
    references: {
      accountId: bookAccount,
      subCategoryId: subCategory,
      transferId: transfer,
      compensationId: compensation,
      splitId: split,
      importBatchId: importBatch,
      loanId: loan,
    },
  },
  { table: journalEntryProject, references: { entryId: journalEntry, projectId: project } },
  {
    table: importRule,
    references: {
      subCategoryId: subCategory,
      formatId: importFormat,
      transferAccountId: bookAccount,
      projectId: project,
    },
  },
  { table: importRulePart, references: { ruleId: importRule, subCategoryId: subCategory } },
  {
    table: importLine,
    references: {
      batchId: importBatch,
      subCategoryId: subCategory,
      ruleId: importRule,
      transferAccountId: bookAccount,
      entryId: journalEntry,
    },
  },
  {
    table: importLineProject,
    references: { lineId: importLine, projectId: project, ruleId: importRule },
  },
  { table: importLinePart, references: { lineId: importLine, subCategoryId: subCategory } },
  { table: categoryBudget, references: { categoryId: category, accountId: bookAccount } },
  { table: budgetSettlement, references: { categoryId: category } },
];

/** Tables of a book written apart (languages) or never exported (members). */
export const APART: readonly PgTable[] = [bookLanguage, bookMember];

/**
 * Columns an export leaves out: the book it is, the revision (it starts again),
 * users of this installation, and schedules, which are not built yet.
 */
export const OMITTED = new Set(["bookId", "version", "createdBy", "scheduleId"]);

export function archivedColumns(table: PgTable): [string, PgColumn][] {
  return Object.entries(getTableColumns(table)).filter(([key]) => !OMITTED.has(key));
}

export const tableName = (table: PgTable) => getTableName(table);
