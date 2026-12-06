import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createHarness, household } from "../test/harness.js";
import { withUser } from "./db/client.js";
import { category } from "./db/schema.js";

const h = createHarness();
afterAll(() => h.sql.end());

type User = Awaited<ReturnType<typeof h.signedInUser>>;

/** A book in French and English, owned by a new user. */
async function bilingualBook() {
  const owner = await h.signedInUser();
  const created = await owner.request("POST", "/books", household);
  const { id } = (await created.json()) as { id: string };
  const updated = await owner.request("PATCH", `/books/${id}`, {
    name: household.name,
    defaultLanguage: "fr",
    languages: ["fr", "en"],
  });
  expect(updated.status).toBe(200);
  return { owner, bookId: id, ref: (path = "") => `/books/${id}/reference${path}` };
}

async function json<T>(response: Response | Promise<Response>, status = 200): Promise<T> {
  const res = await response;
  expect(res.status, await res.clone().text()).toBe(status);
  return (await res.json()) as T;
}

/** The id of one of the natures a new book starts with, in their order. */
async function natureOf(owner: User, ref: (path?: string) => string, index: number) {
  const { natures } = await json<{ natures: { id: string; position: number }[] }>(
    owner.request("GET", ref()),
  );
  return [...natures].sort((a, b) => a.position - b.position)[index]!.id;
}

async function categoryTree(owner: User, ref: (path?: string) => string) {
  const group = await json<{ id: string }>(
    owner.request("POST", ref("/groups"), { names: { fr: "Vie courante", en: "Daily life" } }),
    201,
  );
  const food = await json<{ id: string }>(
    owner.request("POST", ref("/categories"), {
      groupId: group.id,
      natureId: await natureOf(owner, ref, 1),
      names: { fr: "Alimentation", en: "Food" },
    }),
    201,
  );
  const bakery = await json<{ id: string }>(
    owner.request("POST", ref("/sub-categories"), {
      categoryId: food.id,
      names: { fr: "Boulangerie" },
    }),
    201,
  );
  return { group, food, bakery };
}

describe("sub-category names", () => {
  it("refuses a second sub-category with the same name in a category", async () => {
    const { owner, ref } = await bilingualBook();
    const { food } = await categoryTree(owner, ref);
    for (const name of ["boulangerie", " BOULANGERIE ", "Boulangérie"]) {
      const response = await owner.request("POST", ref("/sub-categories"), {
        categoryId: food.id,
        names: { fr: name },
      });
      expect(response.status, name).toBe(409);
    }
  });

  it("compares the names of every language", async () => {
    const { owner, ref } = await bilingualBook();
    const { food, bakery } = await categoryTree(owner, ref);
    await owner.request("PATCH", ref(`/sub-categories/${bakery.id}`), {
      names: { fr: "Boulangerie", en: "Bakery" },
      version: 1,
    });
    const response = await owner.request("POST", ref("/sub-categories"), {
      categoryId: food.id,
      names: { fr: "Pain", en: "bakery" },
    });
    expect(response.status).toBe(409);
  });

  it("still refuses one that is archived, and allows the name in another category", async () => {
    const { owner, ref } = await bilingualBook();
    const { food, bakery, group } = await categoryTree(owner, ref);
    await owner.request("PATCH", ref(`/sub-categories/${bakery.id}`), {
      archived: true,
      version: 1,
    });
    const again = await owner.request("POST", ref("/sub-categories"), {
      categoryId: food.id,
      names: { fr: "Boulangerie" },
    });
    expect(again.status).toBe(409);
    const other = await json<{ id: string }>(
      owner.request("POST", ref("/categories"), {
        groupId: group.id,
        natureId: await natureOf(owner, ref, 1),
        names: { fr: "Cadeaux" },
      }),
      201,
    );
    await json(
      owner.request("POST", ref("/sub-categories"), {
        categoryId: other.id,
        names: { fr: "Boulangerie" },
      }),
      201,
    );
  });
});

describe("book languages", () => {
  it("lists the languages, default first", async () => {
    const { owner, bookId } = await bilingualBook();
    const book = await json<{ languages: string[] }>(owner.request("GET", `/books/${bookId}`));
    expect(book.languages).toEqual(["fr", "en"]);
  });

  it("rejects a default language outside the list", async () => {
    const { owner, bookId } = await bilingualBook();
    const response = await owner.request("PATCH", `/books/${bookId}`, {
      name: "x",
      defaultLanguage: "de",
      languages: ["fr"],
    });
    expect(response.status).toBe(400);
  });
});

describe("categories", () => {
  it("builds the group → category → sub-category tree", async () => {
    const { owner, ref } = await bilingualBook();
    const { group, food, bakery } = await categoryTree(owner, ref);

    const reference = await json<{
      groups: { id: string }[];
      categories: { id: string; groupId: string; natureId: string; names: object }[];
      subCategories: { id: string; categoryId: string }[];
    }>(owner.request("GET", ref()));
    expect(reference.groups.map((g) => g.id)).toEqual([group.id]);
    expect(reference.categories).toEqual([
      expect.objectContaining({
        id: food.id,
        groupId: group.id,
        natureId: await natureOf(owner, ref, 1),
        names: { fr: "Alimentation", en: "Food" },
      }),
    ]);
    expect(reference.subCategories).toEqual([
      expect.objectContaining({ id: bakery.id, categoryId: food.id }),
    ]);
  });

  it("checks names against the book languages", async () => {
    const { owner, ref } = await bilingualBook();
    const missingDefault = await owner.request("POST", ref("/groups"), { names: { en: "Daily" } });
    expect(missingDefault.status).toBe(400);
    const unknownLanguage = await owner.request("POST", ref("/groups"), {
      names: { fr: "Vie", de: "Leben" },
    });
    expect(unknownLanguage.status).toBe(400);
  });

  it("puts a new category after the others", async () => {
    const { owner, ref } = await bilingualBook();
    const { group } = await categoryTree(owner, ref);
    await json(
      owner.request("POST", ref("/categories"), {
        groupId: group.id,
        natureId: await natureOf(owner, ref, 0),
        names: { fr: "Salaire" },
      }),
      201,
    );
    const { categories } = await json<{
      categories: { names: { fr: string }; position: number }[];
    }>(owner.request("GET", ref()));
    expect(categories.map((c) => [c.names.fr, c.position])).toEqual([
      ["Alimentation", 0],
      ["Salaire", 1],
    ]);
  });

  it("renames, moves and archives", async () => {
    const { owner, ref } = await bilingualBook();
    const { group, food, bakery } = await categoryTree(owner, ref);
    const other = await json<{ id: string }>(
      owner.request("POST", ref("/categories"), {
        groupId: group.id,
        natureId: await natureOf(owner, ref, 1),
        names: { fr: "Maison" },
      }),
      201,
    );

    const moved = await json<{ categoryId: string; names: object; archived: boolean }>(
      owner.request("PATCH", ref(`/sub-categories/${bakery.id}`), {
        categoryId: other.id,
        names: { fr: "Pain", en: "Bread" },
        archived: true,
      }),
    );
    expect(moved).toMatchObject({
      categoryId: other.id,
      names: { fr: "Pain", en: "Bread" },
      archived: true,
    });

    const renamed = await json<{ names: { fr: string } }>(
      owner.request("PATCH", ref(`/categories/${food.id}`), { names: { fr: "Nourriture" } }),
    );
    expect(renamed.names.fr).toBe("Nourriture");
  });

  it("keeps names in a language the book no longer uses", async () => {
    const { owner, bookId, ref } = await bilingualBook();
    const { food } = await categoryTree(owner, ref);
    await owner.request("PATCH", `/books/${bookId}`, {
      name: household.name,
      defaultLanguage: "fr",
      languages: ["fr"],
    });
    const renamed = await json<{ names: object }>(
      owner.request("PATCH", ref(`/categories/${food.id}`), { names: { fr: "Nourriture" } }),
    );
    expect(renamed.names).toEqual({ fr: "Nourriture", en: "Food" });
  });

  it("refuses to move an item under another book's parent", async () => {
    const mine = await bilingualBook();
    const theirs = await bilingualBook();
    const { food } = await categoryTree(theirs.owner, theirs.ref);
    const { bakery } = await categoryTree(mine.owner, mine.ref);

    const response = await mine.owner.request("PATCH", mine.ref(`/sub-categories/${bakery.id}`), {
      categoryId: food.id,
    });
    expect(response.status).toBe(409);
  });

  it("deletes only unused items", async () => {
    const { owner, ref } = await bilingualBook();
    const { group, food, bakery } = await categoryTree(owner, ref);
    expect((await owner.request("DELETE", ref(`/groups/${group.id}`))).status).toBe(409);
    // The refusal says what still refers to the item, and how many.
    const refused = await owner.request("DELETE", ref(`/categories/${food.id}`));
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({
      references: [{ type: "subCategories", count: 1 }],
    });
    expect((await owner.request("DELETE", ref(`/sub-categories/${bakery.id}`))).status).toBe(204);
    expect((await owner.request("DELETE", ref(`/categories/${food.id}`))).status).toBe(204);
    expect((await owner.request("DELETE", ref(`/groups/${group.id}`))).status).toBe(204);
  });
});

describe("accounts", () => {
  it("stores the threshold in the account currency", async () => {
    const { owner, ref } = await bilingualBook();
    const account = await json<{ id: string; lowBalanceThreshold: string }>(
      owner.request("POST", ref("/accounts"), {
        names: { fr: "Compte courant" },
        currency: "EUR",
        lowBalanceThreshold: "-500",
      }),
      201,
    );
    expect(account).toMatchObject({ lowBalanceThreshold: "-500.00" });

    const yen = await owner.request("POST", ref("/accounts"), {
      names: { fr: "Compte JPY" },
      currency: "JPY",
      lowBalanceThreshold: "1.5",
    });
    expect(yen.status).toBe(400);

    const cleared = await json<{ lowBalanceThreshold: null }>(
      owner.request("PATCH", ref(`/accounts/${account.id}`), { lowBalanceThreshold: null }),
    );
    expect(cleared.lowBalanceThreshold).toBeNull();
  });
});

describe("roles and isolation", () => {
  it("lets viewers read but not write", async () => {
    const { owner, bookId, ref } = await bilingualBook();
    const viewer = await h.signedInUser();
    await owner.request("POST", `/books/${bookId}/members`, {
      email: viewer.email,
      role: "viewer",
    });

    expect((await viewer.request("GET", ref())).status).toBe(200);
    const write = await viewer.request("POST", ref("/groups"), { names: { fr: "Courant" } });
    expect(write.status).toBe(403);
  });

  it("lets editors write", async () => {
    const { owner, bookId, ref } = await bilingualBook();
    const editor = await h.signedInUser();
    await owner.request("POST", `/books/${bookId}/members`, {
      email: editor.email,
      role: "editor",
    });
    await categoryTree(editor, ref);
  });

  it("hides reference data from other users, even without a filter", async () => {
    const { owner, ref } = await bilingualBook();
    const stranger = await h.signedInUser();
    await categoryTree(owner, ref);

    expect((await stranger.request("GET", ref())).status).toBe(404);
    const seen = await withUser(h.db, stranger.id, (tx) => tx.select().from(category));
    expect(seen).toEqual([]);
    const updated = await withUser(h.db, stranger.id, (tx) =>
      tx.execute(sql`update category set position = 9 returning id`),
    );
    expect(updated.length).toBe(0);
  });
});

describe("nested groups", () => {
  interface GroupOut {
    id: string;
    parentId: string | null;
    color: string | null;
    position: number;
    version: number;
  }
  const newGroup = (owner: User, ref: (path?: string) => string, body: object, status = 201) =>
    json<GroupOut>(owner.request("POST", ref("/groups"), body), status);

  it("nests groups under a parent and gives them a colour", async () => {
    const { owner, ref } = await bilingualBook();
    const assets = await newGroup(owner, ref, { names: { fr: "Patrimoine" }, color: "blue" });
    const rennes = await newGroup(owner, ref, { names: { fr: "Rennes" }, parentId: assets.id });
    expect(assets).toMatchObject({ parentId: null, color: "blue" });
    expect(rennes).toMatchObject({ parentId: assets.id, color: null });

    const moved = await json<GroupOut>(
      owner.request("PATCH", ref(`/groups/${rennes.id}`), { parentId: null, color: "teal" }),
    );
    expect(moved).toMatchObject({ parentId: null, color: "teal" });
    const reference = await json<{ groups: GroupOut[] }>(owner.request("GET", ref()));
    expect(reference.groups.find((g) => g.id === rennes.id)).toMatchObject({
      parentId: null,
      color: "teal",
    });
  });

  it("refuses a colour outside the palette", async () => {
    const { owner, ref } = await bilingualBook();
    await newGroup(owner, ref, { names: { fr: "A" }, color: "gray" }, 400);
    await newGroup(owner, ref, { names: { fr: "B" }, color: "#ff0000" }, 400);
  });

  it("refuses a group inside itself or inside one of its own descendants", async () => {
    const { owner, ref } = await bilingualBook();
    const a = await newGroup(owner, ref, { names: { fr: "A" } });
    const b = await newGroup(owner, ref, { names: { fr: "B" }, parentId: a.id });
    const c = await newGroup(owner, ref, { names: { fr: "C" }, parentId: b.id });
    const patch = (id: string, parentId: string) =>
      owner.request("PATCH", ref(`/groups/${id}`), { parentId });
    expect((await patch(a.id, a.id)).status).toBe(400);
    expect((await patch(a.id, c.id)).status).toBe(400);
    expect((await patch(c.id, a.id)).status).toBe(200);
  });

  it("refuses a parent from another book, or an archived one", async () => {
    const { owner, ref } = await bilingualBook();
    const other = await bilingualBook();
    const foreign = await newGroup(other.owner, other.ref, { names: { fr: "Ailleurs" } });
    await newGroup(owner, ref, { names: { fr: "X" }, parentId: foreign.id }, 400);

    const parent = await newGroup(owner, ref, { names: { fr: "Parent" } });
    const child = await newGroup(owner, ref, { names: { fr: "Enfant" }, parentId: parent.id });
    await json(
      owner.request("PATCH", ref(`/groups/${parent.id}`), {
        archived: true,
        version: parent.version,
      }),
    );
    // The child keeps its archived parent; nothing new can be put under it.
    const renamed = await owner.request("PATCH", ref(`/groups/${child.id}`), {
      names: { fr: "Enfant 2" },
      parentId: parent.id,
    });
    expect(renamed.status).toBe(200);
    await newGroup(owner, ref, { names: { fr: "Autre" }, parentId: parent.id }, 400);
  });

  it("keeps a group that has child groups until they are gone", async () => {
    const { owner, ref } = await bilingualBook();
    const parent = await newGroup(owner, ref, { names: { fr: "Parent" } });
    const child = await newGroup(owner, ref, { names: { fr: "Enfant" }, parentId: parent.id });
    expect((await owner.request("DELETE", ref(`/groups/${parent.id}`))).status).toBe(409);
    expect((await owner.request("DELETE", ref(`/groups/${child.id}`))).status).toBe(204);
    expect((await owner.request("DELETE", ref(`/groups/${parent.id}`))).status).toBe(204);
  });

  it("takes in and lets go of groups and categories with the group itself", async () => {
    const { owner, ref } = await bilingualBook();
    const nature = (await json<{ natures: { id: string }[] }>(owner.request("GET", ref())))
      .natures[0]!;
    const home = await newGroup(owner, ref, { names: { fr: "Maison" } });
    const other = await newGroup(owner, ref, { names: { fr: "Autre" } });
    const inner = await newGroup(owner, ref, { names: { fr: "Dedans" }, parentId: other.id });
    const cat = await json<{ id: string }>(
      owner.request("POST", ref("/categories"), {
        groupId: other.id,
        natureId: nature.id,
        names: { fr: "Cat" },
      }),
      201,
    );
    const patch = async (body: object, status = 200) => {
      const res = await owner.request("PATCH", ref(`/groups/${home.id}`), {
        version: home.version,
        ...body,
      });
      expect(res.status, await res.clone().text()).toBe(status);
    };

    // A group goes inside a group, never inside a category: the target is a group id.
    await patch({ groupMoves: [{ id: home.id, parentId: null }] }, 400);
    await patch({ categoryMoves: [{ id: cat.id, groupId: cat.id }] }, 400);
    await patch({
      groupMoves: [{ id: inner.id, parentId: home.id }],
      categoryMoves: [{ id: cat.id, groupId: home.id }],
    });
    const { groups, categories } = await json<{
      groups: GroupOut[];
      categories: { id: string; groupId: string }[];
    }>(owner.request("GET", ref()));
    expect(groups.find((g) => g.id === inner.id)?.parentId).toBe(home.id);
    expect(categories.find((c) => c.id === cat.id)?.groupId).toBe(home.id);

    // Taking in a group's own ancestor would make a cycle.
    const reread = groups.find((g) => g.id === inner.id)!;
    const res = await owner.request("PATCH", ref(`/groups/${inner.id}`), {
      version: reread.version,
      groupMoves: [{ id: home.id, parentId: inner.id }],
    });
    expect(res.status).toBe(400);
  });

  it("lets a category have no group, and take one later", async () => {
    const { owner, ref } = await bilingualBook();
    const nature = (await json<{ natures: { id: string }[] }>(owner.request("GET", ref())))
      .natures[0]!;
    const group = await newGroup(owner, ref, { names: { fr: "Maison" } });
    const category = (body: object) =>
      json<{ id: string; groupId: string | null; version: number }>(
        owner.request("POST", ref("/categories"), {
          natureId: nature.id,
          names: { fr: "Loyer" },
          ...body,
        }),
        201,
      );
    const alone = await category({});
    const explicit = await category({ groupId: null });
    expect([alone.groupId, explicit.groupId]).toEqual([null, null]);

    const grouped = await json<{ groupId: string | null }>(
      owner.request("PATCH", ref(`/categories/${alone.id}`), {
        groupId: group.id,
        version: alone.version,
      }),
    );
    expect(grouped.groupId).toBe(group.id);
    // Letting go of the group, with the group itself.
    const released = await owner.request("PATCH", ref(`/groups/${group.id}`), {
      version: group.version,
      categoryMoves: [{ id: alone.id, groupId: null }],
    });
    expect(released.status, await released.clone().text()).toBe(200);
    const { categories } = await json<{ categories: { id: string; groupId: string | null }[] }>(
      owner.request("GET", ref()),
    );
    expect(categories.find((c) => c.id === alone.id)?.groupId).toBeNull();
    // With no category left in it, the group can be deleted.
    expect((await owner.request("DELETE", ref(`/groups/${group.id}`))).status).toBe(204);
  });

  it("orders sibling groups in one call", async () => {
    const { owner, ref } = await bilingualBook();
    const a = await newGroup(owner, ref, { names: { fr: "A" } });
    const b = await newGroup(owner, ref, { names: { fr: "B" } });
    const c = await newGroup(owner, ref, { names: { fr: "C" } });
    const order = await owner.request("POST", ref("/groups/reorder"), {
      ids: [c.id, a.id, b.id],
    });
    expect(order.status).toBe(204);
    const { groups } = await json<{ groups: GroupOut[] }>(owner.request("GET", ref()));
    const position = (id: string) => groups.find((g) => g.id === id)!.position;
    expect([position(c.id), position(a.id), position(b.id)]).toEqual([0, 1, 2]);

    const stranger = await bilingualBook();
    const foreign = await owner.request("POST", stranger.ref("/groups/reorder"), {
      ids: [a.id],
    });
    expect(foreign.status).toBe(404);
    const unknown = await owner.request("POST", ref("/groups/reorder"), {
      ids: [a.id, crypto.randomUUID()],
    });
    expect(unknown.status).toBe(400);
  });

  it("orders categories in one call", async () => {
    const { owner, ref } = await bilingualBook();
    const nature = await natureOf(owner, ref, 1);
    const make = (name: string) =>
      json<{ id: string }>(
        owner.request("POST", ref("/categories"), { natureId: nature, names: { fr: name } }),
        201,
      );
    const a = await make("A");
    const b = await make("B");
    const c = await make("C");
    const order = await owner.request("POST", ref("/categories/reorder"), {
      ids: [c.id, a.id, b.id],
    });
    expect(order.status).toBe(204);
    const { categories } = await json<{ categories: { id: string; position: number }[] }>(
      owner.request("GET", ref()),
    );
    const position = (id: string) => categories.find((x) => x.id === id)!.position;
    expect(position(c.id)).toBeLessThan(position(a.id));
    expect(position(a.id)).toBeLessThan(position(b.id));
    const unknown = await owner.request("POST", ref("/categories/reorder"), {
      ids: [a.id, crypto.randomUUID()],
    });
    expect(unknown.status).toBe(400);
  });
});
