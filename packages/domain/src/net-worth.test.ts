import { describe, expect, it } from "vitest";
import type { LoanEvent, LoanTerms } from "./loan.js";
import { balancesAt, debtsAt, holdingValueAt, netWorthRows, periodEnd } from "./net-worth.js";

describe("periodEnd", () => {
  it("is the last day of the month", () => {
    expect(periodEnd({ year: 2024, month: 2 })).toBe("2024-02-29");
    expect(periodEnd({ year: 2025, month: 12 })).toBe("2025-12-31");
  });
});

describe("balancesAt", () => {
  it("adds the entries up to the period and the budget lines of its year only", () => {
    const entries = [
      { year: 2024, month: 3, amount: 100n },
      { year: 2025, month: 1, amount: 50n },
      { year: 2025, month: 6, amount: -20n },
    ];
    const lines = [
      { year: 2024, month: 5, amount: -7n },
      { year: 2025, month: 2, amount: -3n },
    ];
    const periods = [
      { year: 2024, month: 4 },
      { year: 2024, month: 12 },
      { year: 2025, month: 1 },
      { year: 2025, month: 12 },
    ];
    expect(balancesAt(1000n, entries, lines, periods)).toEqual([1100n, 1093n, 1150n, 1127n]);
  });
});

describe("holdingValueAt", () => {
  const values = [
    { date: "2023-12-31", amount: 300n },
    { date: "2022-06-30", amount: 200n },
  ];
  const acquisition = { date: "2020-03-15", amount: 150n };

  it("is the last valuation by the date", () => {
    expect(holdingValueAt(values, acquisition, "2022-12-31")).toBe(200n);
    expect(holdingValueAt(values, acquisition, "2023-12-31")).toBe(300n);
    expect(holdingValueAt(values, acquisition, "2030-01-01")).toBe(300n);
  });

  it("is the acquisition cost before the first valuation, nothing before that", () => {
    expect(holdingValueAt(values, acquisition, "2021-12-31")).toBe(150n);
    expect(holdingValueAt(values, acquisition, "2019-12-31")).toBe(0n);
    expect(holdingValueAt(values, null, "2021-12-31")).toBe(0n);
  });

  it("is nothing once valued at 0", () => {
    const sold = [...values, { date: "2024-05-01", amount: 0n }];
    expect(holdingValueAt(sold, acquisition, "2024-12-31")).toBe(0n);
  });
});

describe("debtsAt", () => {
  const loan: LoanTerms = {
    amount: 1_200_000n,
    rate: "0",
    term: 12,
    start: "2025-02-05",
    insuranceMode: "none",
    insuranceRate: "0",
    insuranceSeparate: false,
    insuranceAccountId: null,
    deferralMode: "interest",
  };

  it("owes nothing before the release, a month before the first payment, nor once repaid", () => {
    const dates = ["2024-12-31", "2025-01-05", "2025-01-31", "2025-02-28", "2026-12-31"];
    expect(debtsAt(loan, [], dates)).toEqual([0n, 1_200_000n, 1_200_000n, 1_100_000n, 0n]);
  });

  it("owes what the drawdowns have released", () => {
    const events: LoanEvent[] = [
      { date: "2025-01-10", kind: "drawdown", amount: 600_000n, keeps: "term" },
      { date: "2025-05-10", kind: "drawdown", amount: 600_000n, keeps: "term" },
    ];
    const [before, first, second] = debtsAt(loan, events, [
      "2025-01-01",
      "2025-01-31",
      "2025-05-31",
    ]);
    expect(before).toBe(0n);
    expect(first).toBe(600_000n);
    expect(second).toBeGreaterThan(600_000n);
  });
});

describe("netWorthRows", () => {
  const assets = [
    { kind: "holding" as const, id: "flat", typeId: "property", amounts: [900n, 1000n] },
    { kind: "account" as const, id: "livret", typeId: "savings", amounts: [100n, 120n] },
    { kind: "account" as const, id: "current", typeId: null, amounts: [50n, -10n] },
    { kind: "holding" as const, id: "gone", typeId: "property", amounts: [0n, 0n] },
  ];
  const debts = [
    { id: "mortgage", amounts: [600n, 500n] },
    { id: "ended", amounts: [0n, 0n] },
  ];

  it("blocks by type in the order given, then untyped accounts, totals and debts", () => {
    const rows = netWorthRows(["savings", "unused", "property"], assets, debts, 2);
    expect(rows.map((r) => [r.key, r.parentKey, r.amounts])).toEqual([
      ["type:savings", null, [100n, 120n]],
      ["account:livret", "type:savings", [100n, 120n]],
      ["type:property", null, [900n, 1000n]],
      ["holding:flat", "type:property", [900n, 1000n]],
      ["untyped", null, [50n, -10n]],
      ["account:current", "untyped", [50n, -10n]],
      ["owned", null, [1050n, 1110n]],
      ["loans", null, [-600n, -500n]],
      ["loan:mortgage", "loans", [-600n, -500n]],
      ["net", null, [450n, 610n]],
    ]);
  });

  it("is empty when there is nothing", () => {
    expect(netWorthRows(["property"], [], [], 2)).toEqual([]);
  });
});
