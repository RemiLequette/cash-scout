import {
  budgetMonth,
  convert,
  debtsAt,
  fullPerformance,
  holdingPerformance,
  holdingYears,
  loanSchedule,
  money,
  startingValuation,
  capitalMovements,
  toDecimalString,
  type HoldingYear,
  type PeriodReturn,
} from "@cash-scout/domain";
import { asc, eq, sql } from "drizzle-orm";
import type { Tx } from "../db/client.js";
import {
  allocation,
  allocationHolding,
  allocationShare,
  holding,
  holdingSubCategory,
  journalEntry,
  subCategory,
  valuation,
} from "../db/schema.js";
import { bookCurrencyOf } from "./journal.js";
import { eventsOf, loadLoans } from "./loans.js";
import { rateAt } from "./net-worth.js";

/** The years ahead given for a sale, the current one first. */
const outlookYears = 21;

const acquisitionOf = (row: typeof holding.$inferSelect) =>
  row.acquisitionDate !== null && row.acquisitionCost !== null
    ? { date: row.acquisitionDate, amount: row.acquisitionCost }
    : null;

/**
 * What each holding of a book returned, as known at `today`: between its
 * valuations, and year by year with its share of the shared categories (see
 * docs/wealth.md). Computed on demand, never stored.
 */
export async function returnsOf(tx: Tx, bookId: string, today: string) {
  const bookCurrency = await bookCurrencyOf(tx, bookId);
  const text = (minor: bigint) => toDecimalString(money(minor, bookCurrency));

  const holdings = await tx.select().from(holding).where(eq(holding.bookId, bookId));
  const links = await tx
    .select()
    .from(holdingSubCategory)
    .where(eq(holdingSubCategory.bookId, bookId));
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

  // The entries of the sub-categories a holding owns and of the categories it shares.
  const all = (
    await tx
      .select({
        date: journalEntry.date,
        shifted: journalEntry.monthShifted,
        amount: journalEntry.bookAmount,
        subCategoryId: journalEntry.subCategoryId,
        categoryId: subCategory.categoryId,
      })
      .from(journalEntry)
      .innerJoin(subCategory, eq(subCategory.id, journalEntry.subCategoryId))
      .where(
        sql`${journalEntry.bookId} = ${bookId} and (
          ${journalEntry.subCategoryId} in (
            select sub_category_id from holding_sub_category where book_id = ${bookId})
          or ${subCategory.categoryId} in (
            select category_id from allocation where book_id = ${bookId}))`,
      )
  )
    // A year is the budget's, as in the year dashboard.
    .map((e) => ({ ...e, year: Number(budgetMonth(e.date, e.shifted).slice(0, 4)) }));
  const entries = all.filter((e) => e.date <= today);
  const planned = all.filter((e) => e.date > today);

  // What each loan leaves to repay, in the book currency.
  const loans = (await loadLoans(tx, bookId)).filter((l) => l.row.holdingId !== null);
  const unconverted: string[] = [];
  const debts: {
    row: (typeof loans)[number]["row"];
    events: ReturnType<typeof eventsOf>;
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
    debts.push({ row, events: eventsOf(events), toBook });
  }

  const input = holdings.map((one) => {
    const own = links.filter((link) => link.holdingId === one.id);
    const of = (role: "capital" | "income") =>
      new Set(own.filter((link) => link.role === role).map((link) => link.subCategoryId));
    const income = of("income");
    const capital = of("capital");
    return {
      row: one,
      financed: loans.some((l) => l.row.holdingId === one.id),
      capitalFlows: entries.filter((e) => capital.has(e.subCategoryId)),
      incomeEntries: entries.filter((e) => income.has(e.subCategoryId)),
      valuations: values
        .filter((value) => value.holdingId === one.id)
        .map((value) => ({ date: value.date, amount: value.value })),
    };
  });

  // The years of each yearly table: from its first entry to the current year, or
  // for an archived holding to the last one with an entry or a value.
  const currentYear = Number(today.slice(0, 4));
  const spans = new Map(
    input.map(({ row, capitalFlows, incomeEntries, valuations }) => {
      const years = [...capitalFlows, ...incomeEntries]
        .map((e) => e.year)
        .filter((y) => y <= currentYear);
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

  const allocationsOf = (from: typeof entries) =>
    allocations.map((one) => {
      const amounts = new Map<number, bigint>();
      for (const e of from) {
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
    });
  const yearly = holdingYears(
    {
      holdings: input.map(({ row, capitalFlows, incomeEntries }) => ({
        id: row.id,
        capital: capitalFlows,
        income: incomeEntries,
        acquisition: acquisitionOf(row),
      })),
      allocations: allocationsOf(entries),
    },
    allYears,
  );

  // The planned entries of the years ahead, shared as the past ones are.
  const ahead = Array.from({ length: outlookYears }, (_, i) => currentYear + i);
  const plannedYearly = holdingYears(
    {
      holdings: input.map(({ row }) => ({
        id: row.id,
        capital: [],
        income: planned.filter((e) =>
          links.some(
            (l) =>
              l.holdingId === row.id && l.role === "income" && l.subCategoryId === e.subCategoryId,
          ),
        ),
        acquisition: null,
      })),
      allocations: allocationsOf(planned),
    },
    ahead,
  );

  /**
   * Each year ahead: what is planned, what the loans take and what they leave.
   * Null with a loan that has no exchange rate.
   */
  const outlookOf = (holdingId: string) => {
    if (loans.some((l) => l.row.holdingId === holdingId && unconverted.includes(l.row.name))) {
      return null;
    }
    const own = debts.filter((debt) => debt.row.holdingId === holdingId);
    const ends = ahead.map((year) => `${year}-12-31`);
    const lines = own.flatMap(({ row, events, toBook }) =>
      loanSchedule(row, events)
        .filter((line) => line.date > today)
        .map((line) => {
          const paid = line.total + (line.insuranceSeparate ? line.insurance : 0n) + line.penalty;
          return { date: line.date, amount: toBook ? toBook(paid, line.date) : paid };
        }),
    );
    const left = own.map(({ row, events, toBook }) =>
      debtsAt(row, events, ends).map((amount, i) => (toBook ? toBook(amount, ends[i]!) : amount)),
    );
    return plannedYearly.get(holdingId)!.map((y, i) => ({
      year: y.year,
      categories: outSubAmounts(y.categories),
      shared: text(y.shared.reduce((sum, c) => sum + c.amount, 0n)),
      payments: text(
        lines
          .filter((line) => line.date.startsWith(`${y.year}-`))
          .reduce((sum, line) => sum + line.amount, 0n),
      ),
      debt: text(left.reduce((sum, amounts) => sum + amounts[i]!, 0n)),
    }));
  };

  type One = (typeof input)[number];
  /**
   * The values less what the loans leave to repay, on the valuation dates; null
   * without a loan, or with one that has no exchange rate.
   */
  const netOf = ({ row, financed, valuations }: One) => {
    const missing = loans.some(
      (l) => l.row.holdingId === row.id && unconverted.includes(l.row.name),
    );
    if (!financed || missing) return null;
    const dates = valuations.map((v) => v.date);
    const owed = debts
      .filter((debt) => debt.row.holdingId === row.id)
      .map(({ row: loan, events, toBook }) =>
        debtsAt(loan, events, dates).map((left, i) => (toBook ? toBook(left, dates[i]!) : left)),
      );
    return valuations.map((v, i) => ({
      date: v.date,
      amount: owed.reduce((value, left) => value - left[i]!, v.amount),
    }));
  };

  /**
   * With everything counted, for a holding with income and costs or loans: one's
   * own money against its values less what is left to repay. `capitalOnly`
   * leaves the income and costs out: the gain is then the rise of what is owned.
   */
  const fullOf = (one: One) => {
    const { row, financed, incomeEntries, capitalFlows, valuations } = one;
    const values = financed ? netOf(one) : valuations;
    const dated = financed ? [...capitalFlows, ...incomeEntries] : incomeEntries;
    if (!values || dated.length === 0) return null;
    const acquisition = acquisitionOf(row);
    const flows = capitalFlows.filter((f) => f.date <= today);
    const first = valuations.find((v) => v.date <= today) ?? null;

    const capitalOnly = capitalMovements(acquisition, flows, first);
    const began = capitalOnly[0]?.date ?? null;
    const movements = [...capitalOnly];
    // Money coming back to the accounts is money taken out.
    movements.push(...incomeEntries.map((e) => ({ date: e.date, amount: -e.amount })));
    // A share of a shared category, on the day of its last entry of the year.
    for (const year of yearly.get(row.id)!) {
      for (const share of year.shared) {
        const date = entries
          .filter((e) => e.categoryId === share.categoryId && e.year === year.year)
          .map((e) => e.date)
          .sort()
          .at(-1);
        if (date) movements.push({ date, amount: -share.amount });
      }
    }

    const start = startingValuation(acquisition, flows, first)?.date ?? null;
    const coveredFrom = `${Math.min(...dated.map((e) => e.year)) - 1}-12-31`;
    movements.sort((a, b) => a.date.localeCompare(b.date));
    const input = { values, start, began, coveredFrom };
    return {
      values,
      movements,
      coveredFrom,
      rises: fullPerformance({ ...input, movements: capitalOnly }, today).years,
      ...fullPerformance({ ...input, movements }, today),
    };
  };

  const outDated = (list: { date: string; amount: bigint }[]) =>
    list.map(({ date, amount }) => ({ date, amount: text(amount) }));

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
  const outSubAmounts = (list: { subCategoryId: string; amount: bigint }[]) =>
    list.map(({ subCategoryId, amount }) => ({ subCategoryId, amount: text(amount) }));
  /** A year's flows, and what the holding was worth at its last valuation of it. */
  const outYear = (
    year: HoldingYear,
    valuations: { date: string; amount: bigint }[],
    net: { date: string; amount: bigint }[] | null,
    gain: bigint | null,
  ) => {
    const last = valuations.findLast((v) => v.date <= today && v.date.startsWith(`${year.year}-`));
    const owned = last && net ? net.find((v) => v.date === last.date)!.amount : null;
    return {
      year: year.year,
      capital: outSubAmounts(year.capital),
      categories: outSubAmounts(year.categories),
      shared: outAmounts(year.shared),
      acquisition: text(year.acquisition),
      result: text(year.result),
      effort: text(year.effort),
      value: last ? text(last.amount) : null,
      debt: last && owned !== null ? text(owned - last.amount) : null,
      net: owned !== null ? text(owned) : null,
      gain: gain === null ? null : text(gain),
    };
  };

  return {
    holdings: input.map((one) => {
      const { row, financed, capitalFlows, valuations } = one;
      // A financed holding is only measured with what is left to repay.
      const performance = financed
        ? { total: null, years: [] }
        : holdingPerformance(
            { acquisition: acquisitionOf(row), flows: capitalFlows, valuations },
            today,
          );
      const full = fullOf(one);
      const net = netOf(one);
      const rises = financed ? (full?.rises ?? []) : (full?.rises ?? performance.years);
      const span = spans.get(row.id);
      const own = loans.filter((l) => l.row.holdingId === row.id);
      const owed = debts
        .filter((debt) => debt.row.holdingId === row.id)
        .reduce((sum, { row: loan, events, toBook }) => {
          const left = debtsAt(loan, events, [today])[0]!;
          return sum + (toBook ? toBook(left, today) : left);
        }, 0n);
      return {
        id: row.id,
        /** What is left to repay today; null with a loan that has no exchange rate. */
        debt: own.some((l) => unconverted.includes(l.row.name)) ? null : text(owed),
        outlook: outlookOf(row.id),
        total: performance.total ? outPeriod(performance.total) : null,
        periods: performance.years.map((p) => ({ year: p.year, ...outPeriod(p) })),
        /** What is owned of a financed holding, on its valuation dates. */
        net: net ? outDated(net) : null,
        /** With everything counted; null without income, costs or loans. */
        full: full
          ? {
              total: full.total ? outPeriod(full.total) : null,
              periods: full.years.map((p) => ({ year: p.year, ...outPeriod(p) })),
              /** To measure between two values chosen: those the journal covers. */
              values: outDated(full.values.filter((v) => v.date >= full.coveredFrom)),
              movements: outDated(full.movements),
            }
          : null,
        years: span
          ? yearly
              .get(row.id)!
              .filter((y) => y.year >= span.first && y.year <= span.last)
              .map((y) =>
                outYear(y, valuations, net, rises.find((p) => p.year === y.year)?.gain ?? null),
              )
          : [],
      };
    }),
    /** Loans left out: in another currency, with no entry to take a rate from. */
    unconverted,
  };
}
