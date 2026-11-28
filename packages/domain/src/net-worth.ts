/**
 * Net worth (see docs/wealth.md): at the end of a month or a year, the balances
 * of the accounts, plus what the holdings are worth, minus what is left to repay
 * of the loans. Amounts are minor units.
 */
import { z } from "zod";
import { budgetYearSchema } from "./budget.js";
import type { DatedAmount } from "./holding.js";
import { entryDateSchema } from "./journal.js";
import { addMonths, loanSchedule, type LoanEvent, type LoanTerms } from "./loan.js";

/**
 * With a year, the end of each of its months; without, the end of every year.
 * `today` tells which years there are.
 */
export const netWorthQuerySchema = z.object({
  year: z.coerce.number().pipe(budgetYearSchema).optional(),
  today: entryDateSchema,
});

/** A column of the net worth: the end of a month. A year's end is its December. */
export interface Period {
  year: number;
  /** 1 to 12. */
  month: number;
}

/** The last day of a period. */
export function periodEnd({ year, month }: Period): string {
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** What moved an account in a month. */
export interface MonthChange extends Period {
  amount: bigint;
}

/**
 * The balance of an account at the end of each period, as the year dashboard
 * gives it: the opening balance, the entries up to then, and the budget lines of
 * the period's own year up to its month.
 */
export function balancesAt(
  opening: bigint,
  entries: readonly MonthChange[],
  budgetLines: readonly MonthChange[],
  periods: readonly Period[],
): bigint[] {
  return periods.map(({ year, month }) => {
    let balance = opening;
    for (const e of entries) {
      if (e.year < year || (e.year === year && e.month <= month)) balance += e.amount;
    }
    for (const line of budgetLines) {
      if (line.year === year && line.month <= month) balance += line.amount;
    }
    return balance;
  });
}

/**
 * What a holding is worth at the end of a day: its last valuation by then. Before
 * its first one, a holding acquired by then is worth its acquisition cost; one
 * with neither counts as nothing.
 */
export function holdingValueAt(
  valuations: readonly DatedAmount[],
  acquisition: DatedAmount | null,
  date: string,
): bigint {
  let last: DatedAmount | null = null;
  for (const value of valuations) {
    if (value.date <= date && (!last || value.date > last.date)) last = value;
  }
  if (last) return last.amount;
  return acquisition && acquisition.date <= date ? acquisition.amount : 0n;
}

/**
 * What is owed on a loan at the end of each day: its remaining capital. A loan
 * with drawdowns owes what they have released; otherwise the money is taken to
 * be released a month before the first payment, as for its effective rate.
 */
export function debtsAt(
  loan: LoanTerms,
  events: readonly LoanEvent[],
  dates: readonly string[],
): bigint[] {
  const drawn = events.some((event) => event.kind === "drawdown");
  const released = drawn ? null : addMonths(loan.start, -1);
  const lines = loanSchedule(loan, events);
  return dates.map((date) => {
    if (released !== null && date < released) return 0n;
    let remaining = drawn ? 0n : loan.amount;
    for (const line of lines) {
      if (line.date > date) break;
      remaining = line.remaining;
    }
    return remaining;
  });
}

// ---------------------------------------------------------------------------
// The rows of the table
// ---------------------------------------------------------------------------

/** An account or a holding, with its holding type if it has one. */
export interface NetWorthAsset {
  kind: "account" | "holding";
  id: string;
  typeId: string | null;
  amounts: readonly bigint[];
}

/** A loan: what is owed, as positive amounts. */
export interface NetWorthDebt {
  id: string;
  amounts: readonly bigint[];
}

export type NetWorthRowKind =
  /** A holding type: its holdings and its accounts. */
  | "type"
  /** The accounts without a holding type. */
  | "untyped"
  /** Everything owned: the types and the untyped accounts. */
  | "owned"
  | "loans"
  | "net"
  | "account"
  | "holding"
  | "loan";

export interface NetWorthRow {
  key: string;
  /** The block a line is in; null for a block or a total. */
  parentKey: string | null;
  kind: NetWorthRowKind;
  /** The type, account, holding or loan; empty for the other rows. */
  id: string;
  /** One amount per period; what is owed is negative. */
  amounts: bigint[];
}

const nonZero = (amounts: readonly bigint[]) => amounts.some((amount) => amount !== 0n);

const sumOf = (lists: readonly { amounts: readonly bigint[] }[], columns: number) =>
  Array.from({ length: columns }, (_, i) =>
    lists.reduce((sum, list) => sum + list.amounts[i]!, 0n),
  );

/**
 * The rows of the net worth, in display order: a block per holding type, in the
 * order given, then the accounts without a type, the total owned, the loans and
 * the net worth. What is zero in every period is left out. Assets and debts keep
 * the order given.
 */
export function netWorthRows(
  typeIds: readonly string[],
  assets: readonly NetWorthAsset[],
  debts: readonly NetWorthDebt[],
  columns: number,
): NetWorthRow[] {
  const known = new Set(typeIds);
  const kept = assets.filter((asset) => nonZero(asset.amounts));
  const rows: NetWorthRow[] = [];

  const block = (kind: "type" | "untyped" | "loans", id: string, lines: NetWorthRow[]) => {
    if (lines.length === 0) return;
    const key = id ? `${kind}:${id}` : kind;
    rows.push({ key, parentKey: null, kind, id, amounts: sumOf(lines, columns) });
    rows.push(...lines.map((line) => ({ ...line, parentKey: key })));
  };
  const lineOf = (kind: "account" | "holding" | "loan", id: string, amounts: bigint[]) => ({
    key: `${kind}:${id}`,
    parentKey: null,
    kind,
    id,
    amounts,
  });
  const assetLines = (list: readonly NetWorthAsset[]) =>
    list.map((asset) => lineOf(asset.kind, asset.id, [...asset.amounts]));

  for (const typeId of typeIds) {
    block("type", typeId, assetLines(kept.filter((asset) => asset.typeId === typeId)));
  }
  block(
    "untyped",
    "",
    assetLines(kept.filter((asset) => asset.typeId === null || !known.has(asset.typeId))),
  );

  const owned = sumOf(kept, columns);
  const owed = debts
    .filter((debt) => nonZero(debt.amounts))
    .map((debt) =>
      lineOf(
        "loan",
        debt.id,
        debt.amounts.map((amount) => -amount),
      ),
    );
  if (kept.length === 0 && owed.length === 0) return [];
  rows.push({ key: "owned", parentKey: null, kind: "owned", id: "", amounts: owned });
  block("loans", "", owed);
  const total = sumOf(owed, columns);
  rows.push({
    key: "net",
    parentKey: null,
    kind: "net",
    id: "",
    amounts: owned.map((amount, i) => amount + total[i]!),
  });
  return rows;
}
