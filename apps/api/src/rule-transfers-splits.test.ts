import { readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { addFormat } from "../test/bank-formats.js";
import { createHarness, defaultNature, household } from "../test/harness.js";

const h = createHarness();
afterAll(() => h.sql.end());

// Four lines: Boulangerie Dupont -7.20, Supermarche Test -19.15, a transfer in +5.00,
// Energie Test -1234.56.
const statement = new Uint8Array(
  readFileSync(new URL("../test/fixtures/statements/boursorama.csv", import.meta.url)),
);

interface Part {
  subCategoryId: string;
  description: string;
  amount: string;
}
interface Line {
  id: string;
  amount: string;
  status: string;
  subCategoryId: string | null;
  transferAccountId: string | null;
  ruleId: string | null;
  parts: Part[] | null;
}
interface Entry {
  id: string;
  accountId: string;
  amount: string;
  subCategoryId: string;
  description: string;
  reconciled: boolean;
  transferId: string | null;
  splitId: string | null;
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
  const account = (name: string) =>
    created(`${ref}/accounts`, { names: { fr: name }, currency: "EUR" });
  const accountId = await account("Compte");
  const savings = await account("Livret");
  const groupId = await created(`${ref}/groups`, { names: { fr: "Vie" } });
  const category = async (code: string, kind: "expense" | "transfer") =>
    created(`${ref}/categories`, {
      code,
      names: { fr: code },
      groupId,
      natureId: await defaultNature(owner, bookId, kind),
    });
  const spending = await category("1", "expense");
  const moves = await category("V", "transfer");
  const sub = (categoryId: string, name: string) =>
    created(`${ref}/sub-categories`, { categoryId, names: { fr: name } });
  const electricity = await sub(spending, "Électricité");
  const gas = await sub(spending, "Gaz");
  const betweenAccounts = await sub(moves, "Entre comptes");

  const rules = `/books/${bookId}/statements/rules`;
  const batches = `/books/${bookId}/statements/batches`;
  const formatId = await addFormat(owner, bookId);
  const keep = (to = accountId) =>
    created(`${batches}?format=${formatId}&account=${to}&name=a.csv`, statement);
  const lines = async (id: string) =>
    ((await (await owner.request("GET", `${batches}/${id}`)).json()) as { lines: Line[] }).lines;
  const change = (id: string, changes: unknown[]) =>
    owner.request("PATCH", `${batches}/${id}/lines`, { changes });
  const run = (id: string) => owner.request("POST", `${batches}/${id}/import`, {});
  const undo = (id: string) => owner.request("POST", `${batches}/${id}/undo`, {});
  const entries = async () =>
    (
      (await (await owner.request("GET", `/books/${bookId}/journal`)).json()) as {
        entries: Entry[];
      }
    ).entries;
  return {
    owner,
    bookId,
    accountId,
    savings,
    electricity,
    gas,
    betweenAccounts,
    rules,
    keep,
    lines,
    change,
    run,
    undo,
    entries,
    addRule: (body: unknown) => owner.request("POST", rules, body),
  };
}

describe("a rule that proposes a transfer", () => {
  it("needs a sub-category of a transfer category and an account of the book", async () => {
    const b = await setup();
    const rule = { name: "Livret", text: "boulangerie", transferAccountId: b.savings };
    expect((await b.addRule({ ...rule, subCategoryId: b.gas })).status).toBe(400);
    expect((await b.addRule({ ...rule, subCategoryId: undefined })).status).toBe(400);
    expect(
      (
        await b.addRule({
          ...rule,
          subCategoryId: b.betweenAccounts,
          transferAccountId: crypto.randomUUID(),
        })
      ).status,
    ).toBe(400);
    const res = await b.addRule({ ...rule, subCategoryId: b.betweenAccounts });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ transferAccountId: b.savings, parts: null });
  });

  it("makes the line a transfer, imported with its other side", async () => {
    const b = await setup();
    await b.addRule({
      name: "Livret",
      text: "boulangerie",
      subCategoryId: b.betweenAccounts,
      transferAccountId: b.savings,
    });
    const id = await b.keep();
    const line = (await b.lines(id)).find((l) => l.amount === "-7.20")!;
    expect(line).toMatchObject({
      subCategoryId: b.betweenAccounts,
      transferAccountId: b.savings,
      status: "review",
    });
    // Accepting the proposal keeps the transfer.
    expect((await b.change(id, [{ id: line.id, subCategoryId: b.betweenAccounts }])).status).toBe(
      204,
    );
    expect(await (await b.run(id)).json()).toMatchObject({ created: 1 });
    const sides = (await b.entries()).filter((e) => e.transferId !== null);
    expect(sides.map((e) => [e.accountId, e.amount]).sort()).toEqual(
      [
        [b.accountId, "-7.20"],
        [b.savings, "7.20"],
      ].sort(),
    );
  });

  it("is left out for a statement of the account it transfers to", async () => {
    const b = await setup();
    await b.addRule({
      name: "Livret",
      text: "boulangerie",
      subCategoryId: b.betweenAccounts,
      transferAccountId: b.savings,
    });
    const id = await b.keep(b.savings);
    const line = (await b.lines(id)).find((l) => l.amount === "-7.20")!;
    expect(line).toMatchObject({ subCategoryId: null, ruleId: null, transferAccountId: null });
  });
});

describe("a split", () => {
  const energy = (b: Awaited<ReturnType<typeof setup>>) => ({
    name: "Énergie",
    text: "energie",
    subCategoryId: b.gas,
    description: "Gaz",
    parts: [{ subCategoryId: b.electricity, description: "Électricité", amount: "-1000" }],
  });

  it("is proposed by a rule, the remainder taking what the parts leave", async () => {
    const b = await setup();
    const res = await b.addRule(energy(b));
    expect(res.status).toBe(201);
    const rule = (await res.json()) as { id: string; parts: Part[] };
    expect(rule.parts).toEqual([
      { subCategoryId: b.electricity, description: "Électricité", amount: "-1000" },
    ]);

    const id = await b.keep();
    const line = (await b.lines(id)).find((l) => l.amount === "-1234.56")!;
    expect(line).toMatchObject({ subCategoryId: b.gas, ruleId: rule.id });
    expect(line.parts).toEqual([
      { subCategoryId: b.electricity, description: "Électricité", amount: "-1000.00" },
    ]);
    await b.change(id, [{ id: line.id, subCategoryId: b.gas }]);
    expect(await (await b.run(id)).json()).toMatchObject({ created: 1 });

    const parts = (await b.entries()).filter((e) => e.splitId !== null);
    expect(parts.map((e) => [e.subCategoryId, e.amount, e.reconciled]).sort()).toEqual(
      [
        [b.electricity, "-1000.00", true],
        [b.gas, "-234.56", true],
      ].sort(),
    );
    expect(new Set(parts.map((e) => e.splitId)).size).toBe(1);

    expect(await (await b.undo(id)).json()).toMatchObject({ removed: 1, skipped: 0 });
    expect(await b.entries()).toEqual([]);
    expect((await b.lines(id)).find((l) => l.id === line.id)?.parts).toHaveLength(1);
  });

  it("is refused with a sub-category of a transfer category, or with a transfer", async () => {
    const b = await setup();
    const rule = energy(b);
    expect((await b.addRule({ ...rule, subCategoryId: b.betweenAccounts })).status).toBe(400);
    expect(
      (
        await b.addRule({
          ...rule,
          parts: [{ subCategoryId: b.betweenAccounts, amount: "-10" }],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await b.addRule({
          ...rule,
          subCategoryId: b.betweenAccounts,
          transferAccountId: b.savings,
        })
      ).status,
    ).toBe(400);
  });

  it("is made by hand in the review, and dropped when the line is an existing entry", async () => {
    const b = await setup();
    const id = await b.keep();
    const line = (await b.lines(id)).find((l) => l.amount === "-19.15")!;
    const parts = [{ subCategoryId: b.electricity, description: "", amount: "-5" }];
    expect((await b.change(id, [{ id: line.id, parts }])).status).toBe(400);
    expect(
      (
        await b.change(id, [
          {
            id: line.id,
            subCategoryId: b.gas,
            parts: [{ ...parts[0], subCategoryId: b.betweenAccounts }],
          },
        ])
      ).status,
    ).toBe(400);
    expect((await b.change(id, [{ id: line.id, subCategoryId: b.gas, parts }])).status).toBe(204);
    expect((await b.lines(id)).find((l) => l.id === line.id)).toMatchObject({
      status: "validated",
      parts: [{ subCategoryId: b.electricity, amount: "-5.00" }],
    });
    // Removing the sub-category removes the split.
    await b.change(id, [{ id: line.id, subCategoryId: null }]);
    expect((await b.lines(id)).find((l) => l.id === line.id)?.parts).toBeNull();
  });

  it("goes back when its rule is deleted", async () => {
    const b = await setup();
    const rule = (await (await b.addRule(energy(b))).json()) as { id: string };
    const id = await b.keep();
    expect((await b.owner.request("DELETE", `${b.rules}/${rule.id}`)).status).toBe(204);
    const line = (await b.lines(id)).find((l) => l.amount === "-1234.56")!;
    expect(line).toMatchObject({ subCategoryId: null, ruleId: null, parts: null });
  });
});

describe("a sub-category of a transfer category", () => {
  it("is refused in a rule without the other account", async () => {
    const b = await setup();
    const res = await b.addRule({
      name: "Sans compte",
      text: "boulangerie",
      subCategoryId: b.betweenAccounts,
    });
    expect(res.status).toBe(400);
  });

  it("is refused on a line without the other account, and accepted with it", async () => {
    const b = await setup();
    const id = await b.keep();
    const line = (await b.lines(id)).find((l) => l.amount === "-7.20")!;
    const alone = await b.change(id, [{ id: line.id, subCategoryId: b.betweenAccounts }]);
    expect(alone.status).toBe(400);
    expect((await b.lines(id)).find((l) => l.id === line.id)).toMatchObject({
      subCategoryId: null,
      status: "review",
    });
    const both = await b.change(id, [
      { id: line.id, subCategoryId: b.betweenAccounts, transferAccountId: b.savings },
    ]);
    expect(both.status).toBe(204);
    expect((await b.run(id)).status).toBe(200);
    expect((await b.entries()).filter((e) => e.transferId)).toHaveLength(2);
  });

  it("is refused for an entry on its own, in the journal", async () => {
    const b = await setup();
    const date = "2026-03-01";
    const make = (subCategoryId: string) =>
      b.owner.request("POST", `/books/${b.bookId}/journal`, {
        date,
        accountId: b.accountId,
        subCategoryId,
        amount: "-10",
      });
    expect((await make(b.betweenAccounts)).status).toBe(400);
    const made = await make(b.gas);
    expect(made.status).toBe(201);
    const { id } = (await made.json()) as { id: string };
    const patch = await b.owner.request("PATCH", `/books/${b.bookId}/journal/${id}`, {
      subCategoryId: b.betweenAccounts,
    });
    expect(patch.status).toBe(400);
  });
});
