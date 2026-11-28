/**
 * Holdings and their valuations (see docs/wealth.md): the items of a book's
 * wealth, valued by hand, and the categories of their flows. Amounts are minor
 * units of the book currency.
 */
import { z } from "zod";
import { versionSchema } from "./book.js";
import { entryDateSchema } from "./journal.js";
import { addMonths } from "./loan.js";
import { namesSchema } from "./reference.js";

/**
 * What a category holds for a holding: capital (what goes into it and comes out
 * of it) or income and costs (what it brings or costs while held).
 */
export const holdingRoles = ["capital", "income"] as const;
export type HoldingRole = (typeof holdingRoles)[number];

/** An amount of money that is not negative, as decimal text: "0", "250000.50". */
const valueSchema = z
  .string()
  .trim()
  .regex(/^\d+(\.\d+)?$/, "Invalid amount");

/** How often a holding of a type should be valued, in months. */
const frequencySchema = z.int().min(1).max(120);

export const holdingTypeInputSchema = z.object({
  names: namesSchema,
  frequency: frequencySchema.nullable().optional(),
});
export const holdingTypeUpdateSchema = holdingTypeInputSchema
  .partial()
  .extend({ archived: z.boolean().optional(), version: versionSchema.optional() });
/** Sets the order of the holding types: their ids, first to last. */
export const holdingTypeOrderSchema = z.object({ ids: z.array(z.uuid()).min(1).max(100) });

const holdingFields = {
  names: namesSchema,
  typeId: z.uuid(),
  categories: z
    .array(z.object({ categoryId: z.uuid(), role: z.enum(holdingRoles) }))
    .max(100)
    .default([]),
  /** The loans that finance the holding. */
  loanIds: z.array(z.uuid()).max(100).default([]),
  /** For a holding older than the journal: both or neither. */
  acquisitionDate: entryDateSchema.nullable().default(null),
  acquisitionCost: valueSchema.nullable().default(null),
};

interface HoldingRules {
  categories: { categoryId: string }[];
  loanIds: string[];
  acquisitionDate: string | null;
  acquisitionCost: string | null;
}

function checkHolding(holding: HoldingRules, context: z.RefinementCtx) {
  const issue = (path: string, message: string) =>
    context.addIssue({ code: "custom", path: [path], message });
  const categories = holding.categories.map((c) => c.categoryId);
  if (new Set(categories).size !== categories.length) {
    issue("categories", "A category has one role");
  }
  if (new Set(holding.loanIds).size !== holding.loanIds.length) {
    issue("loanIds", "A loan appears once");
  }
  if ((holding.acquisitionDate === null) !== (holding.acquisitionCost === null)) {
    issue(
      holding.acquisitionDate === null ? "acquisitionDate" : "acquisitionCost",
      "An acquisition has a date and a cost",
    );
  }
}

export const holdingInputSchema = z.object(holdingFields).superRefine(checkHolding);
export type HoldingInput = z.input<typeof holdingInputSchema>;

/** A holding is changed as a whole, except for archiving it, which may come alone. */
export const holdingUpdateSchema = z
  .object({ ...holdingFields, version: versionSchema.optional() })
  .superRefine(checkHolding);
export type HoldingUpdate = z.input<typeof holdingUpdateSchema>;

export const holdingArchiveSchema = z.object({
  archived: z.boolean(),
  version: versionSchema.optional(),
});

export const valuationInputSchema = z.object({
  date: entryDateSchema,
  /** Value in the book currency; 0 once the holding is sold. */
  value: valueSchema,
  /** Where it comes from: a manager's statement, an agent's estimate… */
  note: z.string().trim().max(300).default(""),
});
export type ValuationInput = z.input<typeof valuationInputSchema>;
export const valuationUpdateSchema = valuationInputSchema.extend({
  version: versionSchema.optional(),
});
export type ValuationUpdate = z.input<typeof valuationUpdateSchema>;

/** The day the list of holdings is read at; today when not given. */
export const holdingQuerySchema = z.object({ date: entryDateSchema.optional() });

// ---------------------------------------------------------------------------
// Allocated categories
// ---------------------------------------------------------------------------

/** A percentage from 0 to 100 as text, with at most four decimals. */
const shareSchema = z
  .string()
  .trim()
  .regex(/^\d{1,3}(\.\d{1,4})?$/, "Invalid percentage")
  .refine((text) => Number(text) <= 100, "Invalid percentage");

/** A percentage in ten-thousandths of a percent, so that sums are exact. */
function shareUnits(text: string): number {
  const [whole, decimals = ""] = text.split(".");
  return Number(whole) * 10_000 + Number(decimals.padEnd(4, "0"));
}

/** What the percentages of a year add up to, as text: "99.5". */
export function sharesTotal(percents: readonly string[]): string {
  const units = percents.reduce((sum, text) => sum + shareUnits(text), 0);
  return String(units / 10_000);
}

const allocationFields = {
  categoryId: z.uuid(),
  /** The holdings the category is shared by. */
  holdingIds: z.array(z.uuid()).min(2).max(100),
  /** The percentages entered for some years, which replace the computed key. */
  years: z
    .array(
      z.object({
        year: z.int().min(1900).max(2200),
        shares: z.array(z.object({ holdingId: z.uuid(), percent: shareSchema })),
      }),
    )
    .max(100)
    .default([]),
};

interface AllocationRules {
  holdingIds: string[];
  years: { year: number; shares: { holdingId: string; percent: string }[] }[];
}

function checkAllocation(allocation: AllocationRules, context: z.RefinementCtx) {
  const issue = (path: string, message: string) =>
    context.addIssue({ code: "custom", path: [path], message });
  const holdings = new Set(allocation.holdingIds);
  if (holdings.size !== allocation.holdingIds.length) {
    issue("holdingIds", "A holding appears once");
  }
  const years = allocation.years.map((y) => y.year);
  if (new Set(years).size !== years.length) issue("years", "A year appears once");
  for (const { year, shares } of allocation.years) {
    const named = new Set(shares.map((share) => share.holdingId));
    if (
      named.size !== shares.length ||
      shares.length !== holdings.size ||
      !shares.every((share) => holdings.has(share.holdingId))
    ) {
      issue("years", `${year}: a percentage for each holding`);
    } else if (sharesTotal(shares.map((share) => share.percent)) !== "100") {
      issue("years", `${year}: the percentages must add up to 100`);
    }
  }
}

export const allocationInputSchema = z.object(allocationFields).superRefine(checkAllocation);
export type AllocationInput = z.input<typeof allocationInputSchema>;
export const allocationUpdateSchema = z
  .object({ ...allocationFields, version: versionSchema.optional() })
  .superRefine(checkAllocation);
export type AllocationUpdate = z.input<typeof allocationUpdateSchema>;

// ---------------------------------------------------------------------------
// Calculations
// ---------------------------------------------------------------------------

/**
 * Whether a holding is due for a valuation at `date`: its last one, if any, is
 * older than its type's frequency. A type without a frequency is never due.
 */
export function valuationDue(
  last: string | null | undefined,
  frequency: number | null | undefined,
  date: string,
): boolean {
  if (!frequency) return false;
  return !last || addMonths(last, frequency) < date;
}

export interface DatedAmount {
  date: string;
  amount: bigint;
}

/**
 * The capital put into a holding and not taken out, after each of its movements.
 * `flows` are the journal amounts of its capital categories, as entered: money
 * leaving the accounts goes in. The acquisition counts as capital in; without
 * one, a first valuation older than every flow does, the holding being older
 * than the journal.
 */
export function capitalIn(
  acquisition: DatedAmount | null,
  flows: readonly DatedAmount[],
  firstValuation: DatedAmount | null,
): DatedAmount[] {
  const movements = flows.map(({ date, amount }) => ({ date, amount: -amount }));
  if (acquisition) {
    movements.push(acquisition);
  } else if (firstValuation && flows.every((flow) => flow.date > firstValuation.date)) {
    movements.push(firstValuation);
  }
  movements.sort((a, b) => a.date.localeCompare(b.date));
  const points: DatedAmount[] = [];
  let total = 0n;
  for (const { date, amount } of movements) {
    total += amount;
    if (points.at(-1)?.date === date) points.pop();
    points.push({ date, amount: total });
  }
  return points;
}
