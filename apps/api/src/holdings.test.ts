import { afterAll, describe, expect, it } from "vitest";
import { createHarness, defaultNature, household, type DefaultNature } from "../test/harness.js";
import type { BookArchive } from "./archive/export.js";

const h = createHarness();
afterAll(() => h.sql.end());

interface Valuation {
  id: string;
  version: number;
  date: string;
  value: string;
  note: string;
}
interface Holding {
  id: string;
  version: number;
  typeId: string;
  archived: boolean;
  acquisitionDate: string | null;
  acquisitionCost: string | null;
  subCategories: { subCategoryId: string; role: string }[];
  loanIds: string[];
  last: Valuation | null;
  current: Valuation | null;
  previous: Valuation | null;
  due: boolean;
}
interface Allocation {
  id: string;
  version: number;
  categoryId: string;
  holdingIds: string[];
  years: { year: number; shares: { holdingId: string; percent: string }[] }[];
}

async function json<T>(response: Response | Promise<Response>, status = 200): Promise<T> {
  const res = await response;
  expect(res.status, await res.clone().text()).toBe(status);
  return (await res.json()) as T;
}

async function status(response: Response | Promise<Response>, expected: number) {
  const res = await response;
  expect(res.status, await res.clone().text()).toBe(expected);
}

/** A EUR book with categories, an account, two holding types and a loan. */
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
  const category = async (code: string, kind: DefaultNature, name: string) =>
    post<{ id: string }>("/reference/categories", {
      groupId: group.id,
      code,
      natureId: await defaultNature(owner, bookId, kind),
      names: { fr: name },
    });
  const purchase = await category("E01", "saving", "Achat");
  const rent = await category("R01", "income", "Loyers");
  const costs = await category("C01", "expense", "Charges");
  const tax = await category("C02", "expense", "Impôt");
  const moves = await category("T01", "transfer", "Virements");
  const sub = (categoryId: string, name: string) =>
    post<{ id: string }>("/reference/sub-categories", { categoryId, names: { fr: name } });
  const purchaseSub = await sub(purchase.id, "Apport");
  const rentSub = await sub(rent.id, "Loyer");
  const interestSub = await sub(costs.id, "Intérêts");
  const costsSub = interestSub;
  const taxSub = await sub(tax.id, "Impôt sur les loyers");
  const movesSub = await sub(moves.id, "Virement interne");
  const account = await post<{ id: string }>("/reference/accounts", {
    names: { fr: "Courant" },
    currency: "EUR",
  });
  const property = await post<{ id: string }>("/reference/holding-types", {
    names: { fr: "Immobilier" },
    frequency: 12,
  });
  const insurance = await post<{ id: string }>("/reference/holding-types", {
    names: { fr: "Assurance-vie" },
    frequency: 3,
  });
  const loan = await post<{ id: string }>("/loans", {
    name: "Prêt",
    amount: "100000",
    rate: "3",
    term: 120,
    start: "2026-01-05",
    accountId: account.id,
    capitalSubCategoryId: purchaseSub.id,
    interestSubCategoryId: interestSub.id,
  });

  const holding = (changes: Record<string, unknown> = {}) => ({
    names: { fr: "Appartement" },
    typeId: property.id,
    subCategories: [],
    loanIds: [],
    ...changes,
  });
  const create = (changes: Record<string, unknown> = {}, expected = 201) =>
    post<Holding>("/holdings", holding(changes), expected);
  const holdings = (date = "2026-06-30") =>
    json<Holding[]>(owner.request("GET", url(`/holdings?date=${date}`)));
  const value = (id: string, date: string, amount: string, note = "") =>
    post<Valuation>(`/holdings/${id}/valuations`, { date, value: amount, note });
  const entry = (subCategoryId: string, date: string, amount: string) =>
    post("/journal", { date, accountId: account.id, subCategoryId, description: "", amount });

  return {
    owner,
    bookId,
    url,
    post,
    purchase,
    rent,
    costs,
    tax,
    moves,
    purchaseSub,
    rentSub,
    costsSub,
    taxSub,
    movesSub,
    account,
    property,
    insurance,
    loan,
    holding,
    create,
    holdings,
    value,
    entry,
  };
}

describe("holding types", () => {
  it("are reference data: named per language, ordered, archived, never deleted in use", async () => {
    const s = await setup();
    const reference = await json<{ holdingTypes: { id: string; position: number }[] }>(
      s.owner.request("GET", s.url("/reference")),
    );
    expect(reference.holdingTypes.map((t) => t.id)).toEqual([s.property.id, s.insurance.id]);

    await status(
      s.owner.request("POST", s.url("/reference/holding-types/reorder"), {
        ids: [s.insurance.id, s.property.id],
      }),
      204,
    );
    const after = await json<{ holdingTypes: { id: string }[] }>(
      s.owner.request("GET", s.url("/reference")),
    );
    expect(after.holdingTypes.map((t) => t.id)).toEqual([s.insurance.id, s.property.id]);

    // A name in the book's default language is required, a frequency is positive.
    await s.post("/reference/holding-types", { names: { en: "Cash" } }, 400);
    await s.post("/reference/holding-types", { names: { fr: "X" }, frequency: 0 }, 400);

    await s.create();
    await status(
      s.owner.request("DELETE", s.url(`/reference/holding-types/${s.property.id}`)),
      409,
    );
    await status(
      s.owner.request("PATCH", s.url(`/reference/holding-types/${s.property.id}`), {
        archived: true,
      }),
      200,
    );
    // An archived type cannot be chosen again.
    await s.create({}, 400);
    const unused = await s.post<{ id: string }>("/reference/holding-types", {
      names: { fr: "Vide" },
    });
    await status(s.owner.request("DELETE", s.url(`/reference/holding-types/${unused.id}`)), 204);
  });

  it("can be given to an account, which stays a bank account", async () => {
    const s = await setup();
    const patch = (body: unknown) =>
      s.owner.request("PATCH", s.url(`/reference/accounts/${s.account.id}`), body);
    const typed = await json<{ holdingTypeId: string | null }>(
      patch({ holdingTypeId: s.insurance.id }),
    );
    expect(typed.holdingTypeId).toBe(s.insurance.id);
    await status(
      s.owner.request("DELETE", s.url(`/reference/holding-types/${s.insurance.id}`)),
      409,
    );
    expect(
      ((await json(patch({ holdingTypeId: null }))) as { holdingTypeId: unknown }).holdingTypeId,
    ).toBeNull();
    await status(patch({ holdingTypeId: crypto.randomUUID() }), 400);
    const created = await s.post<{ holdingTypeId: string }>("/reference/accounts", {
      names: { fr: "Livret" },
      currency: "EUR",
      holdingTypeId: s.insurance.id,
    });
    expect(created.holdingTypeId).toBe(s.insurance.id);
  });
});

describe("holdings", () => {
  it("lists sub-categories with a role, a sub-category belonging to one holding only", async () => {
    const s = await setup();
    const flat = await s.create({
      subCategories: [
        { subCategoryId: s.purchaseSub.id, role: "capital" },
        { subCategoryId: s.rentSub.id, role: "income" },
      ],
      acquisitionDate: "2010-05-01",
      acquisitionCost: "180000",
    });
    expect(flat.subCategories).toHaveLength(2);
    expect(flat.acquisitionCost).toBe("180000.00");

    // Another holding cannot take them; a transfer category is no flow of a holding.
    await s.create({ subCategories: [{ subCategoryId: s.rentSub.id, role: "income" }] }, 400);
    await s.create({ subCategories: [{ subCategoryId: s.movesSub.id, role: "capital" }] }, 400);
    await s.create({ acquisitionDate: "2010-05-01" }, 400);

    const other = await s.create({
      names: { fr: "Garage" },
      subCategories: [{ subCategoryId: s.costsSub.id, role: "income" }],
    });
    const changed = await json<Holding>(
      s.owner.request("PATCH", s.url(`/holdings/${other.id}`), {
        ...s.holding({ names: { fr: "Garage" }, subCategories: [] }),
        version: other.version,
      }),
    );
    expect(changed.subCategories).toEqual([]);
    await status(
      s.owner.request("PATCH", s.url(`/holdings/${other.id}`), {
        ...s.holding(),
        version: other.version,
      }),
      409,
    );
  });

  it("is financed by several loans, a loan financing one holding", async () => {
    const s = await setup();
    const flat = await s.create({ loanIds: [s.loan.id] });
    expect(flat.loanIds).toEqual([s.loan.id]);
    await s.create({ names: { fr: "Garage" }, loanIds: [s.loan.id] }, 400);
    const loans = await json<{ id: string; holdingId: string | null }[]>(
      s.owner.request("GET", s.url("/loans?date=2026-01-01")),
    );
    expect(loans[0]!.holdingId).toBe(flat.id);

    // The loan is changed as a whole without losing its holding.
    const loan = (
      await json<{ version: number }[]>(s.owner.request("GET", s.url("/loans?date=2026-01-01")))
    )[0]!;
    await status(
      s.owner.request("PATCH", s.url(`/loans/${s.loan.id}`), {
        name: "Prêt",
        amount: "100000",
        rate: "3",
        term: 120,
        start: "2026-01-05",
        accountId: s.account.id,
        capitalSubCategoryId: s.purchaseSub.id,
        interestSubCategoryId: s.purchaseSub.id,
        version: loan.version,
      }),
      200,
    );
    expect((await s.holdings())[0]!.loanIds).toEqual([s.loan.id]);

    const freed = await json<Holding>(
      s.owner.request("PATCH", s.url(`/holdings/${flat.id}`), {
        ...s.holding(),
        version: flat.version,
      }),
    );
    expect(freed.loanIds).toEqual([]);
  });

  it("is archived after a sale, and deleted only when nothing refers to it", async () => {
    const s = await setup();
    const flat = await s.create({ loanIds: [s.loan.id] });
    await status(s.owner.request("DELETE", s.url(`/holdings/${flat.id}`)), 409);

    const other = await s.create({ names: { fr: "Garage" } });
    await s.value(other.id, "2026-01-01", "1000");
    await status(s.owner.request("DELETE", s.url(`/holdings/${other.id}`)), 409);
    await s.value(other.id, "2026-06-01", "0", "Vendu");
    const archived = await json<Holding>(
      s.owner.request("POST", s.url(`/holdings/${other.id}/archive`), {
        archived: true,
        version: other.version,
      }),
    );
    expect(archived).toMatchObject({ archived: true, due: false });
    expect(archived.last).toMatchObject({ value: "0.00", note: "Vendu" });

    const empty = await s.create({ names: { fr: "Rien" } });
    await status(s.owner.request("DELETE", s.url(`/holdings/${empty.id}`)), 204);
  });
});

describe("valuations", () => {
  it("are one value a day, in the book currency, 0 after a sale", async () => {
    const s = await setup();
    const flat = await s.create();
    const first = await s.value(flat.id, "2026-01-10", "250000.50", "Agent");
    expect(first).toMatchObject({ value: "250000.50", note: "Agent" });
    await s.post(`/holdings/${flat.id}/valuations`, { date: "2026-01-10", value: "1" }, 409);
    await s.post(`/holdings/${flat.id}/valuations`, { date: "2026-01-11", value: "-1" }, 400);
    await s.post(`/holdings/${flat.id}/valuations`, { date: "2026-01-11", value: "1.234" }, 400);
    await s.value(flat.id, "2026-05-01", "260000");

    const patch = (valuation: Valuation, body: Record<string, unknown>) =>
      s.owner.request("PATCH", s.url(`/holdings/${flat.id}/valuations/${valuation.id}`), {
        date: valuation.date,
        value: valuation.value,
        note: valuation.note,
        version: valuation.version,
        ...body,
      });
    const edited = await json<Valuation>(patch(first, { value: "251000" }));
    expect(edited.value).toBe("251000.00");
    await status(patch(first, { value: "1" }), 409);
    await status(patch(edited, { date: "2026-05-01" }), 409);

    const detail = await json<{ valuations: Valuation[] }>(
      s.owner.request("GET", s.url(`/holdings/${flat.id}`)),
    );
    expect(detail.valuations.map((v) => v.date)).toEqual(["2026-05-01", "2026-01-10"]);
    await status(
      s.owner.request("DELETE", s.url(`/holdings/${flat.id}/valuations/${edited.id}`)),
      204,
    );
  });

  it("give the value at a date, and flag the holding due when it is stale", async () => {
    const s = await setup();
    const flat = await s.create();
    const policy = await s.create({ names: { fr: "Contrat" }, typeId: s.insurance.id });
    const never = await s.create({ names: { fr: "Voiture" }, typeId: s.property.id });
    await s.value(flat.id, "2026-01-10", "250000");
    await s.value(flat.id, "2026-05-01", "260000");
    await s.value(policy.id, "2026-01-10", "10000");

    const june = await s.holdings("2026-06-30");
    const byId = (id: string) => june.find((x) => x.id === id)!;
    expect(byId(flat.id).last).toMatchObject({ date: "2026-05-01", value: "260000.00" });
    expect(byId(flat.id).previous).toMatchObject({ date: "2026-05-01" });
    expect(byId(flat.id).current).toBeNull();
    // Valued yearly: not due. Valued every three months: due. Never valued: due.
    expect(byId(flat.id).due).toBe(false);
    expect(byId(policy.id).due).toBe(true);
    expect(byId(never.id).due).toBe(true);

    const on = await s.holdings("2026-05-01");
    expect(on.find((x) => x.id === flat.id)!.current).toMatchObject({ value: "260000.00" });
    expect(on.find((x) => x.id === flat.id)!.previous).toMatchObject({ date: "2026-01-10" });
  });

  it("takes a sub-category, not its whole category", async () => {
    const s = await setup();
    const sibling = await s.post<{ id: string }>("/reference/sub-categories", {
      categoryId: s.rent.id,
      names: { fr: "Loyer du garage" },
    });
    const flat = await s.create({
      subCategories: [{ subCategoryId: s.rentSub.id, role: "income" }],
    });
    // Its sibling is free for another holding, and its entries are not the flat's flows.
    await s.create({
      names: { fr: "Garage" },
      subCategories: [{ subCategoryId: sibling.id, role: "income" }],
    });
    await s.entry(s.rentSub.id, "2026-03-01", "800");
    await s.entry(sibling.id, "2026-03-02", "90");
    const { flows } = await json<{ flows: { amount: string }[] }>(
      s.owner.request("GET", s.url(`/holdings/${flat.id}`)),
    );
    expect(flows.map((f) => f.amount)).toEqual(["800.00"]);
  });

  it("come with the flows of the holding's sub-categories", async () => {
    const s = await setup();
    const flat = await s.create({
      subCategories: [
        { subCategoryId: s.purchaseSub.id, role: "capital" },
        { subCategoryId: s.rentSub.id, role: "income" },
      ],
    });
    await s.entry(s.purchaseSub.id, "2026-02-01", "-30000");
    await s.entry(s.rentSub.id, "2026-03-01", "800");
    const { flows } = await json<{ flows: { date: string; amount: string; role: string }[] }>(
      s.owner.request("GET", s.url(`/holdings/${flat.id}`)),
    );
    expect(flows.map((f) => [f.date, f.amount, f.role])).toEqual([
      ["2026-03-01", "800.00", "income"],
      ["2026-02-01", "-30000.00", "capital"],
    ]);
  });
});

describe("yields", () => {
  it("keeps the regime, the assumptions and the marks of a holding", async () => {
    const s = await setup();
    const regime = await s.post<{ id: string }>("/reference/tax-regimes", {
      names: { fr: "Nu" },
      gainTaxes: [{ name: "IR", rate: "19", allowances: [{ from: 6, to: 21, percent: "6" }] }],
    });
    const links = [
      { subCategoryId: s.rentSub.id, role: "income" },
      { subCategoryId: s.purchaseSub.id, role: "capital" },
    ];
    const flat = await s.create({ subCategories: links });
    const save = (body: Record<string, unknown>, expected = 200) =>
      json<Holding & { taxRegimeId: string; assumptions: Record<string, string | null> }>(
        s.owner.request("PUT", s.url(`/holdings/${flat.id}/assumptions`), body),
        expected,
      );

    const saved = await save({
      taxRegimeId: regime.id,
      assumptions: { purchaseDate: "2016-01-01", purchasePrice: "150000", rate: "5" },
      kinds: [{ subCategoryId: s.rentSub.id, kind: "rent" }],
      version: flat.version,
    });
    expect(saved.assumptions).toMatchObject({ rate: "5", salePrice: null });
    expect(saved.subCategories).toContainEqual({
      subCategoryId: s.rentSub.id,
      role: "income",
      kind: "rent",
    });

    // Only an income sub-category takes a mark.
    await save(
      {
        taxRegimeId: null,
        assumptions: {},
        kinds: [{ subCategoryId: s.purchaseSub.id, kind: "rent" }],
      },
      400,
    );
    // The holding form keeps the marks.
    const changed = await json<Holding>(
      s.owner.request("PATCH", s.url(`/holdings/${flat.id}`), s.holding({ subCategories: links })),
    );
    expect(changed.subCategories).toContainEqual(expect.objectContaining({ kind: "rent" }));
    await status(s.owner.request("DELETE", s.url(`/reference/tax-regimes/${regime.id}`)), 409);
  });
});

describe("outlook", () => {
  it("gives what is planned ahead and what the loans take and leave", async () => {
    const s = await setup();
    const flat = await s.create({
      subCategories: [{ subCategoryId: s.rentSub.id, role: "income" }],
      loanIds: [s.loan.id],
    });
    await s.entry(s.rentSub.id, "2026-03-05", "700");
    await s.entry(s.rentSub.id, "2027-03-05", "800");

    const returns = await json<{
      holdings: {
        id: string;
        outlook: {
          year: number;
          categories: { subCategoryId: string; amount: string }[];
          payments: string;
          debt: string;
        }[];
      }[];
    }>(s.owner.request("GET", s.url("/holdings/returns?today=2026-06-30")));
    const outlook = returns.holdings.find((h) => h.id === flat.id)!.outlook;

    expect(outlook.map((y) => y.year)).toEqual(Array.from({ length: 21 }, (_, i) => 2026 + i));
    expect(outlook[0]!.categories).toEqual([]);
    expect(outlook[1]!.categories).toEqual([{ subCategoryId: s.rentSub.id, amount: "800.00" }]);
    // 100 000 over ten years: paid off by 2036.
    expect(Number(outlook[1]!.payments)).toBeGreaterThan(11_000);
    expect(Number(outlook[1]!.debt)).toBeGreaterThan(80_000);
    expect(outlook[15]).toMatchObject({ payments: "0.00", debt: "0.00" });
  });
});

describe("allocated categories", () => {
  it("list the holdings that share a category, with percentages per year", async () => {
    const s = await setup();
    const flat = await s.create();
    const garage = await s.create({ names: { fr: "Garage" } });
    const body = (changes: Record<string, unknown> = {}) => ({
      categoryId: s.tax.id,
      holdingIds: [flat.id, garage.id],
      years: [
        {
          year: 2026,
          shares: [
            { holdingId: flat.id, percent: "70" },
            { holdingId: garage.id, percent: "30" },
          ],
        },
      ],
      ...changes,
    });
    const created = await s.post<Allocation>("/holdings/allocations", body());
    expect(created.holdingIds.sort()).toEqual([flat.id, garage.id].sort());
    expect(created.years[0]!.shares).toHaveLength(2);

    // Two holdings at least, percentages that add up, the category shared once.
    await s.post(
      "/holdings/allocations",
      body({ categoryId: s.costs.id, holdingIds: [flat.id] }),
      400,
    );
    await s.post(
      "/holdings/allocations",
      body({
        categoryId: s.costs.id,
        years: [
          {
            year: 2026,
            shares: [
              { holdingId: flat.id, percent: "70" },
              { holdingId: garage.id, percent: "20" },
            ],
          },
        ],
      }),
      400,
    );
    await s.post("/holdings/allocations", body(), 400);
    // A category that belongs to a holding cannot be shared, and the other way round.
    await s.create({ subCategories: [{ subCategoryId: s.rentSub.id, role: "income" }] });
    await s.post("/holdings/allocations", body({ categoryId: s.rent.id }), 400);
    await s.create(
      { names: { fr: "Cave" }, subCategories: [{ subCategoryId: s.taxSub.id, role: "income" }] },
      400,
    );

    const changed = await json<Allocation>(
      s.owner.request("PATCH", s.url(`/holdings/allocations/${created.id}`), {
        ...body({ years: [] }),
        version: created.version,
      }),
    );
    expect(changed.years).toEqual([]);
    const listed = await json<Allocation[]>(s.owner.request("GET", s.url("/holdings/allocations")));
    expect(listed).toHaveLength(1);

    // What is shared holds the holdings and the category.
    await status(s.owner.request("DELETE", s.url(`/holdings/${flat.id}`)), 409);
    await status(s.owner.request("DELETE", s.url(`/reference/categories/${s.tax.id}`)), 409);
    await status(s.owner.request("DELETE", s.url(`/holdings/allocations/${created.id}`)), 204);
    await status(s.owner.request("DELETE", s.url(`/holdings/${flat.id}`)), 204);
  });
});

describe("book export", () => {
  it("carries the holdings, their links and their valuations into a copy", async () => {
    const s = await setup();
    const flat = await s.create({
      subCategories: [{ subCategoryId: s.rentSub.id, role: "income" }],
      loanIds: [s.loan.id],
      acquisitionDate: "2010-05-01",
      acquisitionCost: "180000",
    });
    const garage = await s.create({ names: { fr: "Garage" } });
    await s.value(flat.id, "2026-01-10", "250000", "Agent");
    const regime = await s.post("/reference/tax-regimes", { names: { fr: "Nu" } });
    await s.owner.request("PUT", s.url(`/holdings/${flat.id}/assumptions`), {
      taxRegimeId: regime.id,
      assumptions: { rate: "4" },
    });
    await s.post("/holdings/allocations", {
      categoryId: s.tax.id,
      holdingIds: [flat.id, garage.id],
      years: [
        {
          year: 2026,
          shares: [
            { holdingId: flat.id, percent: "60.5" },
            { holdingId: garage.id, percent: "39.5" },
          ],
        },
      ],
    });
    await s.owner.request("PATCH", s.url(`/reference/accounts/${s.account.id}`), {
      holdingTypeId: s.insurance.id,
    });

    const archive = await json<BookArchive>(s.owner.request("GET", s.url("/export")));
    for (const name of [
      "holding_type",
      "tax_regime",
      "holding",
      "holding_sub_category",
      "allocation",
      "allocation_holding",
      "allocation_share",
      "valuation",
    ]) {
      expect(archive.tables[name]!.length, name).toBeGreaterThan(0);
    }

    const { id } = await json<{ id: string }>(
      s.owner.request(
        "POST",
        "/books/import?name=Copie",
        new TextEncoder().encode(JSON.stringify(archive)),
      ),
      201,
    );
    const list = await json<Holding[]>(s.owner.request("GET", `/books/${id}/holdings`));
    const copy = list.find((x) => x.acquisitionCost === "180000.00")!;
    expect(copy.id).not.toBe(flat.id);
    expect(copy.subCategories).toHaveLength(1);
    expect(copy).toMatchObject({ assumptions: { rate: "4" } });
    expect((copy as Holding & { taxRegimeId: string }).taxRegimeId).not.toBe(regime.id);
    expect(copy.loanIds).toHaveLength(1);
    expect(copy.last).toMatchObject({ value: "250000.00", note: "Agent" });
    const shared = await json<Allocation[]>(
      s.owner.request("GET", `/books/${id}/holdings/allocations`),
    );
    expect(shared[0]!.years[0]!.shares.map((x) => x.percent).sort()).toEqual(["39.5", "60.5"]);
  });
});

describe("holdings isolation", () => {
  it("separates books, and lets viewers only read", async () => {
    const s = await setup();
    const flat = await s.create();
    await s.value(flat.id, "2026-01-10", "1000");
    const other = await setup();
    await status(other.owner.request("GET", s.url("/holdings")), 404);
    await status(other.owner.request("GET", other.url(`/holdings/${flat.id}`)), 404);
    await status(
      other.owner.request("POST", other.url(`/holdings/${flat.id}/valuations`), {
        date: "2026-01-11",
        value: "1",
      }),
      404,
    );
    // Another book's type, category and loan cannot be named.
    await other.create({ typeId: s.property.id }, 400);
    await other.create({ subCategories: [{ subCategoryId: s.rentSub.id, role: "income" }] }, 400);
    await other.create({ loanIds: [s.loan.id] }, 400);

    const viewer = await h.signedInUser();
    await s.post("/members", { email: viewer.email, role: "viewer" });
    await status(viewer.request("GET", s.url("/holdings")), 200);
    await status(viewer.request("POST", s.url("/holdings"), s.holding()), 403);
    await status(
      viewer.request("POST", s.url(`/holdings/${flat.id}/valuations`), {
        date: "2026-02-01",
        value: "1",
      }),
      403,
    );
    await status(
      viewer.request("POST", s.url("/reference/holding-types"), { names: { fr: "X" } }),
      403,
    );

    // Row-level security, past the API.
    for (const table of ["holding_type", "tax_regime", "holding", "valuation"]) {
      const rows = await h.sql.unsafe(`select 1 from ${table}`);
      expect(rows, table).toHaveLength(0);
    }
  });
});
