import { describe, expect, it } from "vitest";
import {
  allocateAmount,
  fullPerformance,
  holdingPerformance,
  holdingYears,
  periodReturn,
  xirr,
} from "./returns.js";

const at = (date: string, amount: bigint) => ({ date, amount });

describe("xirr", () => {
  it("gives the yearly rate of what is paid in and received", () => {
    expect(xirr([at("2025-01-01", -1000n), at("2026-01-01", 1100n)])).toBeCloseTo(10, 6);
    expect(xirr([at("2025-01-01", -1000n), at("2027-01-01", 1210n)])).toBeCloseTo(10, 6);
    expect(xirr([at("2025-01-01", -1000n), at("2026-01-01", 900n)])).toBeCloseTo(-10, 6);
  });

  it("weighs each flow by its date, as a spreadsheet's XIRR", () => {
    const rate = xirr([
      at("2008-01-01", -10000n),
      at("2008-03-01", 2750n),
      at("2008-10-30", 4250n),
      at("2009-02-15", 3250n),
      at("2009-04-01", 2750n),
    ]);
    expect(rate).toBeCloseTo(37.34, 1);
  });

  it("has none for flows of one sign, none at all, or a single day", () => {
    expect(xirr([])).toBeNull();
    expect(xirr([at("2025-01-01", -1000n), at("2026-01-01", -10n)])).toBeNull();
    expect(xirr([at("2025-01-01", -1000n), at("2026-01-01", 0n)])).toBeNull();
    expect(xirr([at("2025-01-01", -1000n), at("2025-01-01", 1100n)])).toBeNull();
  });

  it("gives up when no rate in range fits", () => {
    expect(xirr([at("2025-01-01", -100n), at("2025-01-02", 200n)])).toBeNull();
    // Never worth zero at any rate: no convergence.
    expect(
      xirr([at("2025-01-01", -100n), at("2026-01-01", 300n), at("2027-01-01", -250n)]),
    ).toBeNull();
  });
});

describe("periodReturn", () => {
  it("takes the capital movements after the opening value, up to the closing one", () => {
    const found = periodReturn(at("2025-12-31", 1000n), at("2026-12-31", 1700n), [
      at("2025-12-31", 400n),
      at("2026-07-01", 600n),
      at("2027-01-01", 99n),
    ]);
    expect(found).toMatchObject({ opening: 1000n, closing: 1700n, capital: 600n, gain: 100n });
    expect(found!.rate).toBeCloseTo(7.7, 0);
  });

  it("counts a withdrawal as capital out", () => {
    const found = periodReturn(at("2025-12-31", 1000n), at("2026-12-31", 800n), [
      at("2026-06-30", -300n),
    ]);
    expect(found!.gain).toBe(100n);
  });

  it("handles a sale: a value of 0 and the price taken out the same day", () => {
    const found = periodReturn(at("2025-01-01", 1000n), at("2026-01-01", 0n), [
      at("2026-01-01", -1100n),
    ]);
    expect(found).toMatchObject({ capital: -1100n, gain: 100n });
    expect(found!.rate).toBeCloseTo(10, 6);
  });

  it("gives the gain but no rate when everything is lost", () => {
    const found = periodReturn(at("2025-01-01", 1000n), at("2026-01-01", 0n), []);
    expect(found).toMatchObject({ gain: -1000n, rate: null });
  });
});

describe("holdingPerformance", () => {
  it("starts with the acquisition, then goes from year to year", () => {
    const { total, years } = holdingPerformance(
      {
        acquisition: at("2024-01-01", 1000n),
        flows: [at("2025-06-01", -100n)],
        valuations: [at("2024-12-31", 1050n), at("2025-12-31", 1200n)],
      },
      "2026-06-30",
    );
    expect(years.map((y) => [y.year, y.from, y.opening, y.capital, y.gain])).toEqual([
      [2024, "2024-01-01", null, 1000n, 50n],
      [2025, "2024-12-31", 1050n, 100n, 50n],
    ]);
    expect(total).toMatchObject({ from: "2024-01-01", capital: 1100n, gain: 100n });
  });

  it("counts a first valuation older than every flow as the first capital in", () => {
    const { total, years } = holdingPerformance(
      {
        acquisition: null,
        flows: [at("2025-03-01", -500n)],
        valuations: [at("2025-01-01", 1000n), at("2026-01-01", 1650n)],
      },
      "2026-06-30",
    );
    expect(total).toMatchObject({ from: "2025-01-01", opening: 1000n, capital: 500n, gain: 150n });
    // The first value alone has nothing to measure: no line for 2025.
    expect(years.map((y) => y.year)).toEqual([2026]);
  });

  it("counts the payments when they come before any valuation", () => {
    const { total } = holdingPerformance(
      {
        acquisition: null,
        flows: [at("2025-01-01", -1000n)],
        valuations: [at("2026-01-01", 1040n)],
      },
      "2026-06-30",
    );
    expect(total).toMatchObject({ opening: null, capital: 1000n, gain: 40n });
    expect(total!.rate).toBeCloseTo(4, 6);
  });

  it("has nothing to say without a valuation, or with only the one it starts from", () => {
    const none = { total: null, years: [] };
    const of = (valuations: { date: string; amount: bigint }[]) =>
      holdingPerformance({ acquisition: null, flows: [], valuations }, "2026-06-30");
    expect(of([])).toEqual(none);
    expect(of([at("2025-01-01", 10n)])).toEqual(none);
  });
});

describe("allocateAmount", () => {
  const key = (holdingId: string, result: bigint) => ({ holdingId, result });
  const shares = (map: Map<string, bigint>) => Object.fromEntries(map);

  it("follows the net results, a deficit taking a negative share", () => {
    expect(shares(allocateAmount(-600n, [key("a", 4000n), key("b", -1000n)]))).toEqual({
      a: -800n,
      b: 200n,
    });
  });

  it("adds up to the amount whatever the rounding", () => {
    const map = allocateAmount(-100n, [key("a", 1n), key("b", 1n), key("c", 1n)]);
    expect([...map.values()].reduce((sum, v) => sum + v, 0n)).toBe(-100n);
  });

  it("falls back to the holdings in profit, then to equal shares", () => {
    expect(shares(allocateAmount(-100n, [key("a", 500n), key("b", -900n)]))).toEqual({
      a: -100n,
      b: 0n,
    });
    expect(shares(allocateAmount(-100n, [key("a", 0n), key("b", -900n)]))).toEqual({
      a: -50n,
      b: -50n,
    });
  });

  it("takes the percentages entered over the results", () => {
    const percents = [
      { holdingId: "a", percent: "70" },
      { holdingId: "b", percent: "30" },
    ];
    expect(shares(allocateAmount(-1000n, [key("a", -1n), key("b", 9n)], percents))).toEqual({
      a: -700n,
      b: -300n,
    });
  });
});

describe("fullPerformance", () => {
  // 100 of one's own and 900 borrowed; 150 paid and 50 of rent each year.
  const movements = [
    at("2025-01-01", 1000n),
    at("2025-01-01", -900n),
    at("2025-06-30", 150n),
    at("2025-06-30", -50n),
    at("2026-06-30", 150n),
    at("2026-06-30", -50n),
  ];

  it("measures one's own money against the value less the debt", () => {
    const { total } = fullPerformance(
      {
        values: [at("2026-12-31", 330n)],
        movements,
        start: null,
        began: "2025-01-01",
        coveredFrom: "2024-12-31",
      },
      "2026-12-31",
    );
    expect(total).toMatchObject({ opening: null, capital: 300n, gain: 30n });
    expect(total!.rate).toBeGreaterThan(0);
  });

  it("starts at the first value covered for a holding older than the journal", () => {
    const { total, years } = fullPerformance(
      {
        values: [at("2024-12-31", 90n), at("2025-12-31", 200n), at("2026-12-31", 330n)],
        movements,
        start: null,
        began: "2025-01-01",
        coveredFrom: "2025-12-31",
      },
      "2026-12-31",
    );
    expect(total).toMatchObject({ from: "2025-12-31", opening: 200n, capital: 100n, gain: 30n });
    expect(years.map((y) => y.year)).toEqual([2026]);
  });

  it("has nothing without a value the journal covers", () => {
    expect(
      fullPerformance(
        {
          values: [at("2024-12-31", 90n)],
          movements,
          start: null,
          began: "2025-01-01",
          coveredFrom: "2025-12-31",
        },
        "2026-12-31",
      ),
    ).toEqual({ total: null, years: [] });
  });
});

describe("holdingYears", () => {
  const entry = (year: number, subCategoryId: string, amount: bigint) => ({
    year,
    subCategoryId,
    amount,
  });

  it("adds up a year: capital, income and costs, then the shares of the shared categories", () => {
    const found = holdingYears(
      {
        holdings: [
          {
            id: "a",
            capital: [entry(2025, "repaid", -500n), entry(2025, "lent", 100n)],
            income: [entry(2025, "rent", 1000n), entry(2025, "charges", -310n)],
            acquisition: at("2025-01-01", 50n),
          },
          { id: "b", capital: [], income: [entry(2025, "rent", -230n)], acquisition: null },
        ],
        allocations: [
          {
            categoryId: "tax",
            holdingIds: ["a", "b"],
            amounts: new Map([[2025, -92n]]),
            years: [],
          },
        ],
      },
      [2025],
    );
    // 690 and -230: the tax of 92 is 138 for the first, 46 less for the second.
    // 400 of capital and 50 of acquisition, less the 552 it brought.
    expect(found.get("a")![0]).toMatchObject({
      shared: [{ categoryId: "tax", amount: -138n }],
      acquisition: -50n,
      result: 552n,
      effort: -102n,
    });
    expect(found.get("b")![0]).toMatchObject({
      shared: [{ categoryId: "tax", amount: 46n }],
      result: -184n,
      effort: 184n,
    });
  });
});
