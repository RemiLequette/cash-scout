import type { DashboardLines, DashboardRow } from "./dashboard.js";

/** A row a total adds up, and the sign it is added with. */
export interface DashboardTerm {
  key: string;
  sign: 1 | -1;
}

/**
 * What each total of the dashboard adds up, by row key, to write it as a
 * formula. A nature, a group or a category adds the rows right under it. A
 * balance adds its natures as they were entered, so each one's display sign is
 * undone. A row that is not in the map holds figures of its own.
 */
export function dashboardTerms(
  rows: readonly DashboardRow[],
  lines: DashboardLines,
): Map<string, DashboardTerm[]> {
  const terms = new Map<string, DashboardTerm[]>();
  const add = (key: string, term: DashboardTerm) =>
    terms.set(key, [...(terms.get(key) ?? []), term]);
  for (const row of rows) {
    if (row.parentKey !== null) add(row.parentKey, { key: row.key, sign: 1 });
  }
  for (const balance of lines.balances) {
    for (const nature of lines.natures) {
      if (!balance.natureIds.includes(nature.id)) continue;
      const row = rows.find((r) => r.kind === "nature" && r.id === nature.id);
      if (row) add(`balance:${balance.id}`, { key: row.key, sign: nature.sign < 0 ? -1 : 1 });
    }
  }
  return terms;
}

/** One figure of the dashboard with everything above it, for a pivot table. */
export interface DashboardFact {
  natureId: string;
  /** The groups around the category, the outermost first. */
  groupIds: string[];
  categoryId: string;
  /** None for a budget line. */
  subCategoryId: string | null;
  /** 1 to 12. */
  month: number;
  amount: bigint;
}

/** The sub-categories and Budget lines of the dashboard, one fact per month that holds something. */
export function dashboardFacts(rows: readonly DashboardRow[]): DashboardFact[] {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  return rows.flatMap((row) => {
    if (row.kind !== "sub" && row.kind !== "budget") return [];
    let natureId = "";
    let categoryId = "";
    const groupIds: string[] = [];
    for (let at = byKey.get(row.parentKey ?? ""); at; at = byKey.get(at.parentKey ?? "")) {
      if (at.kind === "category") categoryId = at.id;
      if (at.kind === "group") groupIds.unshift(at.id);
      if (at.kind === "nature") natureId = at.id;
    }
    const subCategoryId = row.kind === "sub" ? row.id : null;
    return row.months.flatMap((amount, index) =>
      amount === 0n
        ? []
        : [{ natureId, groupIds, categoryId, subCategoryId, month: index + 1, amount }],
    );
  });
}
