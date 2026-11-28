import { afterAll, describe, expect, it } from "vitest";
import { createHarness, defaultNature, household } from "../test/harness.js";

const h = createHarness();
afterAll(() => h.sql.end());

interface Line {
  id: string;
  amounts: string[];
}
interface NetWorth {
  years: number[];
  periods: { year: number; month: number }[];
  accounts: (Line & { typeId: string | null })[];
  holdings: (Line & { typeId: string })[];
  loans: (Line & { name: string })[];
  unconverted: string[];
}

async function json<T>(response: Response | Promise<Response>, status = 200): Promise<T> {
  const res = await response;
  expect(res.status, await res.clone().text()).toBe(status);
  return (await res.json()) as T;
}

/** A EUR book with two accounts, entries over two years, a holding and two loans. */
async function setup() {
  const owner = await h.signedInUser();
  const { id: bookId } = await json<{ id: string }>(
    owner.request("POST", "/books", household),
    201,
  );
  const url = (path: string) => `/books/${bookId}${path}`;
  const post = <T = unknown>(path: string, body: unknown, expected = 201) =>
    json<T & { id: string }>(owner.request("POST", url(path), body), expected);
  const group = await post("/reference/groups", { names: { fr: "Tout" } });
  const category = await post("/reference/categories", {
    groupId: group.id,
    code: "C01",
    natureId: await defaultNature(owner, bookId, "expense"),
    names: { fr: "Courses" },
  });
  const sub = await post("/reference/sub-categories", {
    categoryId: category.id,
    names: { fr: "Courses" },
  });
  const type = await post("/reference/holding-types", { names: { fr: "Immobilier" } });
  const account = await post("/reference/accounts", { names: { fr: "Courant" }, currency: "EUR" });
  await post(`/reference/accounts/${account.id}/opening`, { opening: "1000" }, 200);
  const foreign = await post("/reference/accounts", { names: { fr: "Dollars" }, currency: "USD" });
  const entry = (date: string, amount: string) =>
    post("/journal", {
      date,
      accountId: account.id,
      subCategoryId: sub.id,
      description: "",
      amount,
    });
  await entry("2024-03-10", "-100");
  await entry("2025-06-10", "-200");
  const flat = await post("/holdings", {
    names: { fr: "Appartement" },
    typeId: type.id,
    categories: [],
    loanIds: [],
    acquisitionDate: "2024-01-15",
    acquisitionCost: "150000",
  });
  await post(`/holdings/${flat.id}/valuations`, { date: "2025-12-31", value: "180000" });
  const loanOf = (name: string, accountId: string) =>
    post("/loans", {
      name,
      amount: "12000",
      rate: "0",
      term: 12,
      start: "2025-02-05",
      accountId,
      capitalSubCategoryId: sub.id,
      interestSubCategoryId: sub.id,
    });
  const loan = await loanOf("Prêt", account.id);
  await loanOf("Dollar loan", foreign.id);
  const worth = (query: string) =>
    json<NetWorth>(owner.request("GET", url(`/net-worth?today=2025-08-01&${query}`)));
  return { owner, bookId, url, post, account, category, sub, type, flat, loan, worth };
}

describe("net worth", () => {
  it("gives every year: balances, holding values and what the loans owe", async () => {
    const s = await setup();
    const data = await s.worth("");
    expect(data.years).toEqual([2024, 2025]);
    expect(data.periods.map((p) => p.month)).toEqual([12, 12]);
    expect(data.accounts.find((a) => a.id === s.account.id)!.amounts).toEqual(["900.00", "700.00"]);
    // The acquisition cost until the first valuation.
    expect(data.holdings).toMatchObject([
      { id: s.flat.id, typeId: s.type.id, amounts: ["150000.00", "180000.00"] },
    ]);
    // Eleven of twelve payments by the end of 2025; released in January 2025.
    expect(data.loans).toMatchObject([{ id: s.loan.id, amounts: ["0.00", "1000.00"] }]);
    // No entry on the dollar account: no rate to convert its loan at.
    expect(data.unconverted).toEqual(["Dollar loan"]);
  });

  it("gives the months of a year with the balances of the year dashboard", async () => {
    const s = await setup();
    await s.post("/budgets", {
      categoryId: s.category.id,
      year: 2025,
      accountId: s.account.id,
      months: Array<string>(12).fill("100"),
    });
    const data = await s.worth("year=2025");
    expect(data.periods).toHaveLength(12);
    const dashboard = await json<{ balances: { accountId: string; ends: string[] }[] }>(
      s.owner.request("GET", s.url("/dashboard?year=2025&today=2025-08-01")),
    );
    expect(data.accounts.find((a) => a.id === s.account.id)!.amounts).toEqual(
      dashboard.balances.find((a) => a.accountId === s.account.id)!.ends,
    );
  });

  it("is read by members only", async () => {
    const s = await setup();
    const other = await h.signedInUser();
    const response = await other.request("GET", s.url("/net-worth?today=2025-08-01"));
    expect(response.status).toBe(404);
  });
});
