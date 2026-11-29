/**
 * Returns of the holdings (see docs/wealth.md): what each one gained between two
 * valuations, at what yearly rate, and what it brought and cost each year, the
 * shared categories allocated among their holdings. Everything is computed from
 * the journal, the loans' schedules and the valuations, never stored. Amounts
 * are minor units of the book currency.
 */
import { z } from "zod";
import { shareUnits, type DatedAmount } from "./holding.js";
import { daysBetween, entryDateSchema } from "./journal.js";
import { addMonths, type LoanLine } from "./loan.js";

/** The day the returns are computed at: what is dated later does not count yet. */
export const returnsQuerySchema = z.object({ today: entryDateSchema });

// ---------------------------------------------------------------------------
// The rate of return
// ---------------------------------------------------------------------------

/** The rates tried to find where the net present value changes sign. */
const RATES = [
  -0.9999, -0.99, -0.95, -0.9, -0.8, -0.65, -0.5, -0.35, -0.25, -0.15, -0.1, -0.05, 0, 0.02, 0.05,
  0.08, 0.12, 0.18, 0.25, 0.35, 0.5, 0.75, 1, 1.5, 2, 3, 5, 10, 25, 100,
];

/**
 * The yearly internal rate of return of dated flows, in percent: negative
 * amounts are paid in, positive ones received. Years of 365 days, as the
 * spreadsheets' XIRR. Null when there is none to give: flows of one sign, all
 * on one day, or no rate between -99.99 % and 10 000 % that fits. When several
 * rates fit, the one nearest zero.
 */
export function xirr(flows: readonly DatedAmount[]): number | null {
  const kept = flows.filter((flow) => flow.amount !== 0n);
  if (!kept.some((f) => f.amount > 0n) || !kept.some((f) => f.amount < 0n)) return null;
  const first = kept.reduce((min, f) => (f.date < min ? f.date : min), kept[0]!.date);
  const dated = kept.map((f) => ({
    years: daysBetween(first, f.date) / 365,
    amount: Number(f.amount),
  }));
  if (dated.every((f) => f.years === 0)) return null;
  const value = (rate: number) =>
    dated.reduce((sum, f) => sum + f.amount * (1 + rate) ** -f.years, 0);

  const brackets: [number, number][] = [];
  for (let i = 0; i + 1 < RATES.length; i++) {
    const low = value(RATES[i]!);
    const high = value(RATES[i + 1]!);
    if (low === 0) brackets.push([RATES[i]!, RATES[i]!]);
    else if (low * high < 0) brackets.push([RATES[i]!, RATES[i + 1]!]);
  }
  const nearest = brackets.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]))[0];
  if (!nearest) return null;
  let [low, high] = nearest;
  const lowSign = Math.sign(value(low));
  for (let step = 0; step < 100 && low < high; step++) {
    const middle = (low + high) / 2;
    if (Math.sign(value(middle)) === lowSign) low = middle;
    else high = middle;
  }
  return ((low + high) / 2) * 100;
}

// ---------------------------------------------------------------------------
// Capital and periods between valuations
// ---------------------------------------------------------------------------

/**
 * The movements of the capital of a holding, what goes in positive, by date.
 * `flows` are the journal amounts of its capital categories, as entered: money
 * leaving the accounts goes in. The acquisition counts as capital in; without
 * one, a first valuation older than every flow does, the holding being older
 * than the journal.
 */
export function capitalMovements(
  acquisition: DatedAmount | null,
  flows: readonly DatedAmount[],
  firstValuation: DatedAmount | null,
): DatedAmount[] {
  const movements = flows.map(({ date, amount }) => ({ date, amount: -amount }));
  if (acquisition) {
    movements.push(acquisition);
  } else if (startingValuation(acquisition, flows, firstValuation)) {
    movements.push(firstValuation!);
  }
  return movements.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The valuation a holding starts from, when it has no acquisition and its first
 * valuation is older than every capital flow: it counts as its first capital in.
 */
export function startingValuation(
  acquisition: DatedAmount | null,
  flows: readonly DatedAmount[],
  firstValuation: DatedAmount | null,
): DatedAmount | null {
  if (acquisition || !firstValuation) return null;
  return flows.every((flow) => flow.date > firstValuation.date) ? firstValuation : null;
}

export interface PeriodReturn {
  /** The date of the opening value, or of the first capital in. */
  from: string;
  /** The date of the closing value. */
  to: string;
  /** The value at the start; null when the period starts with the holding. */
  opening: bigint | null;
  closing: bigint;
  /** What was put in, less what was taken out. */
  capital: bigint;
  /** Closing value less opening value less the capital put in. */
  gain: bigint;
  /** Yearly internal rate of return, in percent; null when there is none. */
  rate: number | null;
}

/**
 * What a holding returned between two valuations: `opening` null counts from
 * the start of the holding, with all its capital. A value includes the capital
 * movements of its day. Null when there is nothing to measure.
 */
export function periodReturn(
  opening: DatedAmount | null,
  closing: DatedAmount,
  movements: readonly DatedAmount[],
): PeriodReturn | null {
  const within = movements.filter(
    (m) => (!opening || m.date > opening.date) && m.date <= closing.date,
  );
  const from = opening?.date ?? within.map((m) => m.date).sort()[0];
  if (from === undefined || (opening && closing.date <= opening.date)) return null;
  const capital = within.reduce((sum, m) => sum + m.amount, 0n);
  const start = opening?.amount ?? 0n;
  return {
    from,
    to: closing.date,
    opening: opening ? opening.amount : null,
    closing: closing.amount,
    capital,
    gain: closing.amount - start - capital,
    rate: xirr([
      { date: from, amount: -start },
      ...within.map((m) => ({ date: m.date, amount: -m.amount })),
      closing,
    ]),
  };
}

export interface HoldingPerformance {
  /** Since the start of the holding, to its last valuation. */
  total: PeriodReturn | null;
  /** By year with a valuation: from the last value before it to its last one. */
  years: (PeriodReturn & { year: number })[];
}

export interface HoldingCapital {
  acquisition: DatedAmount | null;
  /** The journal amounts of its capital categories, as entered. */
  flows: readonly DatedAmount[];
  valuations: readonly DatedAmount[];
}

/** The periods of values already in order: since `origin`, and year by year. */
function performance(
  values: readonly DatedAmount[],
  movements: readonly DatedAmount[],
  origin: DatedAmount | null,
): HoldingPerformance {
  const last = values.at(-1);
  const total = last ? periodReturn(origin, last, movements) : null;
  const years: HoldingPerformance["years"] = [];
  for (const year of [...new Set(values.map((v) => Number(v.date.slice(0, 4))))]) {
    const closing = values.findLast((v) => v.date.startsWith(`${year}-`))!;
    const before = values.findLast((v) => v.date < `${year}-01-01`) ?? origin;
    // A holding that starts and closes on the same value has nothing to measure.
    const found = periodReturn(before, closing, movements);
    if (found) years.push({ ...found, year });
  }
  return { total, years };
}

const byDate = (a: DatedAmount, b: DatedAmount) => a.date.localeCompare(b.date);

/** The performance of a holding as known at `today`, from its capital and values. */
export function holdingPerformance(
  { acquisition, flows, valuations }: HoldingCapital,
  today: string,
): HoldingPerformance {
  const values = valuations.filter((v) => v.date <= today).sort(byDate);
  const capitalFlows = flows.filter((f) => f.date <= today);
  const first = values[0] ?? null;
  return performance(
    values,
    capitalMovements(acquisition, capitalFlows, first),
    startingValuation(acquisition, capitalFlows, first),
  );
}

// ---------------------------------------------------------------------------
// All included: one's own money, with the income, the costs and the loans
// ---------------------------------------------------------------------------

/**
 * What a loan moves of one's own money, up to `today`: what it lends is money
 * one did not put in (negative), what is paid to it is money put in. A buy-back
 * counts as paid, which the loan that replaces it offsets by what it lends.
 * `convert` brings an amount of a day to the book currency.
 */
export function loanMovements(
  loan: { amount: bigint; start: string },
  lines: readonly LoanLine[],
  today: string,
  convert: (amount: bigint, date: string) => bigint = (amount) => amount,
): DatedAmount[] {
  const drawn = lines.filter((line) => line.kind === "drawdown");
  // Without drawdowns, lent a month before the first payment, as the debt is owed.
  const movements: DatedAmount[] = (
    drawn.length > 0
      ? drawn.map((line) => ({ date: line.date, amount: line.capital }))
      : [{ date: addMonths(loan.start, -1), amount: loan.amount }]
  ).map(({ date, amount }) => ({ date, amount: -amount }));
  for (const line of lines) {
    if (line.kind === "drawdown") continue;
    let paid = line.penalty;
    if (line.kind === "payment") {
      if (line.total > 0n || line.insuranceSeparate) {
        paid += line.capital + line.interest + line.insurance;
      }
    } else if (line.kind === "repayment" || line.kind === "buyback") {
      paid += line.capital;
    }
    if (paid !== 0n) movements.push({ date: line.date, amount: paid });
  }
  return movements
    .filter((m) => m.date <= today)
    .map(({ date, amount }) => ({ date, amount: convert(amount, date) }))
    .sort(byDate);
}

export interface FullInput {
  /** The values less what is left to repay on the loans, on the valuation dates. */
  values: readonly DatedAmount[];
  /** One's own money, what goes in positive: capital, loans, income and costs. */
  movements: readonly DatedAmount[];
  /** The date of the valuation the holding starts from, if it starts from one. */
  start: string | null;
  /** The date of its acquisition or first capital, when it does not start from a value. */
  began: string | null;
  /** The day the journal's income and costs are known from. */
  coveredFrom: string;
}

/**
 * The performance with everything counted. A holding older than the journal's
 * income and costs is measured from its first value they cover: before that,
 * what it brought is unknown.
 */
export function fullPerformance(
  { values, movements, start, began, coveredFrom }: FullInput,
  today: string,
): HoldingPerformance {
  const known = movements.filter((m) => m.date <= today).sort(byDate);
  const covered = values.filter((v) => v.date >= coveredFrom && v.date <= today).sort(byDate);
  // What a loan lent a little before the holding began comes with it.
  const fromStart = start === null && began !== null && began >= coveredFrom;
  const origin = fromStart ? null : (covered[0] ?? null);
  if (!fromStart && !origin) return { total: null, years: [] };
  return performance(covered, known, origin);
}

// ---------------------------------------------------------------------------
// Allocated categories
// ---------------------------------------------------------------------------

export interface AllocationKey {
  holdingId: string;
  /** The holding's net result of the year, before the shared categories. */
  result: bigint;
}

/**
 * The share of each holding in what a shared category amounts to in a year: by
 * the percentages entered for the year, or in proportion to the holdings' net
 * results, a holding in deficit taking a negative share. When the results add up
 * to nothing or less, the holdings with a positive one share it, and with none
 * of those, all share it equally. The shares add up to the amount exactly.
 */
export function allocateAmount(
  amount: bigint,
  holdings: readonly AllocationKey[],
  percents?: readonly { holdingId: string; percent: string }[] | null,
): Map<string, bigint> {
  const sum = (list: readonly bigint[]) => list.reduce((a, b) => a + b, 0n);
  let weights: bigint[];
  if (percents) {
    const entered = new Map(percents.map((p) => [p.holdingId, BigInt(shareUnits(p.percent))]));
    weights = holdings.map((h) => entered.get(h.holdingId) ?? 0n);
  } else {
    weights = holdings.map((h) => h.result);
    if (sum(weights) <= 0n) weights = weights.map((w) => (w > 0n ? w : 0n));
  }
  if (sum(weights) <= 0n) weights = holdings.map(() => 1n);
  const total = sum(weights);
  const shares = weights.map((weight) => (amount * weight) / total);
  // What the rounding leaves goes to the largest share.
  const size = (n: bigint) => (n < 0n ? -n : n);
  let largest = 0;
  weights.forEach((w, i) => {
    if (size(w) > size(weights[largest]!)) largest = i;
  });
  if (shares.length > 0) shares[largest] = shares[largest]! + amount - sum(shares);
  return new Map(holdings.map((h, i) => [h.holdingId, shares[i]!]));
}

// ---------------------------------------------------------------------------
// The yearly figures
// ---------------------------------------------------------------------------

export interface LoanCosts {
  /** Paid, negative as money out. */
  interest: bigint;
  insurance: bigint;
  penalty: bigint;
  /** Capital repaid, negative as money out. */
  repaid: bigint;
}

export const noLoanCosts: LoanCosts = { interest: 0n, insurance: 0n, penalty: 0n, repaid: 0n };

/**
 * What a loan costs and repays in a year, from its schedule, up to `today`. The
 * lines are in the loan's currency; `convert` brings an amount of a day to the
 * book's. A buy-back repays nothing out of the household: the new lender does.
 */
export function loanCostsOf(
  lines: readonly LoanLine[],
  year: number,
  today: string,
  convert: (amount: bigint, date: string) => bigint = (amount) => amount,
): LoanCosts {
  const costs = { ...noLoanCosts };
  for (const line of lines) {
    if (line.date > today || !line.date.startsWith(`${year}-`)) continue;
    const out = (amount: bigint) => (amount === 0n ? 0n : -convert(amount, line.date));
    costs.penalty += out(line.penalty);
    if (line.kind === "payment") {
      // Nothing is paid in a total deferral: the interest joins the capital.
      if (line.total === 0n && !line.insuranceSeparate) continue;
      costs.interest += out(line.interest);
      costs.insurance += out(line.insurance);
      costs.repaid += out(line.capital);
    } else if (line.kind === "repayment") {
      costs.repaid += out(line.capital);
    }
  }
  return costs;
}

export interface HoldingYear extends LoanCosts {
  year: number;
  /** Each of its income and costs categories, as entered. */
  categories: { categoryId: string; amount: bigint }[];
  /** Its share of each shared category. */
  shared: { categoryId: string; amount: bigint }[];
  /** Income and costs, shares, interest, insurance and penalties. */
  result: bigint;
  /** The net cash it brings or, negative, costs: the result and the capital repaid. */
  cash: bigint;
}

export interface YearlyInput {
  /** The holdings, with their entries of income and costs by year and what their loans cost. */
  holdings: readonly {
    id: string;
    entries: readonly { year: number; categoryId: string; amount: bigint }[];
    loans: (year: number) => LoanCosts;
  }[];
  allocations: readonly {
    categoryId: string;
    holdingIds: readonly string[];
    /** The entries of the shared category, summed by year. */
    amounts: ReadonlyMap<number, bigint>;
    /** The percentages entered for some years. */
    years: readonly { year: number; shares: readonly { holdingId: string; percent: string }[] }[];
  }[];
}

/** The figures of every holding for each of the years asked, by holding. */
export function holdingYears(
  { holdings, allocations }: YearlyInput,
  years: readonly number[],
): Map<string, HoldingYear[]> {
  const byHolding = new Map<string, HoldingYear[]>(holdings.map((h) => [h.id, []]));
  for (const year of years) {
    const ofYear = holdings.map((holding) => {
      const sums = new Map<string, bigint>();
      for (const e of holding.entries) {
        if (e.year !== year) continue;
        sums.set(e.categoryId, (sums.get(e.categoryId) ?? 0n) + e.amount);
      }
      const categories = [...sums].map(([categoryId, amount]) => ({ categoryId, amount }));
      const costs = holding.loans(year);
      const result =
        categories.reduce((sum, c) => sum + c.amount, 0n) +
        costs.interest +
        costs.insurance +
        costs.penalty;
      return { id: holding.id, categories, costs, result };
    });

    // The shares are keyed on the results before any of them.
    const shares = new Map<string, { categoryId: string; amount: bigint }[]>();
    for (const allocation of allocations) {
      const amount = allocation.amounts.get(year) ?? 0n;
      if (amount === 0n) continue;
      const keys = ofYear
        .filter((h) => allocation.holdingIds.includes(h.id))
        .map((h) => ({ holdingId: h.id, result: h.result }));
      const entered = allocation.years.find((y) => y.year === year)?.shares;
      for (const [id, share] of allocateAmount(amount, keys, entered)) {
        shares.set(id, [
          ...(shares.get(id) ?? []),
          { categoryId: allocation.categoryId, amount: share },
        ]);
      }
    }

    for (const { id, categories, costs, result } of ofYear) {
      const shared = shares.get(id) ?? [];
      const net = result + shared.reduce((sum, s) => sum + s.amount, 0n);
      byHolding
        .get(id)!
        .push({ year, categories, shared, ...costs, result: net, cash: net + costs.repaid });
    }
  }
  return byHolding;
}
