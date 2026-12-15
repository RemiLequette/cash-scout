import { SHIFT_BACK_UNTIL_DAY } from "@cash-scout/domain";
import { sql, type SQL } from "drizzle-orm";
import { book, journalEntry } from "./schema.js";

/**
 * A date inside the budget month of an entry: its own date, or when shifted the
 * same day one month before or after. The SQL side of `budgetMonth`.
 */
export const BUDGET_DATE = sql`(case
  when not ${journalEntry.monthShifted} then ${journalEntry.date}
  when extract(day from ${journalEntry.date}) <= ${sql.raw(String(SHIFT_BACK_UNTIL_DAY))}
    then (${journalEntry.date} - interval '1 month')::date
  else (${journalEntry.date} + interval '1 month')::date
end)`;

/** The first month of the entry's book's year (1 = January). */
const YEAR_START = sql`(select ${book.yearStartMonth} from ${book} where ${book.id} = ${journalEntry.bookId})`;

/** The place, 1 to 12, of a calendar month in the book's year. */
const placeIn = (month: SQL) => sql`(((${month} - ${YEAR_START} + 12) % 12) + 1)`;

/** The book's year a calendar date falls in, named after the calendar year it begins in. */
const yearIn = (date: SQL) =>
  sql`(extract(year from ${date})::int - (case when extract(month from ${date}) < ${YEAR_START} then 1 else 0 end))`;

/** The place in the book's year, 1 to 12, of the entry's budget month. */
export const BUDGET_MONTH = sql<number>`${placeIn(sql`extract(month from ${BUDGET_DATE})`)}::int`;

/** The book's year of the entry's budget month. */
export const BUDGET_YEAR = sql<number>`${yearIn(BUDGET_DATE)}::int`;

export const inBudgetYear = (year: number) => sql`${yearIn(BUDGET_DATE)} = ${year}`;

/** The place in the book's year of the entry's own date, balances following the date. */
export const DATE_MONTH = sql<number>`${placeIn(sql`extract(month from ${journalEntry.date})`)}::int`;

/** The book's year of the entry's own date. */
export const DATE_YEAR = sql<number>`${yearIn(sql`${journalEntry.date}`)}::int`;

export const inDateYear = (year: number) => sql`${yearIn(sql`${journalEntry.date}`)} = ${year}`;
