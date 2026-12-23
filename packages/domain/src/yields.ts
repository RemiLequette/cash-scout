/**
 * Yields of a holding that brings an income, and what a sale would leave (see
 * docs/holding-decision.md): the rent and the charges of a year against a value,
 * the taxes on a gain by the holding's tax regime, and the value of the income
 * at a chosen rate. Amounts are minor units of the book currency, rates and
 * allowances are percentages.
 */
import { z } from "zod";
import { versionSchema } from "./book.js";
import { entryDateSchema } from "./journal.js";
import { xirr } from "./returns.js";
import { namesSchema } from "./reference.js";

/** What an income and costs sub-category of a holding holds. */
export const incomeKinds = ["rent", "charge", "tax"] as const;
export type IncomeKind = (typeof incomeKinds)[number];

/** A percentage from 0 to 100 as text, with at most four decimals. */
const percentSchema = z
  .string()
  .trim()
  .regex(/^\d{1,3}(\.\d{1,4})?$/, "Invalid percentage")
  .refine((text) => Number(text) <= 100, "Invalid percentage");

/** A yearly change, which may be a fall. */
const changeSchema = z
  .string()
  .trim()
  .regex(/^-?\d{1,2}(\.\d{1,4})?$/, "Invalid percentage");

const amountSchema = z
  .string()
  .trim()
  .regex(/^\d+(\.\d+)?$/, "Invalid amount");

// ---------------------------------------------------------------------------
// Tax regimes
// ---------------------------------------------------------------------------

/** For each year held from `from` to `to`, `percent` of the gain stops being taxed. */
const allowanceSchema = z
  .object({ from: z.int().min(1).max(100), to: z.int().min(1).max(100), percent: percentSchema })
  .refine((range) => range.from <= range.to, "A range ends after it starts");

const gainTaxSchema = z.object({
  name: z.string().trim().min(1).max(100),
  rate: percentSchema,
  allowances: z.array(allowanceSchema).max(20).default([]),
});

export const gainTaxesSchema = z.array(gainTaxSchema).max(5);
export type GainTax = z.output<typeof gainTaxSchema>;

const taxRegimeFields = {
  names: namesSchema,
  gainTaxes: gainTaxesSchema.default([]),
  /** Whether the depreciation deducted is added back to the gain. */
  addBackDepreciation: z.boolean().default(false),
  /** Tax on what is taken out of a company; 0 for a person. */
  distributionRate: percentSchema.default("0"),
};

export const taxRegimeInputSchema = z.object(taxRegimeFields);
export type TaxRegimeInput = z.input<typeof taxRegimeInputSchema>;
/** Each field may come alone, as archiving does. */
export const taxRegimeUpdateSchema = z.object({
  names: namesSchema.optional(),
  gainTaxes: gainTaxesSchema.optional(),
  addBackDepreciation: z.boolean().optional(),
  distributionRate: percentSchema.optional(),
  archived: z.boolean().optional(),
  version: versionSchema.optional(),
});
export type TaxRegimeUpdate = z.input<typeof taxRegimeUpdateSchema>;

// ---------------------------------------------------------------------------
// Assumptions of a holding
// ---------------------------------------------------------------------------

/** What the user assumes of a holding; amounts are decimal text in the book currency. */
export const assumptionsSchema = z.object({
  /** The tax basis, costs and works included, and the date it is held from. */
  purchaseDate: entryDateSchema.nullable().default(null),
  purchasePrice: amountSchema.nullable().default(null),
  /** Depreciation deducted so far. */
  depreciation: amountSchema.nullable().default(null),
  /** Money the owner put into the company, taken back free of distribution tax. */
  contributed: amountSchema.nullable().default(null),
  salePrice: amountSchema.nullable().default(null),
  /** Selling fees, as a percentage of the price. */
  sellingFees: percentSchema.nullable().default(null),
  /** Penalty for repaying the loans early. */
  penalty: amountSchema.nullable().default(null),
  /** The rate the income is valued at. */
  rate: percentSchema.nullable().default(null),
  /** What the money would return elsewhere, a year, net of tax. */
  expectedRate: percentSchema.nullable().default(null),
  /** Yearly change of the price, then of the rent and charges. */
  priceChange: changeSchema.nullable().default(null),
  rentChange: changeSchema.nullable().default(null),
  /** Income tax on the net income where none is planned. */
  incomeTaxRate: percentSchema.nullable().default(null),
  yearlyDepreciation: amountSchema.nullable().default(null),
});
export type Assumptions = z.output<typeof assumptionsSchema>;

export const assumptionsUpdateSchema = z.object({
  taxRegimeId: z.uuid().nullable(),
  assumptions: assumptionsSchema,
  /** The mark of each income and costs sub-category that changes. */
  kinds: z
    .array(z.object({ subCategoryId: z.uuid(), kind: z.enum(incomeKinds).nullable() }))
    .max(100)
    .default([]),
  version: versionSchema.optional(),
});
export type AssumptionsUpdate = z.input<typeof assumptionsUpdateSchema>;

// ---------------------------------------------------------------------------
// Yields
// ---------------------------------------------------------------------------

export interface YearIncome {
  rent: bigint;
  /** What the holding cost, positive. */
  charges: bigint;
  /** Its income tax, positive. */
  tax: bigint;
  /** The sub-categories with entries and no mark: left out of the figures. */
  unmarked: string[];
}

export interface YearIncomeInput {
  /** The year's amounts of its income and costs sub-categories, as the journal has them. */
  categories: readonly { subCategoryId: string; amount: bigint }[];
  /** Its shares of the allocated categories: income tax. */
  shared: readonly { amount: bigint }[];
  kinds: ReadonlyMap<string, IncomeKind>;
  /** The sub-categories of its loans: financing is no part of a yield. */
  financing: ReadonlySet<string>;
}

export function yearIncome({ categories, shared, kinds, financing }: YearIncomeInput): YearIncome {
  const result: YearIncome = { rent: 0n, charges: 0n, tax: 0n, unmarked: [] };
  for (const { subCategoryId, amount } of categories) {
    if (financing.has(subCategoryId)) continue;
    const kind = kinds.get(subCategoryId);
    if (kind === "rent") result.rent += amount;
    else if (kind === "charge") result.charges -= amount;
    else if (kind === "tax") result.tax -= amount;
    else result.unmarked.push(subCategoryId);
  }
  for (const { amount } of shared) result.tax -= amount;
  return result;
}

const percentOf = (part: bigint, whole: bigint) =>
  whole > 0n ? (Number(part) / Number(whole)) * 100 : null;

export interface Yields {
  gross: number | null;
  /** Charges over rent. */
  chargesRatio: number | null;
  net: number | null;
  netAfterTax: number | null;
}

export function yields({ rent, charges, tax }: YearIncome, value: bigint): Yields {
  return {
    gross: percentOf(rent, value),
    chargesRatio: percentOf(charges, rent),
    net: percentOf(rent - charges, value),
    netAfterTax: percentOf(rent - charges - tax, value),
  };
}

// ---------------------------------------------------------------------------
// Values and sale
// ---------------------------------------------------------------------------

/** A percentage of an amount, rounded to the nearest minor unit. */
const share = (amount: bigint, percent: number) =>
  BigInt(Math.round((Number(amount) * percent) / 100));

/** What an income of a year is worth at a rate; null without an income or a rate. */
export function incomeValue(income: bigint, rate: string | null): bigint | null {
  const percent = Number(rate ?? 0);
  return percent > 0 && income > 0n ? BigInt(Math.round((Number(income) * 100) / percent)) : null;
}

/** Whole years from a date to another. */
export function yearsHeld(from: string, to: string): number {
  const years = Number(to.slice(0, 4)) - Number(from.slice(0, 4));
  return Math.max(0, to.slice(5) < from.slice(5) ? years - 1 : years);
}

/** The part of a gain no longer taxed after `years` years, in percent. */
export function allowance(ranges: GainTax["allowances"], years: number): number {
  let total = 0;
  for (const { from, to, percent } of ranges) {
    const counted = Math.min(years, to) - from + 1;
    if (counted > 0) total += counted * Number(percent);
  }
  return Math.min(total, 100);
}

export interface SaleInput {
  price: bigint;
  date: string;
  sellingFees: string | null;
  /** What is left to repay on its loans. */
  debt: bigint;
  penalty: bigint;
  regime: {
    gainTaxes: readonly GainTax[];
    addBackDepreciation: boolean;
    distributionRate: string;
  } | null;
  /** The tax basis; without it, no tax on the gain can be computed. */
  purchase: { date: string; price: bigint } | null;
  depreciation: bigint;
  contributed: bigint;
}

export interface Sale {
  fees: bigint;
  gainTax: bigint;
  distributionTax: bigint;
  /** What is left to the owner. */
  inPocket: bigint;
  /** False without a regime or a purchase: the gain is then not taxed here. */
  taxed: boolean;
}

export function sale(input: SaleInput): Sale {
  const { price, regime, purchase } = input;
  const fees = share(price, Number(input.sellingFees ?? 0));
  let gainTax = 0n;
  if (regime && purchase) {
    const gain =
      price - fees - purchase.price + (regime.addBackDepreciation ? input.depreciation : 0n);
    if (gain > 0n) {
      const years = yearsHeld(purchase.date, input.date);
      for (const tax of regime.gainTaxes) {
        const taxed = 100 - allowance(tax.allowances, years);
        gainTax += share(gain, (Number(tax.rate) * taxed) / 100);
      }
    }
  }
  const proceeds = price - fees - gainTax - input.debt - input.penalty;
  const distributed = proceeds - input.contributed;
  const distributionTax =
    regime && distributed > 0n ? share(distributed, Number(regime.distributionRate)) : 0n;
  return {
    fees,
    gainTax,
    distributionTax,
    inPocket: proceeds - distributionTax,
    taxed: regime !== null && purchase !== null,
  };
}

// ---------------------------------------------------------------------------
// When to sell
// ---------------------------------------------------------------------------

/** The years ahead a sale is looked at. */
export const horizons = [1, 5, 10, 15, 20] as const;

type SubAmount = { subCategoryId: string; amount: bigint };

/** A calendar year ahead: what is planned after today, and its loans. */
export interface OutlookYear {
  year: number;
  /** The planned entries of its income and costs sub-categories. */
  categories: readonly SubAmount[];
  /** Its share of the planned entries of the allocated categories. */
  shared: bigint;
  /** What its loans take in the year, positive. */
  payments: bigint;
  /** What is left to repay at the end of the year. */
  debt: bigint;
}

export interface ProjectionInput {
  today: string;
  /** The last full year, extended where nothing is planned. */
  base: Pick<YearIncomeInput, "categories" | "shared">;
  /** The current year's entries up to today. */
  done: readonly SubAmount[];
  /** From the current year on, one a year. */
  years: readonly OutlookYear[];
  kinds: ReadonlyMap<string, IncomeKind>;
  financing: ReadonlySet<string>;
  /** Yearly change of the rent and charges, in percent. */
  rentChange: number;
  /** In percent of the net income; null for that of the last full year. */
  incomeTaxRate: number | null;
}

export interface ProjectedYear {
  year: number;
  rent: bigint;
  charges: bigint;
  tax: bigint;
  payments: bigint;
  debt: bigint;
  /** What the holding brings the owner in the year. */
  flow: bigint;
}

/**
 * Each year ahead. A sub-category takes its planned entries of a year when it
 * has any; otherwise those of the last full year, changed by `rentChange`. For
 * the current year that is what is left after what is already entered, and no
 * more than the part of the year still to come.
 */
export function project(input: ProjectionInput): ProjectedYear[] {
  const { base, kinds, financing } = input;
  const marked = (kind: IncomeKind, id: string) => !financing.has(id) && kinds.get(id) === kind;
  const sum = (list: readonly SubAmount[], id: string) =>
    list.reduce((total, e) => (e.subCategoryId === id ? total + e.amount : total), 0n);
  const last = yearIncome({ ...base, kinds, financing });
  const lastNet = last.rent - last.charges;
  const taxRate =
    input.incomeTaxRate ?? (lastNet > 0n ? (Number(last.tax) * 100) / Number(lastNet) : 0);
  const current = input.years[0]?.year ?? 0;
  // The part of the current year still to come.
  const remaining = (Date.parse(`${current}-12-31`) - Date.parse(input.today)) / 86_400_000 / 365;

  return input.years.map(({ year, categories, shared, payments, debt }) => {
    const grown = (1 + input.rentChange / 100) ** (year - current + 1);
    const amountOf = (id: string) => {
      if (categories.some((c) => c.subCategoryId === id)) return sum(categories, id);
      const expected = share(sum(base.categories, id), grown * 100);
      if (year !== current) return expected;
      const left = expected - sum(input.done, id);
      if (left > 0n !== expected > 0n) return 0n;
      // No more than the time left allows, however little is entered.
      const most = share(expected, Math.max(0, remaining) * 100);
      return (expected > 0n ? left < most : left > most) ? left : most;
    };
    const ids = new Set([...base.categories, ...categories].map((c) => c.subCategoryId));
    const total = (kind: IncomeKind) =>
      [...ids].reduce((all, id) => (marked(kind, id) ? all + amountOf(id) : all), 0n);
    const rent = total("rent");
    const charges = -total("charge");
    const planned = shared !== 0n || categories.some((c) => marked("tax", c.subCategoryId));
    const net = rent - charges;
    const tax = planned
      ? -(
          shared +
          categories.reduce((all, c) => (marked("tax", c.subCategoryId) ? all + c.amount : all), 0n)
        )
      : net > 0n
        ? share(net, taxRate)
        : 0n;
    return { year, rent, charges, tax, payments, debt, flow: net - tax - payments };
  });
}

export interface KeepInput {
  today: string;
  /** A sale today; its price, debt and depreciation are those of today. */
  now: SaleInput;
  /** Yearly change of the price, in percent. */
  priceChange: number;
  yearlyDepreciation: bigint;
  years: readonly ProjectedYear[];
}

export interface SaleAhead extends Sale {
  years: number;
  year: number;
  price: bigint;
  /** What the holding brings in the year of the sale. */
  flow: bigint;
  /**
   * The yearly return of keeping it until then rather than selling today; null
   * when a sale today would leave nothing.
   */
  rate: number | null;
}

/** A sale at the end of the year, so many years from now. */
export function keepReturns(input: KeepInput): SaleAhead[] {
  const { now, today } = input;
  const current = Number(today.slice(0, 4));
  const inPocketToday = sale(now).inPocket;
  return horizons.flatMap((years) => {
    const year = current + years;
    const held = input.years.filter((y) => y.year <= year);
    const at = held.at(-1);
    if (at?.year !== year) return [];
    const price = share(now.price, (1 + input.priceChange / 100) ** years * 100);
    const date = `${year}-12-31`;
    const sold = sale({
      ...now,
      price,
      date,
      debt: at.debt,
      penalty: at.debt > 0n ? now.penalty : 0n,
      depreciation: now.depreciation + input.yearlyDepreciation * BigInt(years),
    });
    const flows = [
      { date: today, amount: -inPocketToday },
      ...held.map((y) => ({ date: `${y.year}-12-31`, amount: y.flow })),
      { date, amount: sold.inPocket },
    ];
    const rate = inPocketToday > 0n ? xirr(flows) : null;
    return [{ ...sold, years, year, price, flow: at.flow, rate }];
  });
}
