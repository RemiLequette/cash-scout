import { afterAll, describe, expect, it } from "vitest";
import { createHarness, defaultNature, household, type DefaultNature } from "../test/harness.js";

const h = createHarness();
afterAll(() => h.sql.end());

interface Period {
  from: string;
  to: string;
  opening: string | null;
  closing: string;
  capital: string;
  gain: string;
  rate: number | null;
}
interface Amount {
  categoryId: string;
  amount: string;
}
interface SubAmount {
  subCategoryId: string;
  amount: string;
}
interface Year {
  year: number;
  capital: SubAmount[];
  categories: SubAmount[];
  shared: Amount[];
  result: string;
  effort: string;
  value: string | null;
  debt: string | null;
  net: string | null;
  gain: string | null;
}
interface Returns {
  holdings: {
    id: string;
    total: Period | null;
    periods: (Period & { year: number })[];
    years: Year[];
    full: {
      total: Period | null;
      values: { date: string; amount: string }[];
      movements: { date: string; amount: string }[];
    } | null;
  }[];
  unconverted: string[];
}

async function json<T>(response: Response | Promise<Response>, status = 200): Promise<T> {
  const res = await response;
  expect(res.status, await res.clone().text()).toBe(status);
  return (await res.json()) as T;
}

/**
 * Two flats sharing a tax, the first financed by a loan: only what the journal
 * has of it counts, not what its schedule says.
 */
async function setup() {
  const owner = await h.signedInUser();
  const { id: bookId } = await json<{ id: string }>(
    owner.request("POST", "/books", household),
    201,
  );
  const url = (path: string) => `/books/${bookId}${path}`;
  const post = <T = unknown>(path: string, body: unknown, expected = 201) =>
    json<T & { id: string }>(owner.request("POST", url(path), body), expected);
  const group = await post("/reference/groups", { names: { fr: "Patrimoine" } });
  const category = async (code: string, kind: DefaultNature) => {
    const found = await post("/reference/categories", {
      groupId: group.id,
      code,
      natureId: await defaultNature(owner, bookId, kind),
      names: { fr: code },
    });
    const sub = await post("/reference/sub-categories", {
      categoryId: found.id,
      names: { fr: code },
    });
    return { id: found.id, sub: sub.id };
  };
  const purchaseA = await category("E01", "saving");
  const purchaseB = await category("E02", "saving");
  const works = await category("E03", "saving");
  const rentA = await category("R01", "income");
  const rentB = await category("R02", "income");
  const loanCosts = await category("C01", "expense");
  const tax = await category("C02", "expense");
  const account = await post("/reference/accounts", { names: { fr: "Courant" }, currency: "EUR" });
  const type = await post("/reference/holding-types", { names: { fr: "Immobilier" } });
  const loan = await post("/loans", {
    name: "Prêt",
    amount: "1200",
    rate: "0",
    term: 12,
    start: "2025-01-05",
    accountId: account.id,
    capitalSubCategoryId: purchaseA.sub,
    interestSubCategoryId: loanCosts.sub,
    insuranceMode: "initial",
    insuranceRate: "12",
    insuranceSubCategoryId: loanCosts.sub,
  });
  const a = await post("/holdings", {
    names: { fr: "A" },
    typeId: type.id,
    subCategories: [
      { subCategoryId: rentA.sub, role: "income" },
      { subCategoryId: loanCosts.sub, role: "income" },
      { subCategoryId: purchaseA.sub, role: "capital" },
      { subCategoryId: works.sub, role: "capital" },
    ],
    loanIds: [loan.id],
    acquisitionDate: "2024-12-31",
    acquisitionCost: "10000",
  });
  const b = await post("/holdings", {
    names: { fr: "B" },
    typeId: type.id,
    subCategories: [
      { subCategoryId: rentB.sub, role: "income" },
      { subCategoryId: purchaseB.sub, role: "capital" },
    ],
  });
  await post("/holdings/allocations", { categoryId: tax.id, holdingIds: [a.id, b.id] });
  const entry = (subCategoryId: string, date: string, amount: string) =>
    post("/journal", { date, accountId: account.id, subCategoryId, description: "", amount });
  const value = (id: string, date: string, amount: string) =>
    post(`/holdings/${id}/valuations`, { date, value: amount });
  return {
    owner,
    url,
    a,
    b,
    rentA,
    rentB,
    loanCosts,
    tax,
    purchaseA,
    purchaseB,
    works,
    entry,
    value,
  };
}

describe("returns", () => {
  it("gives the performance between valuations and the yearly figures", async () => {
    const s = await setup();
    await s.entry(s.rentA.sub, "2025-03-01", "1000");
    await s.entry(s.rentB.sub, "2025-03-01", "-200");
    // The loan's payment as the journal has it, interest and capital: the
    // schedule's 144 of insurance and 1200 repaid are not what was paid.
    await s.entry(s.loanCosts.sub, "2025-01-05", "-12");
    await s.entry(s.purchaseA.sub, "2025-01-05", "-100");
    await s.entry(s.tax.sub, "2025-09-15", "-70");
    // A payment into B before any value, then works on A.
    await s.entry(s.purchaseB.sub, "2025-01-10", "-5000");
    await s.entry(s.works.sub, "2025-06-01", "-500");
    // Later than the day asked: not counted.
    await s.entry(s.rentA.sub, "2026-02-01", "999");
    await s.value(s.a.id, "2025-12-31", "11000");
    await s.value(s.b.id, "2025-12-31", "5100");

    const returns = await json<Returns>(
      s.owner.request("GET", s.url("/holdings/returns?today=2026-01-31")),
    );
    expect(returns.unconverted).toEqual([]);
    const of = (id: string) => returns.holdings.find((x) => x.id === id)!;

    // A is financed: measured with what is left to repay only.
    expect(of(s.a.id).total).toBeNull();
    expect(of(s.b.id).periods).toEqual([
      expect.objectContaining({ year: 2025, from: "2025-01-10", gain: "100.00" }),
    ]);

    // All included: 10000 of acquisition, 600 of capital, 12 of costs, 1000 of
    // rent and 87.76 of tax. The loan is repaid by then.
    expect(of(s.a.id).full!.total).toMatchObject({
      opening: null,
      closing: "11000.00",
      capital: "9699.76",
      gain: "1300.24",
    });
    // B: 5000 paid in, 200 of costs, less its tax saved.
    expect(of(s.b.id).full!.total).toMatchObject({ capital: "5182.24", gain: "-82.24" });

    const [a2025, a2026] = of(s.a.id).years;
    expect(a2025).toMatchObject({
      year: 2025,
      result: "900.24",
      effort: "-300.24",
      value: "11000.00",
      debt: "0.00",
      net: "11000.00",
      // What is owned, less the acquisition and the capital put in.
      gain: "400.00",
    });
    expect(a2025!.capital.map((c) => c.amount).sort()).toEqual(["-100.00", "-500.00"]);
    // A earns 988 and B -200: A pays more than the whole tax, B less than nothing.
    const shares = [a2025!, of(s.b.id).years[0]!].map((year) => year.shared[0]!.amount);
    expect(shares).toEqual(["-87.76", "17.76"]);
    expect(a2026).toMatchObject({ year: 2026, categories: [], result: "0.00", value: null });
  });

  it("is read by members only", async () => {
    const s = await setup();
    const other = await h.signedInUser();
    await json(other.request("GET", s.url("/holdings/returns?today=2026-01-31")), 404);
    await json(s.owner.request("GET", s.url("/holdings/returns?today=2026-01-31")));
  });
});
