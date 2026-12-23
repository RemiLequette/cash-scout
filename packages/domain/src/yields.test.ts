import { describe, expect, it } from "vitest";
import { allowance, incomeValue, sale, yearIncome, yearsHeld, yields } from "./yields.js";

const ranges = [
  { from: 6, to: 21, percent: "6" },
  { from: 22, to: 22, percent: "4" },
];

describe("yields", () => {
  const income = yearIncome({
    categories: [
      { subCategoryId: "rent", amount: 800_000n },
      { subCategoryId: "charges", amount: -200_000n },
      { subCategoryId: "interest", amount: -50_000n },
      { subCategoryId: "other", amount: 1_000n },
    ],
    shared: [{ amount: -100_000n }],
    kinds: new Map([
      ["rent", "rent"],
      ["charges", "charge"],
    ]),
    financing: new Set(["interest"]),
  });

  it("leaves financing out and tells what has no mark", () => {
    expect(income).toEqual({
      rent: 800_000n,
      charges: 200_000n,
      tax: 100_000n,
      unmarked: ["other"],
    });
  });

  it("compares a year to a value", () => {
    expect(yields(income, 25_000_000n)).toEqual({
      gross: 3.2,
      chargesRatio: 25,
      net: 2.4,
      netAfterTax: 2,
    });
    expect(yields(income, 0n).gross).toBeNull();
  });

  it("values an income at a rate", () => {
    expect(incomeValue(600_000n, "5")).toBe(12_000_000n);
    expect(incomeValue(600_000n, "0")).toBeNull();
    expect(incomeValue(-1n, "5")).toBeNull();
  });
});

describe("sale", () => {
  it("counts whole years and the allowances of each", () => {
    expect(yearsHeld("2016-06-15", "2026-06-14")).toBe(9);
    expect(yearsHeld("2016-06-15", "2026-06-15")).toBe(10);
    expect(allowance(ranges, 5)).toBe(0);
    expect(allowance(ranges, 10)).toBe(30);
    expect(allowance(ranges, 30)).toBe(100);
  });

  const input = {
    price: 25_000_000n,
    date: "2026-12-31",
    sellingFees: "5",
    debt: 0n,
    penalty: 0n,
    regime: {
      gainTaxes: [{ name: "Income tax", rate: "19", allowances: ranges }],
      addBackDepreciation: false,
      distributionRate: "0",
    },
    purchase: { date: "2016-01-01", price: 15_000_000n },
    depreciation: 1_000_000n,
    contributed: 0n,
  };

  it("takes off the fees and the tax on the gain", () => {
    // Gain 87 500, 70 % of it taxed at 19 %.
    expect(sale(input)).toEqual({
      fees: 1_250_000n,
      gainTax: 1_163_750n,
      distributionTax: 0n,
      inPocket: 22_586_250n,
      taxed: true,
    });
  });

  it("adds depreciation back, repays the loans and taxes what is distributed", () => {
    const result = sale({
      ...input,
      debt: 5_000_000n,
      penalty: 100_000n,
      contributed: 3_000_000n,
      regime: { gainTaxes: [], addBackDepreciation: true, distributionRate: "30" },
    });
    expect(result.distributionTax).toBe(4_695_000n);
    expect(result.inPocket).toBe(13_955_000n);
  });

  it("does not tax a loss, nor without a purchase", () => {
    expect(sale({ ...input, price: 10_000_000n }).gainTax).toBe(0n);
    expect(sale({ ...input, purchase: null })).toMatchObject({ gainTax: 0n, taxed: false });
  });
});
