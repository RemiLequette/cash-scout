import { z } from "zod";
import { parseAmount } from "./money.js";
import { fixedPartsSchema } from "./review.js";
import { normaliseHeader } from "./statement.js";

/**
 * Import rules (see docs/bank-import.md): a rule says what to do with the
 * statement lines that fit its conditions. A rule is common, or belongs to one
 * format: a batch tries its format's rules, then the common ones, each in order,
 * and the first that fits wins. A rule never picks a sub-category from the sign alone: the
 * direction is a condition among others, and the sub-category is the user's.
 */

/** Text as compared by rules: lower case, no accents, single spaces. */
export function normaliseText(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase().replace(/\s+/g, " ").trim();
}

export const ruleDirections = ["any", "in", "out"] as const;

const unsigned = z
  .string()
  .trim()
  .regex(/^\d+(\.\d+)?$/, "Invalid amount");

/** A blank text means "no condition". */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

export const ruleInputSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    /** The format the rule belongs to; none for a common rule. */
    formatId: z
      .uuid()
      .nullish()
      .transform((value) => value ?? null),
    /** One of the line's cells contains this text. */
    text: optionalText(100),
    /** For a rule of a format: the header of a column of its files… */
    column: optionalText(200),
    /** …that contains this text. */
    columnText: optionalText(100),
    /** `in` is money received, `out` money spent. */
    direction: z.enum(ruleDirections).default("any"),
    /** Bounds on the size of the amount, sign ignored, in the account's currency. */
    minAmount: unsigned.nullish().transform((value) => value ?? null),
    maxAmount: unsigned.nullish().transform((value) => value ?? null),
    /** The sub-category the line is proposed. */
    subCategoryId: z
      .uuid()
      .nullish()
      .transform((value) => value ?? null),
    /** The description of the entry, instead of the bank's counterparty. */
    description: optionalText(500),
    /** The line is proposed to be ignored. */
    ignore: z.boolean().default(false),
    /**
     * The label (a project) the line is proposed. It is chosen on its own: the
     * first fitting rule that has one gives it, whatever rule decides the rest.
     */
    projectId: z
      .uuid()
      .nullish()
      .transform((value) => value ?? null),
    /** With a sub-category of a transfer nature: the other account of the transfer. */
    transferAccountId: z
      .uuid()
      .nullish()
      .transform((value) => value ?? null),
    /**
     * The fixed parts of a split; the sub-category and description are then the
     * remainder's, which takes what the parts leave of the bank amount.
     */
    parts: fixedPartsSchema.nullish().transform((value) => value ?? null),
  })
  .refine(
    (r) =>
      r.text !== null ||
      r.columnText !== null ||
      r.direction !== "any" ||
      r.minAmount !== null ||
      r.maxAmount !== null,
    { message: "A rule needs at least one condition", path: ["text"] },
  )
  .refine((r) => (r.column === null) === (r.columnText === null), {
    message: "A column condition needs a column and a text",
    path: ["columnText"],
  })
  .refine((r) => r.column === null || r.formatId !== null, {
    message: "Only a rule of a format can look at a column",
    path: ["column"],
  })
  .refine((r) => decidesLine(r) || r.projectId !== null, {
    message: "A rule needs an action: a sub-category, a label, a description, or ignoring the line",
    path: ["subCategoryId"],
  })
  .refine((r) => !(r.projectId !== null && (r.ignore || r.transferAccountId !== null)), {
    message: "An ignored line and a transfer have no label",
    path: ["projectId"],
  })
  .refine((r) => !(r.ignore && r.subCategoryId !== null), {
    message: "A rule that ignores a line has no sub-category",
    path: ["ignore"],
  })
  .refine((r) => r.transferAccountId === null || r.subCategoryId !== null, {
    message: "A transfer needs a sub-category of a transfer category",
    path: ["subCategoryId"],
  })
  .refine((r) => r.parts === null || r.subCategoryId !== null, {
    message: "A split needs the sub-category of its remainder",
    path: ["subCategoryId"],
  })
  .refine((r) => r.parts === null || r.transferAccountId === null, {
    message: "A split is not a transfer",
    path: ["parts"],
  })
  .refine(
    (r) =>
      r.minAmount === null || r.maxAmount === null || Number(r.minAmount) <= Number(r.maxAmount),
    { message: "The minimum is above the maximum", path: ["maxAmount"] },
  );
export type RuleInput = z.input<typeof ruleInputSchema>;
export type RuleFields = z.output<typeof ruleInputSchema>;

/**
 * Does the rule say what the line becomes? One that only gives a label does not,
 * and leaves that to the rules after it.
 */
export function decidesLine(rule: {
  ignore: boolean;
  subCategoryId: string | null;
  description: string | null;
}): boolean {
  return rule.ignore || rule.subCategoryId !== null || rule.description !== null;
}

/** The new order of the rules, first to last. */
export const ruleOrderSchema = z.object({ ids: z.array(z.uuid()).min(1).max(1000) });

/** What a rule looks at in a statement line. */
export interface RuleTarget {
  currency: string;
  /** Signed, in minor units. */
  amount: bigint;
  /** The cells of the source line, and the header texts of its file. */
  cells: readonly string[];
  headers: readonly string[];
}

/** What a rule tests of a line. */
export type RuleConditions = Pick<
  RuleFields,
  "text" | "column" | "columnText" | "direction" | "minAmount" | "maxAmount"
>;

/** Does the line fit all the conditions of the rule? */
export function ruleMatches(rule: RuleConditions, line: RuleTarget): boolean {
  if (rule.direction === "in" && line.amount <= 0n) return false;
  if (rule.direction === "out" && line.amount >= 0n) return false;
  const size = line.amount < 0n ? -line.amount : line.amount;
  if (rule.minAmount !== null && size < parseAmount(rule.minAmount, line.currency).minor) {
    return false;
  }
  if (rule.maxAmount !== null && size > parseAmount(rule.maxAmount, line.currency).minor) {
    return false;
  }
  if (rule.column !== null && rule.columnText !== null) {
    const name = normaliseHeader(rule.column);
    const wanted = normaliseText(rule.columnText);
    // A header twice (Boursorama's "Solde"): either column may hold the text.
    const fits = line.headers.some(
      (header, i) =>
        normaliseHeader(header) === name && normaliseText(line.cells[i] ?? "").includes(wanted),
    );
    if (!fits) return false;
  }
  if (rule.text !== null) {
    if (!normaliseText(line.cells.join(" ")).includes(normaliseText(rule.text))) return false;
  }
  return true;
}

/**
 * The rules a batch read with a format tries, in their order: those of the
 * format, then the common ones. `rules` come in the order shown.
 */
export function rulesForFormat<T extends { formatId: string | null }>(
  rules: readonly T[],
  formatId: string | null,
): T[] {
  return [
    ...(formatId === null ? [] : rules.filter((rule) => rule.formatId === formatId)),
    ...rules.filter((rule) => rule.formatId === null),
  ];
}

/** The first rule, in the order given, that fits the line. */
export function firstRule<T extends RuleConditions>(
  rules: readonly T[],
  line: RuleTarget,
): T | undefined {
  return rules.find((rule) => ruleMatches(rule, line));
}
