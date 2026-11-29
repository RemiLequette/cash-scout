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
    expect(worth.loans).toHaveLength(2);
    expect(worth.holdings).toHaveLength(5);

    // The journal agrees with the schedules of both loans.
    const loans = await json<{ name: string; check: { flagged: boolean } | null }[]>(
      owner.request("GET", at("/loans?date=2026-11-29")),
    );
    expect(loans).toHaveLength(2);
    expect(loans.filter((loan) => loan.check?.flagged)).toEqual([]);

    // A statement is still waiting for its review.
    const batches = await json<{ toReview: number }[]>(
      owner.request("GET", at("/statements/batches")),
    );
    expect(batches.map((batch) => batch.toReview).sort()).toEqual([0, 6]);
  });
});
