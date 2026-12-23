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
