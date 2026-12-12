import { parseAmount, type CategoryMonths } from "@cash-scout/domain";
import { useQuery } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { api, unwrap } from "./api";

const yearEndpoint = api.books[":bookId"].budgets.$get;
/** The budgets of a year, and what the journal holds per category and month. */
export type BudgetYear = InferResponseType<typeof yearEndpoint, 200>;
export type CategoryBudgetRow = BudgetYear["budgets"][number];

export function useBudgetYear(bookId: string, year: number, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["books", bookId, "budgets", "year", year],
    queryFn: () => unwrap(yearEndpoint({ param: { bookId }, query: { year: String(year) } })),
  });
}

/**
 * What each category holds in a year, month by month, in minor units: its
 * budget (the grid plus the planned amounts of its entries) and what is
 * reconciled, both read with the sign of its nature.
 */
export function categoryMonths(data: BudgetYear): CategoryMonths[] {
  const read = (values: readonly string[] | undefined) =>
    Array.from({ length: 12 }, (_, m) => {
      const value = values?.[m];
      return value ? parseAmount(value, data.bookCurrency).minor : 0n;
    });
  const ids = new Set([...data.budgets, ...data.journal].map((c) => c.categoryId));
  return [...ids].map((categoryId) => {
    const grid = read(data.budgets.find((b) => b.categoryId === categoryId)?.months);
    const held = data.journal.find((j) => j.categoryId === categoryId);
    const planned = read(held?.planned);
    return {
      categoryId,
      budget: grid.map((amount, m) => amount + planned[m]!),
      reconciled: read(held?.reconciled),
    };
  });
}
