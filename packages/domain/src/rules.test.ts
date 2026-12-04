import { describe, expect, it } from "vitest";
import {
  firstRule,
  normaliseText,
  ruleInputSchema,
  ruleMatches,
  rulesForFormat,
  type RuleTarget,
} from "./rules.js";

let counter = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;

const line: RuleTarget = {
  currency: "EUR",
  amount: -1915n,
  headers: ["Date", "Libellé", "Libellé suggéré", "Catégorie", "Commentaire", "Solde", "Solde"],
  cells: [
    "2026-10-29",
    "CARTE 29/10/26 SUPERMARCHE TEST CB*0000",
    "Supermarché Test",
    "Alimentation",
    "",
    "-19,15",
    "1 200,00",
  ],
};
const format = uuid();

const rule = (fields: Record<string, unknown>) =>
  ruleInputSchema.parse({ name: "r", subCategoryId: uuid(), ...fields });

describe("normaliseText", () => {
  it("ignores case, accents and spacing", () => {
    expect(normaliseText("  Supermarché   TEST ")).toBe("supermarche test");
  });
});

describe("ruleMatches", () => {
  it("finds the text in any cell of the line, ignoring accents", () => {
    expect(ruleMatches(rule({ text: "supermarche" }), line)).toBe(true);
    expect(ruleMatches(rule({ text: "CB*0000" }), line)).toBe(true);
    expect(ruleMatches(rule({ text: "alimentation" }), line)).toBe(true);
    expect(ruleMatches(rule({ text: "boulangerie" }), line)).toBe(false);
  });

  it("finds a column's text by the column's header, case and accents aside", () => {
    const inColumn = (column: string, columnText: string) =>
      rule({ formatId: format, column, columnText });
    expect(ruleMatches(inColumn("categorie", "alim"), line)).toBe(true);
    expect(ruleMatches(inColumn("Catégorie", "loisirs"), line)).toBe(false);
    expect(ruleMatches(inColumn("Libellé", "alimentation"), line)).toBe(false);
    // A header twice: either column.
    expect(ruleMatches(inColumn("Solde", "1 200"), line)).toBe(true);
    expect(ruleMatches(inColumn("Absente", "x"), line)).toBe(false);
  });

  it("needs every condition", () => {
    const fits = rule({ text: "super", direction: "out", minAmount: "10", maxAmount: "20" });
    expect(ruleMatches(fits, line)).toBe(true);
    expect(ruleMatches(fits, { ...line, amount: 1915n })).toBe(false);
    expect(ruleMatches(fits, { ...line, amount: -2001n })).toBe(false);
    expect(ruleMatches(fits, { ...line, amount: -999n })).toBe(false);
    const both = rule({ formatId: format, text: "super", column: "Catégorie", columnText: "alim" });
    expect(ruleMatches(both, line)).toBe(true);
    expect(ruleMatches({ ...both, text: "boulangerie" }, line)).toBe(false);
  });

  it("reads the amounts in the line's currency", () => {
    const yen = { ...line, currency: "JPY", amount: -500n };
    expect(ruleMatches(rule({ minAmount: "500", maxAmount: "500" }), yen)).toBe(true);
  });
});

describe("firstRule", () => {
  it("takes the first that fits, in order", () => {
    const rules = [rule({ text: "boulangerie" }), rule({ text: "super" }), rule({ text: "test" })];
    expect(firstRule(rules, line)).toBe(rules[1]);
    expect(firstRule([rules[0]!], line)).toBeUndefined();
  });
});

describe("rulesForFormat", () => {
  it("tries the format's rules, then the common ones, each in order", () => {
    const other = uuid();
    const rules = [
      { id: "common 1", formatId: null },
      { id: "mine 1", formatId: format },
      { id: "other", formatId: other },
      { id: "common 2", formatId: null },
      { id: "mine 2", formatId: format },
    ];
    expect(rulesForFormat(rules, format).map((r) => r.id)).toEqual([
      "mine 1",
      "mine 2",
      "common 1",
      "common 2",
    ]);
    expect(rulesForFormat(rules, null).map((r) => r.id)).toEqual(["common 1", "common 2"]);
  });
});

describe("ruleInputSchema", () => {
  const sub = uuid();
  const base = { name: "r", text: "x", subCategoryId: sub };

  it("needs a condition and an action", () => {
    expect(ruleInputSchema.safeParse(base).success).toBe(true);
    expect(ruleInputSchema.safeParse({ ...base, text: "  " }).success).toBe(false);
    expect(ruleInputSchema.safeParse({ ...base, subCategoryId: null }).success).toBe(false);
    expect(
      ruleInputSchema.safeParse({ ...base, subCategoryId: null, description: "Courses" }).success,
    ).toBe(true);
    expect(ruleInputSchema.safeParse({ ...base, subCategoryId: null, ignore: true }).success).toBe(
      true,
    );
  });

  it("refuses ignoring with a sub-category, and a minimum above the maximum", () => {
    expect(ruleInputSchema.safeParse({ ...base, ignore: true }).success).toBe(false);
    expect(ruleInputSchema.safeParse({ ...base, minAmount: "5", maxAmount: "2" }).success).toBe(
      false,
    );
    expect(ruleInputSchema.safeParse({ ...base, minAmount: "-5" }).success).toBe(false);
  });

  it("names a column only in a rule of a format, with a text", () => {
    const column = { ...base, column: "Catégorie", columnText: "alim" };
    expect(ruleInputSchema.safeParse(column).success).toBe(false);
    expect(ruleInputSchema.safeParse({ ...column, formatId: format }).success).toBe(true);
    expect(ruleInputSchema.safeParse({ ...column, formatId: format, columnText: "" }).success).toBe(
      false,
    );
    expect(
      ruleInputSchema.safeParse({
        ...base,
        text: null,
        formatId: format,
        column: "Catégorie",
        columnText: "alim",
      }).success,
    ).toBe(true);
  });
});
