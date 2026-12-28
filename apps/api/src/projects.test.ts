import { afterAll, describe, expect, it } from "vitest";
import { createHarness, household, defaultNature } from "../test/harness.js";

const h = createHarness();
afterAll(() => h.sql.end());

interface Entry {
  id: string;
  date: string;
  subCategoryId: string;
  amount: string;
  projectIds: string[];
  splitId: string | null;
  compensationId: string | null;
  transferId: string | null;
  split: { parts: { id: string; projectIds: string[] }[] } | null;
}
interface Project {
  id: string;
  version: number;
  name: string;
  startDate: string | null;
  endDate: string | null;
  archived: boolean;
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

/** A EUR book with two accounts, a food and an income sub-category, and a transfer one. */
async function setup() {
  const owner = await h.signedInUser();
  const { id: bookId } = await json<{ id: string }>(
    owner.request("POST", "/books", household),
    201,
  );
  const url = (path: string) => `/books/${bookId}${path}`;
  const post = <T>(path: string, body: unknown) =>
    json<T & { id: string }>(owner.request("POST", url(path), body), 201);
  const group = await post("/reference/groups", { names: { fr: "Vie courante" } });
  const category = async (code: string, kind: "expense" | "income" | "transfer", name: string) =>
    post("/reference/categories", {
      groupId: group.id,
      code,
      natureId: await defaultNature(owner, bookId, kind),
      names: { fr: name },
    });
  const food = await category("C01", "expense", "Alimentation");
  const income = await category("R01", "income", "Remboursements");
  const moves = await category("T01", "transfer", "Virements");
  const sub = (categoryId: string, name: string) =>
    post("/reference/sub-categories", { categoryId, names: { fr: name } });
  const bakery = await sub(food.id, "Pain");
  const market = await sub(food.id, "Marché");
  const refund = await sub(income.id, "Remboursement");
  const move = await sub(moves.id, "Virement interne");
  const account = await post("/reference/accounts", { names: { fr: "Courant" }, currency: "EUR" });
  const savings = await post("/reference/accounts", { names: { fr: "Épargne" }, currency: "EUR" });

  const project = (body: Record<string, unknown> = {}, expected = 201) =>
    json<Project>(
      owner.request("POST", url("/projects"), { name: "Japon 2027", ...body }),
      expected,
    );
  const entry = (body: Record<string, unknown> = {}, expected = 201) =>
    json<Entry>(
      owner.request("POST", url("/journal"), {
        date: "2027-04-10",
        accountId: account.id,
        subCategoryId: bakery.id,
        amount: "-10",
        ...body,
      }),
      expected,
    );
  const journal = (query = "") =>
    json<{ entries: Entry[]; total: number }>(owner.request("GET", url(`/journal${query}`)));
  return {
    owner,
    bookId,
    url,
    post,
    project,
    entry,
    journal,
    bakery,
    market,
    refund,
    move,
    account,
    savings,
  };
}

describe("projects", () => {
  it("creates, renames, archives and lists projects with their totals", async () => {
    const b = await setup();
    const trip = await b.project({ startDate: "2027-04-01", endDate: "2027-04-20" });
    expect(trip).toMatchObject({ name: "Japon 2027", archived: false });
    await b.entry({ projectIds: [trip.id], amount: "-120.50" });
    await b.entry({ projectIds: [trip.id], subCategoryId: b.refund.id, amount: "20" });
    await b.entry({ date: "2027-05-02", projectIds: [trip.id], amount: "-5" });
    await b.entry();

    const list = await json<{
      bookCurrency: string;
      projects: (Project & { entries: number; net: string; firstDate: string; lastDate: string })[];
    }>(b.owner.request("GET", b.url("/projects")));
    expect(list.bookCurrency).toBe("EUR");
    expect(list.projects).toHaveLength(1);
    expect(list.projects[0]).toMatchObject({
      entries: 3,
      net: "-105.50",
      firstDate: "2027-04-10",
      lastDate: "2027-05-02",
    });

    const renamed = await json<Project>(
      b.owner.request("PATCH", b.url(`/projects/${trip.id}`), {
        name: "Voyage au Japon",
        archived: true,
        version: trip.version,
      }),
    );
    expect(renamed).toMatchObject({ name: "Voyage au Japon", archived: true });
    // An old revision is refused.
    await status(
      b.owner.request("PATCH", b.url(`/projects/${trip.id}`), {
        name: "Autre",
        version: trip.version,
      }),
      409,
    );
  });

  it("refuses a duplicate name and an end before the start", async () => {
    const b = await setup();
    await b.project();
    await status(b.owner.request("POST", b.url("/projects"), { name: "Japon 2027" }), 409);
    await status(
      b.owner.request("POST", b.url("/projects"), {
        name: "Court",
        startDate: "2027-04-20",
        endDate: "2027-04-01",
      }),
      400,
    );
  });

  it("adds a project's entries up by sub-category and month", async () => {
    const b = await setup();
    const trip = await b.project();
    await b.entry({ projectIds: [trip.id], amount: "-10" });
    await b.entry({ projectIds: [trip.id], amount: "-15" });
    await b.entry({
      date: "2027-05-03",
      projectIds: [trip.id],
      subCategoryId: b.market.id,
      amount: "-7",
    });
    const summary = await json<{
      cells: { subCategoryId: string; month: string; entries: number; total: string }[];
    }>(b.owner.request("GET", b.url(`/projects/${trip.id}`)));
    expect(summary.cells).toEqual([
      { subCategoryId: b.bakery.id, month: "2027-04", entries: 2, total: "-25.00" },
      { subCategoryId: b.market.id, month: "2027-05", entries: 1, total: "-7.00" },
    ]);
  });

  it("gives, changes and removes the project of an entry, and filters the journal", async () => {
    const b = await setup();
    const trip = await b.project();
    const other = await b.project({ name: "Travaux" });
    const entry = await b.entry({ projectIds: [trip.id] });
    expect(entry.projectIds).toEqual([trip.id]);
    expect((await b.journal(`?projectId=${trip.id}`)).total).toBe(1);
    expect((await b.journal(`?projectId=${other.id}`)).total).toBe(0);

    const moved = await json<Entry>(
      b.owner.request("PATCH", b.url(`/journal/${entry.id}`), { projectIds: [other.id] }),
    );
    expect(moved.projectIds).toEqual([other.id]);
    const cleared = await json<Entry>(
      b.owner.request("PATCH", b.url(`/journal/${entry.id}`), { projectIds: [] }),
    );
    expect(cleared.projectIds).toEqual([]);
    await status(
      b.owner.request("PATCH", b.url(`/journal/${entry.id}`), {
        projectIds: [crypto.randomUUID()],
      }),
      400,
    );
  });

  it("gives a project to several entries at once", async () => {
    const b = await setup();
    const trip = await b.project();
    const first = await b.entry();
    const second = await b.entry();
    const done = await json<{ updated: number }>(
      b.owner.request("POST", b.url("/journal/bulk-project"), {
        ids: [first.id, second.id],
        projectId: trip.id,
        action: "add",
      }),
    );
    expect(done.updated).toBe(2);
    expect((await b.journal(`?projectId=${trip.id}`)).total).toBe(2);
    await json(
      b.owner.request("POST", b.url("/journal/bulk-project"), {
        ids: [first.id],
        projectId: trip.id,
        action: "remove",
      }),
    );
    expect((await b.journal(`?projectId=${trip.id}`)).total).toBe(1);
  });

  it("does not give an archived project to an entry, but the ones that have it keep it", async () => {
    const b = await setup();
    const trip = await b.project();
    const entry = await b.entry({ projectIds: [trip.id] });
    await json(b.owner.request("PATCH", b.url(`/projects/${trip.id}`), { archived: true }));
    await b.entry({ projectIds: [trip.id] }, 400);
    // The entry that already has it can still be changed.
    const changed = await json<Entry>(
      b.owner.request("PATCH", b.url(`/journal/${entry.id}`), {
        projectIds: [trip.id],
        description: "Billets",
      }),
    );
    expect(changed.projectIds).toEqual([trip.id]);
  });

  it("gives parts of a split their own projects", async () => {
    const b = await setup();
    const trip = await b.project();
    const created = await json<{ id: string; parts: Entry[] }>(
      b.owner.request("POST", b.url("/splits"), {
        date: "2027-04-12",
        accountId: b.account.id,
        parts: [
          { subCategoryId: b.market.id, amount: "-20", projectIds: [trip.id] },
          { subCategoryId: b.bakery.id, amount: "-80", remainder: true },
        ],
      }),
      201,
    );
    expect(created.parts.map((p) => p.projectIds)).toEqual([[trip.id], []]);
    expect((await b.journal(`?projectId=${trip.id}`)).entries).toHaveLength(1);

    // A part left unsaid keeps its project; splitting an entry gives it to the new parts.
    const entry = await b.entry({ projectIds: [trip.id], amount: "-100" });
    const split = await json<{ parts: Entry[] }>(
      b.owner.request("POST", b.url("/splits"), {
        date: entry.date,
        accountId: b.account.id,
        parts: [
          { id: entry.id, subCategoryId: b.bakery.id, amount: "-100", remainder: true },
          { subCategoryId: b.market.id, amount: "-30" },
        ],
      }),
      201,
    );
    expect(split.parts.map((p) => p.projectIds)).toEqual([[trip.id], [trip.id]]);
  });

  it("gives each side of a compensation its project, and none to a transfer", async () => {
    const b = await setup();
    const trip = await b.project();
    const created = await json<{ plus: Entry; minus: Entry; id: string; version: number }>(
      b.owner.request("POST", b.url("/compensations"), {
        date: "2027-04-12",
        description: "Part des amis",
        accountId: b.account.id,
        plusSubCategoryId: b.refund.id,
        minusSubCategoryId: b.bakery.id,
        amount: "50",
        plusProjectIds: [trip.id],
      }),
      201,
    );
    expect(created.plus.projectIds).toEqual([trip.id]);
    expect(created.minus.projectIds).toEqual([]);
    const changed = await json<{ plus: Entry; minus: Entry }>(
      b.owner.request("PATCH", b.url(`/compensations/${created.id}`), {
        minusProjectIds: [trip.id],
        plusProjectIds: [],
      }),
    );
    expect([changed.plus.projectIds, changed.minus.projectIds]).toEqual([[], [trip.id]]);

    const transfer = await json<{ source: Entry; destination: Entry }>(
      b.owner.request("POST", b.url("/transfers"), {
        date: "2027-04-12",
        sourceAccountId: b.account.id,
        destinationAccountId: b.savings.id,
        subCategoryId: b.move.id,
        amount: "100",
      }),
      201,
    );
    await status(
      b.owner.request("PATCH", b.url(`/journal/${transfer.source.id}`), { projectIds: [trip.id] }),
      400,
    );
    // A selection that holds a side of a transfer leaves it alone.
    const done = await json<{ updated: number }>(
      b.owner.request("POST", b.url("/journal/bulk-project"), {
        ids: [transfer.source.id, transfer.destination.id],
        projectId: trip.id,
        action: "add",
      }),
    );
    expect(done.updated).toBe(0);
  });

  it("gives an entry several projects, counted in each", async () => {
    const b = await setup();
    const trip = await b.project();
    const car = await b.project({ name: "Location voiture" });
    const entry = await b.entry({ projectIds: [trip.id, car.id], amount: "-200" });
    expect(entry.projectIds).toEqual([trip.id, car.id].sort());
    await b.entry({ projectIds: [trip.id, trip.id] }, 400);

    const list = await json<{ projects: { net: string; entries: number }[] }>(
      b.owner.request("GET", b.url("/projects")),
    );
    expect(list.projects.map((p) => [p.entries, p.net])).toEqual([
      [1, "-200.00"],
      [1, "-200.00"],
    ]);

    // Taken off one, the entry keeps the other; undone, it has both again.
    await json(
      b.owner.request("POST", b.url("/journal/bulk-project"), {
        ids: [entry.id],
        projectId: trip.id,
        action: "remove",
      }),
    );
    expect((await b.journal()).entries[0]!.projectIds).toEqual([car.id]);
    await json(b.owner.request("POST", b.url("/undo")));
    expect((await b.journal()).entries[0]!.projectIds).toEqual([trip.id, car.id].sort());

    // Deleting the entry and undoing brings its labels back.
    await status(b.owner.request("DELETE", b.url(`/journal/${entry.id}`)), 204);
    await json(b.owner.request("POST", b.url("/undo")));
    expect((await b.journal()).entries[0]!.projectIds).toEqual([trip.id, car.id].sort());
  });

  it("gives the grid by set of labels and budget month, and filters on any of several", async () => {
    const b = await setup();
    const trip = await b.project();
    const car = await b.project({ name: "Location voiture" });
    await b.entry({ projectIds: [trip.id, car.id], amount: "-200" });
    await b.entry({ projectIds: [car.id], date: "2027-05-30", monthShifted: true, amount: "-30" });
    await b.entry({ projectIds: [trip.id], subCategoryId: b.market.id, amount: "-7" });
    await b.entry();

    const grid = await json<{
      cells: { projectIds: string[]; month: string; total: string }[];
    }>(b.owner.request("GET", b.url("/projects/grid")));
    expect(grid.cells.map((c) => [c.month, c.total, c.projectIds.length]).sort()).toEqual([
      ["2027-04", "-200.00", 2],
      ["2027-04", "-7.00", 1],
      ["2027-06", "-30.00", 1],
    ]);
    expect((await b.journal(`?projectIds=${trip.id},${car.id}`)).total).toBe(3);
    expect((await b.journal(`?projectIds=${car.id}`)).total).toBe(2);
  });

  it("deleting a project leaves its entries without one", async () => {
    const b = await setup();
    const trip = await b.project();
    const entry = await b.entry({ projectIds: [trip.id] });
    await status(b.owner.request("DELETE", b.url(`/projects/${trip.id}`)), 204);
    expect((await b.journal()).entries.find((e) => e.id === entry.id)!.projectIds).toEqual([]);
    await status(b.owner.request("GET", b.url(`/projects/${trip.id}`)), 404);
  });

  it("is private to the members of the book", async () => {
    const b = await setup();
    const trip = await b.project();
    const stranger = await h.signedInUser();
    await status(stranger.request("GET", b.url("/projects")), 404);
    await status(stranger.request("GET", b.url(`/projects/${trip.id}`)), 404);
    await status(stranger.request("POST", b.url("/projects"), { name: "X" }), 404);
  });
});
