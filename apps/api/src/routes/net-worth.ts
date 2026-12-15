import { zValidator } from "@hono/zod-validator";
import {
  MONTHS,
  balancesAt,
  convert,
  debtsAt,
  holdingValueAt,
  money,
  netWorthQuerySchema,
  parseAmount,
  periodEnd,
  toDecimalString,
  type MonthChange,
  type Period,
} from "@cash-scout/domain";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { withUser, type Db, type Tx } from "../db/client.js";
import { bookAccount, categoryBudget, holding, journalEntry, valuation } from "../db/schema.js";
import type { AppEnv } from "../http.js";
import { idOf, requireRole } from "./access.js";
import { monthEnds } from "./budget-months.js";
import { bookCurrencyOf } from "./journal.js";
import { eventsOf, loadLoans } from "./loans.js";

const MONTH = sql<number>`extract(month from ${journalEntry.date})::int`;
const YEAR = sql<number>`extract(year from ${journalEntry.date})::int`;

/** The rate of the last entry on or before the date, else of the first one after. */
export function rateAt(rates: readonly { date: string; rate: string }[], date: string): string {
  return (rates.findLast((r) => r.date <= date) ?? rates[0]!).rate;
}

/**
 * What a book owns and owes at the end of each period, in the book currency:
 * the months of `year`, or every year from the first holding an entry or a
 * valuation to the last, the current one included.
 */
async function netWorth(tx: Tx, bookId: string, today: string, year: number | undefined) {
  const bookCurrency = await bookCurrencyOf(tx, bookId);
  const text = (minor: bigint) => toDecimalString(money(minor, bookCurrency));

  const [accounts, changes, budgeted, holdings, values] = await Promise.all([
    tx
      .select({
        id: bookAccount.id,
        typeId: bookAccount.holdingTypeId,
        openingBookAmount: bookAccount.openingBookAmount,
      })
      .from(bookAccount)
      .where(eq(bookAccount.bookId, bookId)),
    tx
      .select({
        accountId: journalEntry.accountId,
        year: YEAR,
        month: MONTH,
        total: sql<string>`sum(${journalEntry.bookAmount})`,
      })
      .from(journalEntry)
      .where(eq(journalEntry.bookId, bookId))
      .groupBy(journalEntry.accountId, YEAR, MONTH),
    tx
      .selectDistinct({ year: categoryBudget.year })
      .from(categoryBudget)
      .where(
        and(
          eq(categoryBudget.bookId, bookId),
          sql`exists (select 1 from unnest(${categoryBudget.months}) as m where m <> 0)`,
        ),
      ),
    tx.select().from(holding).where(eq(holding.bookId, bookId)),
    tx.select().from(valuation).where(eq(valuation.bookId, bookId)),
  ]);

  const held = [
    Number(today.slice(0, 4)),
    ...changes.map((row) => row.year),
    ...budgeted.map((row) => row.year),
    ...values.map((value) => Number(value.date.slice(0, 4))),
  ];
  const first = Math.min(...held);
  const years = Array.from({ length: Math.max(...held) - first + 1 }, (_, i) => first + i);
  const periods: Period[] =
    year === undefined
      ? years.map((y) => ({ year: y, month: MONTHS }))
      : Array.from({ length: MONTHS }, (_, i) => ({ year, month: i + 1 }));
  const dates = periods.map(periodEnd);

  // The budget lines count in the balances, as in the year dashboard.
  const linesOf = new Map<string, MonthChange[]>();
  // The periods are calendar months: a year of the book can begin in the year
  // before, and its lines are put at their calendar month.
  const wanted = new Set(periods.flatMap((p) => [p.year, p.year - 1]));
  for (const budget of budgeted) {
    if (!wanted.has(budget.year)) continue;
    for (const line of await monthEnds(tx, bookId, bookCurrency, budget.year)) {
      const own = linesOf.get(line.accountId) ?? [];
      own.push({
        year: Number(line.date.slice(0, 4)),
        month: Number(line.date.slice(5, 7)),
        amount: parseAmount(line.bookAmount, bookCurrency).minor,
      });
      linesOf.set(line.accountId, own);
    }
  }

  const loans = await loadLoans(tx, bookId);
  // A loan in another currency is converted at the rates of its payment account.
  const foreign = loans.filter((loan) => loan.currency !== bookCurrency);
  const rates =
    foreign.length === 0
      ? []
      : await tx
          .select({
            accountId: journalEntry.accountId,
            date: journalEntry.date,
            rate: journalEntry.exchangeRate,
          })
          .from(journalEntry)
          .where(
            and(
              eq(journalEntry.bookId, bookId),
              inArray(
                journalEntry.accountId,
                foreign.map((loan) => loan.row.accountId),
              ),
            ),
          )
          .orderBy(asc(journalEntry.date), asc(journalEntry.createdAt), asc(journalEntry.id));

  const unconverted: string[] = [];
  const debts = loans.flatMap(({ row, events, currency }) => {
    let owed = debtsAt(row, eventsOf(events), dates);
    if (currency !== bookCurrency) {
      const own = rates.filter((rate) => rate.accountId === row.accountId);
      if (own.length === 0) {
        unconverted.push(row.name);
        return [];
      }
      owed = owed.map(
        (minor, i) => convert(money(minor, currency), rateAt(own, dates[i]!), bookCurrency).minor,
      );
    }
    return [{ id: row.id, name: row.name, amounts: owed.map(text) }];
  });

  return {
    bookCurrency,
    years,
    periods,
    accounts: accounts.map((account) => ({
      id: account.id,
      typeId: account.typeId,
      amounts: balancesAt(
        account.openingBookAmount,
        changes
          .filter((row) => row.accountId === account.id)
          .map((row) => ({ year: row.year, month: row.month, amount: BigInt(row.total) })),
        linesOf.get(account.id) ?? [],
        periods,
      ).map(text),
    })),
    holdings: holdings.map((one) => {
      const own = values
        .filter((value) => value.holdingId === one.id)
        .map((value) => ({ date: value.date, amount: value.value }));
      const acquisition =
        one.acquisitionDate !== null && one.acquisitionCost !== null
          ? { date: one.acquisitionDate, amount: one.acquisitionCost }
          : null;
      return {
        id: one.id,
        names: one.names,
        typeId: one.typeId,
        amounts: dates.map((date) => text(holdingValueAt(own, acquisition, date))),
      };
    }),
    loans: debts,
    /** Loans left out: in another currency, with no entry to take a rate from. */
    unconverted,
  };
}

/** The net worth of a book, mounted under /books/:bookId/net-worth. Members read. */
export function netWorthRoutes(db: Db) {
  return new Hono<AppEnv>().get("/", zValidator("query", netWorthQuerySchema), async (c) => {
    const me = c.var.user.id;
    const bookId = idOf(c.req.param("bookId"));
    const { year, today } = c.req.valid("query");
    const result = await withUser(db, me, async (tx) => {
      await requireRole(tx, bookId, me, "viewer");
      return netWorth(tx, bookId, today, year);
    });
    return c.json(result);
  });
}
