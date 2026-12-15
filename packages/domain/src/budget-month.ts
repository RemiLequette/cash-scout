/**
 * The budget month of an entry. It is the month of its date, unless the entry is
 * shifted: then the month before for a date up to the 15th, and the month after
 * for a later one. Balances always follow the date.
 */

/** The last day of a month from which a shifted entry counts in the month before. */
export const SHIFT_BACK_UNTIL_DAY = 15;

/** The month an entry counts in for the budget, as "2026-11". */
export function budgetMonth(date: string, shifted: boolean): string {
  if (!shifted) return date.slice(0, 7);
  const step = Number(date.slice(8, 10)) <= SHIFT_BACK_UNTIL_DAY ? -1 : 1;
  const index = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 + step;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** The month an entry dated `date` counts in, when it is meant to stay in `kept`, if any. */
export function monthKept(date: string, kept: string | null): string {
  return budgetMonth(date, kept !== null && shiftToKeep(date, kept));
}

/**
 * Whether an entry dated `date` must be shifted to count in `month`. False when
 * the date is already in it, or when a shift cannot reach it.
 */
export function shiftToKeep(date: string, month: string): boolean {
  return date.slice(0, 7) !== month && budgetMonth(date, true) === month;
}

// ---------------------------------------------------------------------------
// The year of a book: 12 months from `start` (1 = January, the default), named
// after the calendar year it begins in. "2026" with a start of 7 is July 2026
// to June 2027. The months of a year are numbered 1 to 12 from its first.
// ---------------------------------------------------------------------------

/** The year an entry's month ("2026-03", or a date) belongs to. */
export function yearOf(month: string, start = 1): number {
  const calendar = Number(month.slice(0, 4));
  return Number(month.slice(5, 7)) < start ? calendar - 1 : calendar;
}

/** The place, 1 to 12, of a calendar month ("2026-03", or a date) in its year. */
export function positionOf(month: string, start = 1): number {
  return ((Number(month.slice(5, 7)) - start + 12) % 12) + 1;
}

/** The calendar month, as "2027-02", of the `position`th month (1 to 12) of a year. */
export function yearMonth(year: number, position: number, start = 1): string {
  const index = year * 12 + start - 1 + position - 1;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** The 12 calendar months of a year, in order. */
export function yearMonths(year: number, start = 1): string[] {
  return Array.from({ length: 12 }, (_, i) => yearMonth(year, i + 1, start));
}

/** The first and last days of a year, as "2026-07-01" and "2027-06-30". */
export function yearBounds(year: number, start = 1): { first: string; last: string } {
  const last = yearMonth(year, 12, start);
  const days = new Date(Date.UTC(Number(last.slice(0, 4)), Number(last.slice(5, 7)), 0));
  return { first: `${yearMonth(year, 1, start)}-01`, last: days.toISOString().slice(0, 10) };
}

/** The last day of the `position`th month of a year. */
export function yearMonthEnd(year: number, position: number, start = 1): string {
  const month = yearMonth(year, position, start);
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0))
    .toISOString()
    .slice(0, 10);
}
