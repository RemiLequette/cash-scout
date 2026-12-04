import { afterAll, describe, expect, it } from "vitest";
import { createHarness, defaultNature, household } from "../test/harness.js";

const h = createHarness();
afterAll(() => h.sql.end());

type User = Awaited<ReturnType<typeof h.signedInUser>>;

interface Entry {
  id: string;
  version: number;
  amount: string;
  description: string | null;
  transferId: string | null;
}
interface Counts {
  undo: number;
  redo: number;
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

/** A book with two accounts and an expense and a transfer sub-category. */
async function setup() {
  const owner = await h.signedInUser();
  const { id: bookId } = await json<{ id: string }>(
    owner.request("POST", "/books", household),
    201,
  );
  const url = (path: string) => `/books/${bookId}${path}`;
  const post = <T>(path: string, body: unknown) =>
    json<T & { id: string }>(owner.request("POST", url(`/reference${path}`), body), 201);
  const created = await json<Counts>(owner.request("GET", url("/undo")));
  const group = await post("/groups", { names: { fr: "Vie courante" } });
  const food = await post("/categories", {
    groupId: group.id,
    code: "C01",
    natureId: await defaultNature(owner, bookId, "expense"),
    names: { fr: "Alimentation" },
  });
  const moves = await post("/categories", {
    groupId: group.id,
    code: "V01",
    natureId: await defaultNature(owner, bookId, "transfer"),
    names: { fr: "Virements" },
  });
  const bakery = await post("/sub-categories", { categoryId: food.id, names: { fr: "Pain" } });
  const internal = await post("/sub-categories", {
    categoryId: moves.id,
    names: { fr: "Interne" },
  });
  const current = await post("/accounts", { names: { fr: "Courant" }, currency: "EUR" });
  const savings = await post("/accounts", { names: { fr: "Livret" }, currency: "EUR" });

  const add = (body: Record<string, unknown> = {}, by: User = owner) =>
    json<Entry>(
      by.request("POST", url("/journal"), {
        date: "2026-11-02",
        accountId: current.id,
        subCategoryId: bakery.id,
        amount: "-12.50",
        ...body,
      }),
      201,
    );
  const entries = async (by: User = owner) =>
    (await json<{ entries: Entry[] }>(by.request("GET", url("/journal")))).entries;
  const counts = (by: User = owner) => json<Counts>(by.request("GET", url("/undo")));
  const undo = (by: User = owner, expected = 200) =>
    status(by.request("POST", url("/undo")), expected);
  const redo = (by: User = owner, expected = 200) =>
    status(by.request("POST", url("/redo")), expected);
  const member = async (role: "editor" | "viewer") => {
    const other = await h.signedInUser();
    await status(owner.request("POST", url("/members"), { email: other.email, role }), 201);
    return other;
  };
  return {
    owner,
    url,
    created,
    add,
    entries,
    counts,
    undo,
    redo,
    member,
    current,
    savings,
    internal,
  };
}

describe("undo and redo", () => {
  it("leaves nothing to undo when a book is created", async () => {
    const b = await setup();
    expect(b.created).toEqual({ undo: 0, redo: 0 });
  });

  it("undoes and redoes a new entry", async () => {
    const b = await setup();
    const before = await b.counts();
    const entry = await b.add();
    expect(await b.counts()).toEqual({ undo: before.undo + 1, redo: 0 });

    await b.undo();
    expect(await b.entries()).toEqual([]);
    expect(await b.counts()).toEqual({ undo: before.undo, redo: 1 });

    await b.redo();
    expect((await b.entries()).map((e) => e.id)).toEqual([entry.id]);
    expect(await b.counts()).toEqual({ undo: before.undo + 1, redo: 0 });
  });

  it("restores a changed entry, as a new revision", async () => {
    const b = await setup();
    const entry = await b.add({ description: "Pain" });
    const changed = await json<Entry>(
      b.owner.request("PATCH", b.url(`/journal/${entry.id}`), {
        amount: "-20",
        version: entry.version,
      }),
    );
    await b.undo();
    const [restored] = await b.entries();
    expect(restored).toMatchObject({ amount: "-12.50", description: "Pain" });
    expect(restored!.version).toBeGreaterThan(changed.version);
    // A window still holding the undone revision is told to reload.
    await status(
      b.owner.request("PATCH", b.url(`/journal/${entry.id}`), {
        amount: "-30",
        version: changed.version,
      }),
      409,
    );
    await b.redo();
    expect((await b.entries())[0]).toMatchObject({ amount: "-20.00" });
  });

  it("brings back a deleted transfer with both its sides", async () => {
    const b = await setup();
    const transfer = await json<{ id: string }>(
      b.owner.request("POST", b.url("/transfers"), {
        date: "2026-11-02",
        delayDays: 0,
        sourceAccountId: b.current.id,
        destinationAccountId: b.savings.id,
        subCategoryId: b.internal.id,
        amount: "300",
      }),
      201,
    );
    await status(b.owner.request("DELETE", b.url(`/transfers/${transfer.id}`)), 204);
    expect(await b.entries()).toEqual([]);

    await b.undo();
    const sides = await b.entries();
    expect(sides).toHaveLength(2);
    expect(sides.every((e) => e.transferId === transfer.id)).toBe(true);

    await b.redo();
    expect(await b.entries()).toEqual([]);
  });

  it("forgets what was undone once something else is changed", async () => {
    const b = await setup();
    await b.add({ description: "Un" });
    await b.undo();
    await b.add({ description: "Deux" });
    expect((await b.counts()).redo).toBe(0);
    await b.redo(b.owner, 404);
  });

  it("keeps the last 20 actions", async () => {
    const b = await setup();
    for (let i = 0; i < 22; i++) await b.add({ description: `n°${i}` });
    expect(await b.counts()).toEqual({ undo: 20, redo: 0 });
  });

  it("says when there is nothing to undo", async () => {
    const b = await setup();
    const { undo } = await b.counts();
    for (let i = 0; i < undo; i++) await b.undo();
    await b.undo(b.owner, 404);
  });

  it("refuses to undo what someone else changed since", async () => {
    const b = await setup();
    const other = await b.member("editor");
    const entry = await b.add();
    await json(other.request("PATCH", b.url(`/journal/${entry.id}`), { description: "Changé" }));
    await b.undo(b.owner, 409);
    expect((await b.entries())[0]).toMatchObject({ description: "Changé" });
  });

  it("refuses to take away what someone else has used since", async () => {
    const b = await setup();
    const other = await b.member("editor");
    const account = await json<{ id: string }>(
      b.owner.request("POST", b.url("/reference/accounts"), {
        names: { fr: "Nouveau" },
        currency: "EUR",
      }),
      201,
    );
    await b.add({ accountId: account.id }, other);
    await b.undo(b.owner, 409);
    expect(await b.entries()).toHaveLength(1);
  });

  it("undoes only the user's own changes, and nothing for a viewer", async () => {
    const b = await setup();
    const editor = await b.member("editor");
    const viewer = await b.member("viewer");
    await b.add();
    expect(await b.counts(editor)).toEqual({ undo: 0, redo: 0 });
    await b.undo(editor, 404);
    expect(await b.counts(viewer)).toEqual({ undo: 0, redo: 0 });
    await b.undo(viewer, 403);

    await b.add({ description: "Éditeur" }, editor);
    await b.undo(editor);
    expect((await b.entries()).map((e) => e.description)).toEqual([""]);
  });

  it("can bring rows back in any order: every reference waits for the end of an undo", async () => {
    // A foreign key added by a later migration must be declared DEFERRABLE too.
    const rows = await h.sql<{ name: string }[]>`
      select conrelid::regclass || '.' || conname as name from pg_constraint
      where contype = 'f' and connamespace = 'public'::regnamespace and not condeferrable`;
    expect(rows.map((row) => row.name)).toEqual([]);
  });

  it("deletes a book with its actions", async () => {
    const b = await setup();
    await b.add();
    await status(b.owner.request("DELETE", b.url("")), 204);
  });
});
