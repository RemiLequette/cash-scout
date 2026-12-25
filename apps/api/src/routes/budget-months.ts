import {
  convert,
  MONTHS,
  money,
  overspentBudget,
  remainingBudget,
  toDecimalString,
  unconvert,
  yearMonthEnd,
} from "@cash-scout/domain";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { BUDGET_MONTH, inBudgetYear } from "../db/budget-date.js";
import type { Tx } from "../db/client.js";
import {
  book,
  bookAccount,
  budgetSettlement,
  category,
  categoryBudget,
  journalEntry,
  nature,
  subCategory,
} from "../db/schema.js";

export const budgetColumns = {
  version: categoryBudget.version,
  id: categoryBudget.id,
  categoryId: categoryBudget.categoryId,
  year: categoryBudget.year,
  assumptions: categoryBudget.assumptions,
  months: categoryBudget.months,
  accountId: categoryBudget.accountId,
  exchangeRate: categoryBudget.exchangeRate,
};

/** What the journal holds for a category in each budget month, in minor units of the book currency. */
export interface CategoryJournal {
  /** Every entry. */
  actual: bigint[];
  /** The reconciled entries: what has really happened. */
  reconciled: bigint[];
  /** The unplanned entries (planned amount 0): what consumes the grid. */
  unplanned: bigint[];
  /** The planned amounts of the entries, budgeted on top of the grid. */
  planned: bigint[];
}

const zeros = () => Array<bigint>(MONTHS).fill(0n);

/** The first month of the book's year, 1 for January. */
export async function yearStartOf(tx: Tx, bookId: string): Promise<number> {
  const [row] = await tx
    .select({ start: book.yearStartMonth })
    .from(book)
    .where(eq(book.id, bookId));
  return row?.start ?? 1;
}

/**
 * The budgets of a year and what the journal holds for every category with
 * entries, all read with the sign of the category's nature.
 */
export async function loadYear(tx: Tx, bookId: string, bookCurrency: string, year: number) {
  const inYear = and(eq(journalEntry.bookId, bookId), inBudgetYear(year));
  const [rows, totals, plannedEntries] = await Promise.all([
    tx
      .select({ ...budgetColumns, sign: nature.sign })
      .from(categoryBudget)
      .innerJoin(category, eq(category.id, categoryBudget.categoryId))
      .innerJoin(nature, eq(nature.id, category.natureId))
      .where(and(eq(categoryBudget.bookId, bookId), eq(categoryBudget.year, year)))
      .orderBy(asc(category.position), asc(category.id)),
    tx
      .select({
        categoryId: subCategory.categoryId,
        sign: nature.sign,
        month: BUDGET_MONTH,
        actual: sql<string>`sum(${journalEntry.bookAmount})`,
        reconciled: sql<string>`coalesce(sum(${journalEntry.bookAmount}) filter (where ${journalEntry.reconciled}), 0)`,
        unplanned: sql<string>`coalesce(sum(${journalEntry.bookAmount}) filter (where ${journalEntry.plannedAmount} = 0), 0)`,
      })
      .from(journalEntry)
      .innerJoin(subCategory, eq(subCategory.id, journalEntry.subCategoryId))
      .innerJoin(category, eq(category.id, subCategory.categoryId))
      .innerJoin(nature, eq(nature.id, category.natureId))
      .where(inYear)
      .groupBy(subCategory.categoryId, nature.sign, BUDGET_MONTH),
    // One by one: each planned amount is converted at its own entry's rate.
    tx
      .select({
        categoryId: subCategory.categoryId,
        sign: nature.sign,
        month: BUDGET_MONTH,
        plannedAmount: journalEntry.plannedAmount,
        exchangeRate: journalEntry.exchangeRate,
        currency: bookAccount.currency,
      })
      .from(journalEntry)
      .innerJoin(subCategory, eq(subCategory.id, journalEntry.subCategoryId))
      .innerJoin(category, eq(category.id, subCategory.categoryId))
      .innerJoin(nature, eq(nature.id, category.natureId))
      .innerJoin(bookAccount, eq(bookAccount.id, journalEntry.accountId))
      .where(and(inYear, ne(journalEntry.plannedAmount, 0n))),
  ]);

  const journal = new Map<string, CategoryJournal>();
  const of = (categoryId: string) => {
    const found = journal.get(categoryId) ?? {
      actual: zeros(),
      reconciled: zeros(),
      unplanned: zeros(),
      planned: zeros(),
    };
    journal.set(categoryId, found);
    return found;
  };
  for (const row of totals) {
    const sign = BigInt(row.sign);
    const category = of(row.categoryId);
    category.actual[row.month - 1] = sign * BigInt(row.actual);
    category.reconciled[row.month - 1] = sign * BigInt(row.reconciled);
    category.unplanned[row.month - 1] = sign * BigInt(row.unplanned);
  }
  for (const row of plannedEntries) {
    const own = money(row.plannedAmount, row.currency);
    const inBook =
      row.currency === bookCurrency ? own : convert(own, row.exchangeRate, bookCurrency);
    const months = of(row.categoryId).planned;
    months[row.month - 1] = months[row.month - 1]! + BigInt(row.sign) * inBook.minor;
  }
  return { rows, journal };
}

/**
 * A budget line: the virtual entry that, at the end of a month, holds what the
 * month's grid amount still expects, on the budget's account. Reconciling it
 * lets that go and sets it to 0.
 */
export interface MonthEnd {
  budgetId: string;
  categoryId: string;
  accountId: string;
  year: number;
  month: number;
  /** The month's last day, "2026-11-30"; `month` is its place in the year, from the book's first month. */
  date: string;
  /** Currency of the account. */
  currency: string;
  /** Signed like an entry, in the account currency: 0 once reconciled. */
  amount: string;
  /** The same in the book currency. */
  bookAmount: string;
  /** The grid amount, signed like an entry, in the account currency. */
  plannedAmount: string;
  /** The same in the book currency. */
  plannedBookAmount: string;
  /** What remained before reconciling, in the book currency, with the nature's sign. */
  unused: string;
  /** What the unplanned entries used past the grid, in the book currency, with the nature's sign. */
  over: string;
  reconciled: boolean;
}

/**
 * The budget lines of a year: one for every month whose grid amount is not
 * zero, even used up or reconciled. A budget without an account has none.
 */
export async function monthEnds(
  tx: Tx,
  bookId: string,
  bookCurrency: string,
  year: number,
): Promise<MonthEnd[]> {
  const [{ rows, journal }, settled, accounts, start] = await Promise.all([
    loadYear(tx, bookId, bookCurrency, year),
    tx
      .select({ categoryId: budgetSettlement.categoryId, month: budgetSettlement.month })
      .from(budgetSettlement)
      .where(and(eq(budgetSettlement.bookId, bookId), eq(budgetSettlement.year, year))),
    tx
      .select({ id: bookAccount.id, currency: bookAccount.currency })
      .from(bookAccount)
      .where(eq(bookAccount.bookId, bookId)),
    yearStartOf(tx, bookId),
  ]);
  const currencyOf = new Map(accounts.map((a) => [a.id, a.currency]));
  const isSettled = new Set(settled.map((s) => `${s.categoryId}:${s.month}`));
  const lines: MonthEnd[] = [];
  for (const row of rows) {
    if (!row.accountId) continue;
    const currency = currencyOf.get(row.accountId);
    if (!currency) continue;
    const used = journal.get(row.categoryId)?.unplanned ?? zeros();
    const sign = BigInt(row.sign);
    row.months.forEach((budget, index) => {
      if (budget === 0n) return;
      const month = index + 1;
      const remaining = remainingBudget(budget, used[index]!);
      const reconciled = isSettled.has(`${row.categoryId}:${month}`);
      const inBook = money(reconciled ? 0n : sign * remaining, bookCurrency);
      const planned = money(sign * budget, bookCurrency);
      const own = (value: typeof inBook) => unconvert(value, row.exchangeRate ?? "1", currency);
      lines.push({
        budgetId: row.id,
        categoryId: row.categoryId,
        accountId: row.accountId!,
        year,
        month,
        date: yearMonthEnd(year, month, start),
        currency,
        amount: toDecimalString(own(inBook)),
        bookAmount: toDecimalString(inBook),
        plannedAmount: toDecimalString(own(planned)),
        plannedBookAmount: toDecimalString(planned),
        unused: toDecimalString(money(remaining, bookCurrency)),
        over: toDecimalString(money(overspentBudget(budget, used[index]!), bookCurrency)),
        reconciled,
      });
    });
  }
  return lines;
}
