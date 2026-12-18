import { describe, expect, it } from "vitest";
import {
  allocationInputSchema,
  capitalIn,
  holdingInputSchema,
  sharesTotal,
  valuationDue,
  valuationInputSchema,
} from "./holding.js";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

describe("valuationDue", () => {
  it("is due when the last value is older than the frequency", () => {
    expect(valuationDue("2026-05-28", 6, "2026-11-28")).toBe(false);
    expect(valuationDue("2026-05-27", 6, "2026-11-28")).toBe(true);
  });

  it("keeps the end of a shorter month", () => {
    expect(valuationDue("2026-01-31", 1, "2026-02-28")).toBe(false);
    expect(valuationDue("2026-01-31", 1, "2026-03-01")).toBe(true);
  });

  it("is due without any value, and never without a frequency", () => {
    expect(valuationDue(null, 12, "2026-11-28")).toBe(true);
    expect(valuationDue(null, null, "2026-11-28")).toBe(false);
  });
});

describe("capitalIn", () => {
  const flow = (date: string, amount: bigint) => ({ date, amount });

  it("adds what leaves the accounts and takes away what comes back", () => {
    expect(capitalIn(null, [flow("2026-03-01", 200n), flow("2026-01-01", -1000n)], null)).toEqual([
      flow("2026-01-01", 1000n),
      flow("2026-03-01", 800n),
    ]);
  });

  it("counts the acquisition as capital in, and not the first valuation", () => {
    expect(
      capitalIn(flow("2010-06-01", 5000n), [flow("2026-01-01", -100n)], flow("2020-01-01", 9000n)),
    ).toEqual([flow("2010-06-01", 5000n), flow("2026-01-01", 5100n)]);
  });

  it("counts a first valuation older than every flow when there is no acquisition", () => {
    expect(capitalIn(null, [flow("2026-02-01", -100n)], flow("2026-01-01", 9000n))).toEqual([
      flow("2026-01-01", 9000n),
      flow("2026-02-01", 9100n),
    ]);
    // A payment made before the first value is the capital: the value is not added.
    expect(capitalIn(null, [flow("2026-01-01", -100n)], flow("2026-02-01", 110n))).toEqual([
      flow("2026-01-01", 100n),
    ]);
  });
});

describe("schemas", () => {
  const holding = { names: { en: "Flat" }, typeId: id(1) };

  it("needs both the date and the cost of an acquisition", () => {
    expect(holdingInputSchema.safeParse(holding).success).toBe(true);
    expect(
      holdingInputSchema.safeParse({ ...holding, acquisitionDate: "2010-01-01" }).success,
    ).toBe(false);
  });

  it("refuses a sub-category twice", () => {
    const subCategories = [
      { subCategoryId: id(2), role: "capital" },
      { subCategoryId: id(2), role: "income" },
    ];
    expect(holdingInputSchema.safeParse({ ...holding, subCategories }).success).toBe(false);
  });

  it("takes a value of zero and refuses a negative one", () => {
    const value = (text: string) =>
      valuationInputSchema.safeParse({ date: "2026-01-01", value: text }).success;
    expect(value("0")).toBe(true);
    expect(value("-1")).toBe(false);
  });

  it("needs percentages of a year to name each holding and add up to 100", () => {
    const allocation = (percents: string[]) =>
      allocationInputSchema.safeParse({
        categoryId: id(1),
        holdingIds: [id(2), id(3), id(4)],
        years: [
          {
            year: 2026,
            shares: percents.map((percent, i) => ({ holdingId: id(i + 2), percent })),
          },
        ],
      }).success;
    expect(allocation(["33.3333", "33.3333", "33.3334"])).toBe(true);
    expect(allocation(["33.33", "33.33", "33.33"])).toBe(false);
    expect(allocation(["50", "50"])).toBe(false);
    expect(sharesTotal(["0.1", "0.2", "99.7"])).toBe("100");
  });
});
