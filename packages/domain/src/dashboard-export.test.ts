import { describe, expect, it } from "vitest";
import { dashboardLines } from "./dashboard.js";
import { dashboardFacts, dashboardTerms } from "./dashboard-export.js";

const structure = {
  groups: [{ id: "home" }, { id: "energy", parentId: "home" }],
  categories: [
    { id: "pay", groupId: null, natureId: "income" },
    { id: "power", groupId: "energy", natureId: "spending" },
  ],
  subCategories: [
    { id: "salary", categoryId: "pay" },
    { id: "gas", categoryId: "power" },
  ],
};
const lines = {
  natures: [
    { id: "income", transfer: false, sign: 1 as const, position: 1 },
    { id: "spending", transfer: false, sign: -1 as const, position: 2 },
  ],
  balances: [{ id: "left", natureIds: ["income", "spending"], position: 3 }],
};
const budget = [0n, 0n, -50n, 0n, 0n, 0n, 0n, 0n, 0n, 0n, 0n, 0n];
const rows = dashboardLines(
  structure,
  lines,
  [
    { subCategoryId: "salary", month: 1, total: 1000n },
    { subCategoryId: "gas", month: 1, total: -300n },
  ],
  [{ categoryId: "power", months: budget }],
);

describe("dashboardTerms", () => {
  it("rebuilds every total from the rows it adds up", () => {
    const terms = dashboardTerms(rows, lines);
    const byKey = new Map(rows.map((r) => [r.key, r]));
    expect(terms.size).toBe(7);
    for (const [key, parts] of terms) {
      const sums = byKey
        .get(key)!
        .months.map((_, i) =>
          parts.reduce((sum, p) => sum + byKey.get(p.key)!.months[i]! * BigInt(p.sign), 0n),
        );
      expect(sums).toEqual(byKey.get(key)!.months);
    }
  });
});

describe("dashboardFacts", () => {
  it("gives each sub-category and budget month with what is above it", () => {
    expect(dashboardFacts(rows)).toEqual([
      {
        natureId: "income",
        groupIds: [],
        categoryId: "pay",
        subCategoryId: "salary",
        month: 1,
        amount: 1000n,
      },
      {
        natureId: "spending",
        groupIds: ["home", "energy"],
        categoryId: "power",
        subCategoryId: "gas",
        month: 1,
        amount: 300n,
      },
      {
        natureId: "spending",
        groupIds: ["home", "energy"],
        categoryId: "power",
        subCategoryId: null,
        month: 3,
        amount: 50n,
      },
    ]);
  });
});
