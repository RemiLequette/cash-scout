import { readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { createHarness } from "../test/harness.js";

const h = createHarness();
afterAll(() => h.sql.end());

/** The example book of the repository (see docs/demo.md): it must stay importable. */
const example: unknown = JSON.parse(
  readFileSync(new URL("../../../examples/famille-exemple.json", import.meta.url), "utf8"),
);

async function json<T>(response: Response | Promise<Response>, status = 200): Promise<T> {
  const res = await response;
  expect(res.status, await res.clone().text()).toBe(status);
  return (await res.json()) as T;
}

describe("the example book", () => {
  it("imports, and what it shows holds together", async () => {
    const owner = await h.signedInUser();
    const { id } = await json<{ id: string }>(owner.request("POST", "/books/import", example), 201);
    const at = (path: string) => `/books/${id}${path}`;

    // A demo book: it is shown at the date its story is told.
    const book = await json<{ demoDate: string | null }>(owner.request("GET", at("")));
    expect(book.demoDate).toBe("2026-11-29");

    const journal = await json<{ total: number }>(owner.request("GET", at("/journal?limit=1")));
    expect(journal.total).toBeGreaterThan(1000);

    // The year dashboard and the net worth read it, in the book currency.
    const worth = await json<{
      years: number[];
      unconverted: string[];
      loans: { amounts: string[] }[];
      holdings: { amounts: string[] }[];
    }>(owner.request("GET", at("/net-worth?today=2026-11-29")));
    expect(worth.years).toEqual([2023, 2024, 2025, 2026, 2027]);
    expect(worth.unconverted).toEqual([]);
    expect(worth.loans).toHaveLength(4);
    expect(worth.holdings).toHaveLength(6);

    // The journal agrees with the schedules of both loans.
    const loans = await json<{ name: string; check: { flagged: boolean } | null }[]>(
      owner.request("GET", at("/loans?date=2026-11-29")),
    );
    expect(loans).toHaveLength(4);
    expect(loans.filter((loan) => loan.check?.flagged)).toEqual([]);

    // The returns it shows: every holding has one, and the rented flat is in
    // deficit, so it takes a negative share of the tax on rents.
    const returns = await json<{
      holdings: {
        total: { rate: number | null } | null;
        full: { total: { rate: number | null } | null } | null;
        years: { year: number; result: string; shared: { amount: string }[] }[];
      }[];
    }>(owner.request("GET", at("/holdings/returns?today=2026-11-29")));
    expect(returns.holdings.filter((x) => (x.full?.total ?? x.total)?.rate != null)).toHaveLength(
      6,
    );
    const of2025 = returns.holdings.flatMap((x) => x.years.filter((y) => y.year === 2025));
    expect(
      of2025.filter((y) => Number(y.result) < 0 && y.shared.some((s) => Number(s.amount) > 0)),
    ).toHaveLength(1);

    // A statement is still waiting for its review.
    const batches = await json<{ toReview: number }[]>(
      owner.request("GET", at("/statements/batches")),
    );
    expect(batches.map((batch) => batch.toReview).sort()).toEqual([0, 6]);
    // Importing some two thousand entries takes a few seconds.
  }, 30_000);
});
