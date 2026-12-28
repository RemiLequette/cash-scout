import { readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { addFormat, caisseEpargne } from "../test/bank-formats.js";
import { createHarness, defaultNature, household } from "../test/harness.js";

const h = createHarness();
afterAll(() => h.sql.end());

// Four lines: Boulangerie Dupont -7.20, Supermarche Test -19.15, a transfer in +5.00,
// Energie Test -1234.56.
const statement = new Uint8Array(
  readFileSync(new URL("../test/fixtures/statements/boursorama.csv", import.meta.url)),
);

interface Rule {
  id: string;
  position: number;
  name: string;
  subCategoryId: string | null;
  ignore: boolean;
}
interface Line {
  id: string;
  label: string;
  status: string;
  subCategoryId: string | null;
  description: string | null;
  ruleId: string | null;
}

async function setup() {
  const owner = await h.signedInUser();
  const created = async (path: string, body: unknown) => {
    const res = await owner.request("POST", path, body);
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: string }).id;
  };
  const bookId = await created("/books", household);
  const ref = `/books/${bookId}/reference`;
  const accountId = await created(`${ref}/accounts`, {
    names: { fr: "Compte" },
    currency: "EUR",
  });
  const groupId = await created(`${ref}/groups`, { names: { fr: "Vie" } });
  const categoryId = await created(`${ref}/categories`, {
    names: { fr: "Courses" },
    groupId,
    natureId: await defaultNature(owner, bookId, "expense"),
  });
  const sub = (name: string) =>
    created(`${ref}/sub-categories`, { categoryId, names: { fr: name } });
  const rules = `/books/${bookId}/statements/rules`;
  const batches = `/books/${bookId}/statements/batches`;
  const formatId = await addFormat(owner, bookId);
  const keep = async () =>
    (await (
      await owner.request(
        "POST",
        `${batches}?format=${formatId}&account=${accountId}&name=a.csv`,
        statement,
      )
    ).json()) as { id: string; proposed: number };
  const lines = async (id: string) =>
    ((await (await owner.request("GET", `${batches}/${id}`)).json()) as { lines: Line[] }).lines;
  const listed = async () => (await (await owner.request("GET", rules)).json()) as Rule[];
  return {
    owner,
    bookId,
    accountId,
    rules,
    batches,
    sub,
    keep,
    lines,
    listed,
    formatId,
    add: (body: unknown) => owner.request("POST", rules, body),
  };
}

describe("import rules", () => {
  it("creates, lists in order, changes, reorders and deletes rules", async () => {
    const b = await setup();
    const food = await b.sub("Alimentation");
    const first = (await (
      await b.add({ name: "Super", text: "super", subCategoryId: food })
    ).json()) as Rule;
    const second = (await (
      await b.add({ name: "Boulangerie", text: "boulangerie", subCategoryId: food })
    ).json()) as Rule;
    expect((await b.listed()).map((r) => [r.name, r.position])).toEqual([
      ["Super", 1],
      ["Boulangerie", 2],
    ]);

    const put = (id: string, body: unknown) => b.owner.request("PUT", `${b.rules}/${id}`, body);
    const changed = await put(first.id, {
      name: "Super U",
      text: "super u",
      description: "Courses",
    });
    expect(changed.status).toBe(200);
    expect(await changed.json()).toMatchObject({
      name: "Super U",
      subCategoryId: null,
      description: "Courses",
    });

    expect(
      (await b.owner.request("PUT", `${b.rules}/order`, { ids: [second.id, first.id] })).status,
    ).toBe(204);
    expect((await b.listed()).map((r) => r.name)).toEqual(["Boulangerie", "Super U"]);
    // Every rule, once.
    expect((await b.owner.request("PUT", `${b.rules}/order`, { ids: [second.id] })).status).toBe(
      400,
    );

    expect((await b.owner.request("DELETE", `${b.rules}/${second.id}`)).status).toBe(204);
    expect((await b.owner.request("DELETE", `${b.rules}/${second.id}`)).status).toBe(404);
    expect(await b.listed()).toHaveLength(1);
  });

  it("refuses a rule with no condition, no action, or an unknown sub-category", async () => {
    const b = await setup();
    const food = await b.sub("Alimentation");
    expect((await b.add({ name: "x", subCategoryId: food })).status).toBe(400);
    expect((await b.add({ name: "x", text: "a" })).status).toBe(400);
    expect((await b.add({ name: "x", text: "a", subCategoryId: crypto.randomUUID() })).status).toBe(
      400,
    );
    expect((await b.add({ name: "x", text: "a", ignore: true, subCategoryId: food })).status).toBe(
      400,
    );
  });

  it("proposes the first rule that fits to each line of a new batch, leaving it to review", async () => {
    const b = await setup();
    const food = await b.sub("Alimentation");
    const energy = await b.sub("Energie");
    const broad = (await (
      await b.add({ name: "Test", text: "test", subCategoryId: energy })
    ).json()) as Rule;
    const super_ = (await (
      await b.add({
        name: "Super",
        text: "supermarche",
        subCategoryId: food,
        description: "Courses",
      })
    ).json()) as Rule;
    const skip = (await (
      await b.add({ name: "Virements", text: "virement", ignore: true })
    ).json()) as Rule;
    // The broader rule comes first: it wins on "Supermarche Test" until they are reordered.
    const batch = await b.keep();
    expect(batch.proposed).toBe(3);
    const find = async (name: string) =>
      (await b.lines(batch.id)).find((l) => l.label.startsWith(name))!;
    expect(await find("Supermarche")).toMatchObject({
      status: "review",
      subCategoryId: energy,
      ruleId: broad.id,
    });
    expect(await find("Energie")).toMatchObject({ subCategoryId: energy, ruleId: broad.id });
    expect(await find("Vir")).toMatchObject({
      status: "review",
      subCategoryId: null,
      ruleId: skip.id,
    });
    expect(await find("Boulangerie")).toMatchObject({ ruleId: null });

    // A new order is tried again on the lines to review: only the line it changes moves.
    await b.owner.request("PUT", `${b.rules}/order`, { ids: [super_.id, broad.id, skip.id] });
    const again = await b.owner.request("POST", `${b.batches}/${batch.id}/rules`, {});
    expect(await again.json()).toEqual({ applied: 1 });
    expect(await find("Supermarche")).toMatchObject({ subCategoryId: food, ruleId: super_.id });
    const second = await b.keep();
    const line = (await b.lines(second.id)).find((l) => l.label.startsWith("Supermarche"))!;
    expect(line).toMatchObject({ subCategoryId: food, description: "Courses", ruleId: super_.id });

    // Accepting a proposal is choosing its sub-category: the line is validated.
    const res = await b.owner.request("PATCH", `${b.batches}/${second.id}/lines`, {
      changes: [{ id: line.id, subCategoryId: food }],
    });
    expect(res.status).toBe(204);
    expect((await b.lines(second.id)).find((l) => l.id === line.id)).toMatchObject({
      status: "validated",
      description: "Courses",
    });
  });

  it("applies new rules to the lines of an existing batch, and skips an archived sub-category", async () => {
    const b = await setup();
    const food = await b.sub("Alimentation");
    const batch = await b.keep();
    expect(batch.proposed).toBe(0);
    await b.add({ name: "Boulangerie", text: "boulangerie", subCategoryId: food });
    const res = await b.owner.request("POST", `${b.batches}/${batch.id}/rules`, {});
    expect(await res.json()).toEqual({ applied: 1 });

    const old = await b.sub("Ancienne");
    await b.add({ name: "Energie", text: "energie", subCategoryId: old });
    await b.owner.request("PATCH", `/books/${b.bookId}/reference/sub-categories/${old}`, {
      archived: true,
    });
    const retry = await b.owner.request("POST", `${b.batches}/${batch.id}/rules`, {});
    expect(await retry.json()).toEqual({ applied: 0 });
  });

  it("follows the rules when they change", async () => {
    const b = await setup();
    const food = await b.sub("Alimentation");
    const other = await b.sub("Divers");
    const rule = (await (
      await b.add({ name: "Super", text: "supermarche", subCategoryId: food })
    ).json()) as Rule;
    const cards = (await (
      await b.add({ name: "Cartes", text: "CARTE", description: "Carte" })
    ).json()) as Rule;

    const batch = await b.keep();
    const line = async (name: string) =>
      (await b.lines(batch.id)).find((l) => l.label.startsWith(name))!;
    const retry = () => b.owner.request("POST", `${b.batches}/${batch.id}/rules`, {});
    expect(await line("Supermarche")).toMatchObject({ subCategoryId: food, ruleId: rule.id });

    // Editing the rule reaches the proposal the user has not touched.
    const edit = (body: object) =>
      b.owner.request("PUT", `${b.rules}/${rule.id}`, {
        name: "Super",
        text: "supermarche",
        subCategoryId: food,
        ...body,
      });
    await edit({ subCategoryId: other });
    expect(await (await retry()).json()).toEqual({ applied: 1 });
    expect(await line("Supermarche")).toMatchObject({ subCategoryId: other, ruleId: rule.id });

    // A change by hand is not a proposal any more, and the rules leave it alone.
    const l = await line("Supermarche");
    await b.owner.request("PATCH", `${b.batches}/${batch.id}/lines`, {
      changes: [{ id: l.id, description: "Courses" }],
    });
    await edit({ description: "Changed" });
    await retry();
    expect(await line("Supermarche")).toMatchObject({ description: "Courses", ruleId: null });

    // A rule that no longer fits takes its proposal back.
    expect(await line("Boulangerie")).toMatchObject({ description: "Carte", ruleId: cards.id });
    await b.owner.request("DELETE", `${b.rules}/${cards.id}`);
    await retry();
    expect(await line("Boulangerie")).toMatchObject({ description: null, ruleId: null });

    // Importing writes the description on the new entry.
    const validated = await b.owner.request("PATCH", `${b.batches}/${batch.id}/lines`, {
      changes: [{ id: l.id, subCategoryId: food }],
    });
    expect(validated.status).toBe(204);
    await b.owner.request("POST", `${b.batches}/${batch.id}/import`, {});
    const journal = (await (await b.owner.request("GET", `/books/${b.bookId}/journal`)).json()) as {
      entries: { description: string }[];
    };
    expect(journal.entries.map((e) => e.description)).toEqual(["Courses"]);
  });

  it("tries the rules of the batch's format first, on a column of its files", async () => {
    const b = await setup();
    const food = await b.sub("Alimentation");
    const other = await b.sub("Autre");
    const common = (await (
      await b.add({ name: "Commune", text: "test", subCategoryId: other })
    ).json()) as Rule;
    const mine = (await (
      await b.add({
        name: "Catégorie",
        formatId: b.formatId,
        column: "catégorie",
        columnText: "alimentation",
        subCategoryId: food,
      })
    ).json()) as Rule;
    // Another bank's rule never applies to this batch.
    const elsewhere = await addFormat(b.owner, b.bookId, caisseEpargne);
    expect(
      (
        await b.add({
          name: "Ailleurs",
          formatId: elsewhere,
          text: "supermarche",
          subCategoryId: other,
        })
      ).status,
    ).toBe(201);
    // The rule of the format comes after the common one, but is tried first.
    const batch = await b.keep();
    const find = async (name: string) =>
      (await b.lines(batch.id)).find((l) => l.label.startsWith(name))!;
    expect(await find("Supermarche")).toMatchObject({ subCategoryId: food, ruleId: mine.id });
    expect(await find("Energie")).toMatchObject({ subCategoryId: other, ruleId: common.id });

    // Deleting the format deletes its rules and takes back their proposals.
    expect(
      (await b.owner.request("DELETE", `/books/${b.bookId}/statements/formats/${b.formatId}`))
        .status,
    ).toBe(204);
    expect((await b.listed()).map((r) => r.id).sort()).toEqual(
      [common.id, (await b.listed()).find((r) => r.name === "Ailleurs")!.id].sort(),
    );
    expect(await find("Supermarche")).toMatchObject({ subCategoryId: null, ruleId: null });
  });

  it("refuses a column condition without a format, or on a column the format lacks", async () => {
    const b = await setup();
    const food = await b.sub("Alimentation");
    const column = { name: "c", column: "Catégorie", columnText: "alim", subCategoryId: food };
    expect((await b.add(column)).status).toBe(400);
    expect((await b.add({ ...column, formatId: b.formatId, column: "Absente" })).status).toBe(400);
    expect((await b.add({ ...column, formatId: b.formatId })).status).toBe(201);
  });

  it("shows each line's cells with the file's headers", async () => {
    const b = await setup();
    const batch = await b.keep();
    const detail = (await (await b.owner.request("GET", `${b.batches}/${batch.id}`)).json()) as {
      headers: string[];
      lines: { label: string; cells: string[] }[];
    };
    expect(detail.headers[0]).toBe("Date Opération");
    const line = detail.lines.find((l) => l.label.startsWith("Supermarche"))!;
    expect(line.cells).toHaveLength(detail.headers.length);
    expect(line.cells[detail.headers.indexOf("Catégorie")]).toBe("Alimentation");
  });

  it("is closed to a stranger", async () => {
    const b = await setup();
    const stranger = await h.signedInUser();
    for (const [method, path, body] of [
      ["GET", b.rules, undefined],
      ["POST", b.rules, { name: "x", text: "a", ignore: true }],
      ["PUT", `${b.rules}/order`, { ids: [crypto.randomUUID()] }],
    ] as const) {
      expect([403, 404]).toContain((await stranger.request(method, path, body)).status);
    }
  });
});

describe("labels in import rules", () => {
  interface Labelled extends Line {
    date: string;
    amount: string;
    labels: { projectId: string; ruleId: string | null }[];
  }
  interface Entry {
    description: string;
    projectIds: string[];
  }

  async function labelled() {
    const b = await setup();
    const res = await b.owner.request("POST", `/books/${b.bookId}/projects`, { name: "Japon" });
    expect(res.status).toBe(201);
    const labelId = ((await res.json()) as { id: string }).id;
    const find = async (batch: string, name: string) =>
      ((await b.lines(batch)) as Labelled[]).find((l) => l.label.startsWith(name))!;
    const entries = async () =>
      (
        (await (
          await b.owner.request("GET", `/books/${b.bookId}/journal?accountId=${b.accountId}`)
        ).json()) as { entries: Entry[] }
      ).entries;
    return { ...b, labelId, find, entries };
  }

  it("proposes the label apart from what decides the line", async () => {
    const b = await labelled();
    const food = await b.sub("Alimentation");
    // First in the list, and yet it does not keep the next rule from deciding.
    const label = (await (
      await b.add({ name: "Voyage", text: "test", projectId: b.labelId })
    ).json()) as Rule;
    const groceries = (await (
      await b.add({ name: "Super", text: "supermarche", subCategoryId: food })
    ).json()) as Rule;
    const batch = await b.keep();

    expect(await b.find(batch.id, "Supermarche")).toMatchObject({
      status: "review",
      subCategoryId: food,
      ruleId: groceries.id,
      labels: [{ projectId: b.labelId, ruleId: label.id }],
    });
    expect(await b.find(batch.id, "Energie")).toMatchObject({
      subCategoryId: null,
      ruleId: null,
      labels: [{ projectId: b.labelId }],
    });
    expect(await b.find(batch.id, "Boulangerie")).toMatchObject({ labels: [] });

    // The rule gone, so are the labels it proposed.
    await b.owner.request("DELETE", `${b.rules}/${label.id}`);
    expect(await b.find(batch.id, "Supermarche")).toMatchObject({
      subCategoryId: food,
      labels: [],
    });
  });

  it("gives a line the labels of every rule that fits", async () => {
    const b = await labelled();
    const res = await b.owner.request("POST", `/books/${b.bookId}/projects`, { name: "Voiture" });
    const car = ((await res.json()) as { id: string }).id;
    await b.add({ name: "Voyage", text: "test", projectId: b.labelId });
    await b.add({ name: "Auto", text: "supermarche", projectId: car });
    const batch = await b.keep();

    const found = await b.find(batch.id, "Supermarche");
    expect(found.labels.map((l) => l.projectId)).toEqual([b.labelId, car].sort());
  });

  it("refuses a label with an ignored line, or one of another book", async () => {
    const b = await labelled();
    expect((await b.add({ name: "x", text: "a", ignore: true, projectId: b.labelId })).status).toBe(
      400,
    );
    expect((await b.add({ name: "x", text: "a", projectId: crypto.randomUUID() })).status).toBe(
      400,
    );
  });

  it("imports the label, keeps the user's choice, and gives it back on undo", async () => {
    const b = await labelled();
    const food = await b.sub("Alimentation");
    await b.add({ name: "Voyage", text: "test", projectId: b.labelId });
    const batch = await b.keep();
    const supermarket = await b.find(batch.id, "Supermarche");
    const energy = await b.find(batch.id, "Energie");

    // Energie is already in the journal, not reconciled and without a label.
    const forecast = await b.owner.request("POST", `/books/${b.bookId}/journal`, {
      date: energy.date,
      accountId: b.accountId,
      subCategoryId: food,
      amount: energy.amount,
      description: "Prevu",
      reconciled: false,
    });
    expect(forecast.status).toBe(201);
    const { id: entryId } = (await forecast.json()) as { id: string };

    const decided = await b.owner.request("PATCH", `${b.batches}/${batch.id}/lines`, {
      changes: [
        { id: supermarket.id, subCategoryId: food },
        { id: energy.id, entryId },
      ],
    });
    expect(decided.status).toBe(204);
    const run = await b.owner.request("POST", `${b.batches}/${batch.id}/import`, {});
    expect(run.status).toBe(200);
    expect((await b.entries()).map((e) => e.projectIds)).toEqual([[b.labelId], [b.labelId]]);

    const undone = await b.owner.request("POST", `${b.batches}/${batch.id}/undo`, {});
    expect(undone.status).toBe(200);
    expect(await b.entries()).toMatchObject([{ description: "Prevu", projectIds: [] }]);

    // Cleared by hand, the label is no longer a rule's.
    await b.owner.request("PATCH", `${b.batches}/${batch.id}/lines`, {
      changes: [{ id: supermarket.id, projectIds: [] }],
    });
    expect(await b.find(batch.id, "Supermarche")).toMatchObject({
      labels: [],
    });
  });
});
