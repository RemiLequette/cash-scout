import {
  budgetMonth,
  convert,
  holdingPerformance,
  holdingYears,
  loanCostsOf,
  loanSchedule,
  money,
  noLoanCosts,
  toDecimalString,
  type HoldingYear,
  type LoanCosts,
  type LoanLine,
  type PeriodReturn,
} from "@cash-scout/domain";
import { asc, eq, sql } from "drizzle-orm";
import type { Tx } from "../db/client.js";
import {
  allocation,
  allocationHolding,
  allocationShare,
  holding,
  holdingCategory,
  journalEntry,
  subCategory,
  valuation,
} from "../db/schema.js";
import { bookCurrencyOf } from "./journal.js";
import { eventsOf, loadLoans } from "./loans.js";
import { rateAt } from "./net-worth.js";

interface FinancingLoan {
  id: string;
  capitalSubCategoryId: string;
  interestSubCategoryId: string;
  insuranceSubCategoryId: string | null;
  penaltySubCategoryId: string | null;
}

/**
 * Tells the entries of the loans that finance a holding. Their schedules give
 * what they cost and repay, so these entries are no flows of the holding, even
 * in one of its categories: they are not counted twice, and repaying a loan
 * puts nothing more into what is valued as a whole.
 */
export function loanEntryOf(financing: readonly FinancingLoan[]) {
  const ids = new Set(financing.map((l) => l.id));
  const parts = new Set(
    financing.flatMap((l) => [
      l.capitalSubCategoryId,
      l.interestSubCategoryId,
      l.insuranceSubCategoryId,
      l.penaltySubCategoryId,
    ]),
  );
  return (entry: { loanId: string | null; subCategoryId: string }) =>
    (entry.loanId !== null && ids.has(entry.loanId)) || parts.has(entry.subCategoryId);
}

/**
 * What each holding of a book returned, as known at `today`: between its
 * valuations, and year by year with its share of the shared categories (see
 * docs/wealth.md). Computed on demand, never stored.
 */
export async function returnsOf(tx: Tx, bookId: string, today: string) {
  const bookCurrency = await bookCurrencyOf(tx, bookId);
  const text = (minor: bigint) => toDecimalString(money(minor, bookCurrency));

  const holdings = await tx.select().from(holding).where(eq(holding.bookId, bookId));
  const links = await tx.select().from(holdingCategory).where(eq(holdingCategory.bookId, bookId));
  const values = await tx
    .select()
    .from(valuation)
    .where(eq(valuation.bookId, bookId))
    .orderBy(asc(valuation.date));
  const allocations = await tx.select().from(allocation).where(eq(allocation.bookId, bookId));
  const members = await tx
    .select()
    .from(allocationHolding)
    .where(eq(allocationHolding.bookId, bookId));
  const percents = await tx
    .select()
    .from(allocationShare)
    .where(eq(allocationShare.bookId, bookId));

  // The entries of the categories a holding owns or shares, up to today.
  const entries = (
    await tx
      .select({
        date: journalEntry.date,
        shifted: journalEntry.monthShifted,
        amount: journalEntry.bookAmount,
        loanId: journalEntry.loanId,
        subCategoryId: journalEntry.subCategoryId,
        categoryId: subCategory.categoryId,
      })
      .from(journalEntry)
      .innerJoin(subCategory, eq(subCategory.id, journalEntry.subCategoryId))
      .where(
        sql`${journalEntry.bookId} = ${bookId} and ${subCategory.categoryId} in (
          select category_id from holding_category where book_id = ${bookId}
          union select category_id from allocation where book_id = ${bookId})`,
      )
  )
    .filter((e) => e.date <= today)
    // A year is the budget's, as in the year dashboard.
    .map((e) => ({ ...e, year: Number(budgetMonth(e.date, e.shifted).slice(0, 4)) }));

  // What each loan costs and repays, in the book currency.
  const loans = (await loadLoans(tx, bookId)).filter((l) => l.row.holdingId !== null);
  const unconverted: string[] = [];
  const schedules: {
    row: (typeof loans)[number]["row"];
    lines: LoanLine[];
    toBook: ((amount: bigint, date: string) => bigint) | undefined;
  }[] = [];
  for (const { row, events, currency } of loans) {
    let toBook: ((amount: bigint, date: string) => bigint) | undefined;
    if (currency !== bookCurrency) {
      // At the rates of the payment account's entries, as in the net worth.
      const rates = await tx
        .select({ date: journalEntry.date, rate: journalEntry.exchangeRate })
        .from(journalEntry)
        .where(
          sql`${journalEntry.bookId} = ${bookId} and ${journalEntry.accountId} = ${row.accountId}`,
        )
        .orderBy(asc(journalEntry.date), asc(journalEntry.createdAt), asc(journalEntry.id));
      if (rates.length === 0) {
        unconverted.push(row.name);
        continue;
      }
      toBook = (amount, date) =>
        convert(money(amount, currency), rateAt(rates, date), bookCurrency).minor;
    }
    schedules.push({ row, lines: loanSchedule(row, eventsOf(events)), toBook });
  }

  const loanCosts = (holdingId: string) => (year: number) => {
    const total: LoanCosts = { ...noLoanCosts };
    for (const { row, lines, toBook } of schedules) {
      if (row.holdingId !== holdingId) continue;
      const costs = loanCostsOf(lines, year, today, toBook);
      for (const key of ["interest", "insurance", "penalty", "repaid"] as const) {
        total[key] += costs[key];
      }
    }
    return total;
  };

  const input = holdings.map((one) => {
    const own = links.filter((link) => link.holdingId === one.id);
    const of = (role: "capital" | "income") =>
      new Set(own.filter((link) => link.role === role).map((link) => link.categoryId));
    const income = of("income");
    const capital = of("capital");
    // What the loans' schedules already give is not counted again from the journal.
    const ofLoan = loanEntryOf(loans.filter((l) => l.row.holdingId === one.id).map((l) => l.row));
    return {
      row: one,
      showsYears: income.size > 0,
      capitalFlows: entries.filter((e) => capital.has(e.categoryId) && !ofLoan(e)),
      incomeEntries: entries.filter((e) => income.has(e.categoryId) && !ofLoan(e)),
      ownEntries: entries.filter((e) => income.has(e.categoryId) || capital.has(e.categoryId)),
      valuations: values
        .filter((value) => value.holdingId === one.id)
        .map((value) => ({ date: value.date, amount: value.value })),
    };
  });

  // The years of each yearly table: from its first entry to the current year, or
  // for an archived holding to the last one with an entry or a value.
  const currentYear = Number(today.slice(0, 4));
  const spans = new Map(
    input.map(({ row, ownEntries, valuations }) => {
      const years = ownEntries.map((e) => e.year).filter((y) => y <= currentYear);
      if (years.length === 0) return [row.id, null] as const;
      const last =
        row.archivedAt === null
          ? currentYear
          : Math.max(...years, ...valuations.map((v) => Number(v.date.slice(0, 4))));
      return [row.id, { first: Math.min(...years), last: Math.min(last, currentYear) }] as const;
    }),
  );
  const firsts = [...spans.values()].flatMap((span) => (span ? [span.first] : []));
  const first = firsts.length > 0 ? Math.min(...firsts) : currentYear;
  const allYears = Array.from({ length: currentYear - first + 1 }, (_, i) => first + i);

  const yearly = holdingYears(
    {
      holdings: input.map(({ row, incomeEntries }) => ({
        id: row.id,
        entries: incomeEntries,
        loans: loanCosts(row.id),
      })),
      allocations: allocations.map((one) => {
        const amounts = new Map<number, bigint>();
        for (const e of entries) {
          if (e.categoryId !== one.categoryId) continue;
          amounts.set(e.year, (amounts.get(e.year) ?? 0n) + e.amount);
        }
        const ofOne = percents.filter((p) => p.allocationId === one.id);
        return {
          categoryId: one.categoryId,
          holdingIds: members.filter((m) => m.allocationId === one.id).map((m) => m.holdingId),
          amounts,
          years: [...new Set(ofOne.map((p) => p.year))].map((year) => ({
            year,
            shares: ofOne.filter((p) => p.year === year),
          })),
        };
      }),
    },
    allYears,
  );

  const outPeriod = (period: PeriodReturn) => ({
    from: period.from,
    to: period.to,
    opening: period.opening === null ? null : text(period.opening),
    closing: text(period.closing),
    capital: text(period.capital),
    gain: text(period.gain),
    rate: period.rate,
  });
  const outAmounts = (list: { categoryId: string; amount: bigint }[]) =>
    list.map(({ categoryId, amount }) => ({ categoryId, amount: text(amount) }));
  const outYear = (year: HoldingYear) => ({
    year: year.year,
    categories: outAmounts(year.categories),
    shared: outAmounts(year.shared),
    interest: text(year.interest),
    insurance: text(year.insurance),
    penalty: text(year.penalty),
    result: text(year.result),
    repaid: text(year.repaid),
    cash: text(year.cash),
  });

  return {
    holdings: input.map(({ row, showsYears, capitalFlows, valuations }) => {
      const acquisition =
        row.acquisitionDate !== null && row.acquisitionCost !== null
          ? { date: row.acquisitionDate, amount: row.acquisitionCost }
          : null;
      const performance = holdingPerformance(
        { acquisition, flows: capitalFlows, valuations },
        today,
      );
      const span = showsYears ? spans.get(row.id) : null;
      return {
        id: row.id,
        total: performance.total ? outPeriod(performance.total) : null,
        periods: performance.years.map((p) => ({ year: p.year, ...outPeriod(p) })),
        years: span
          ? yearly
              .get(row.id)!
              .filter((y) => y.year >= span.first && y.year <= span.last)
              .map(outYear)
          : [],
      };
    }),
    /** Loans left out: in another currency, with no entry to take a rate from. */
    unconverted,
  };
}
