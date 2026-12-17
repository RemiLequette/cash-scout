import { afterAll, describe, expect, it } from "vitest";
import { createHarness, household } from "../test/harness.js";

const h = createHarness();
afterAll(() => h.sql.end());

type User = Awaited<ReturnType<typeof h.signedInUser>>;

interface TokenMade {
  id: string;
  name: string;
  scope: string;
  token: string;
}

async function tokenOf(user: User, name = "Claude"): Promise<TokenMade> {
  const res = await user.request("POST", "/tokens", { name });
  expect(res.status).toBe(201);
  return (await res.json()) as TokenMade;
}

/** One JSON-RPC call to the MCP endpoint. */
function rpc(token: string | undefined, method: string, params?: unknown) {
  return h.app.request("/api/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

interface ToolResult {
  isError?: boolean;
  content: { type: string; text: string }[];
}

async function callTool(token: string, name: string, args: Record<string, unknown> = {}) {
  const res = await rpc(token, "tools/call", { name, arguments: args });
  expect(res.status).toBe(200);
  const { result } = (await res.json()) as { result: ToolResult };
  return { isError: result.isError === true, text: result.content[0]!.text };
}

async function newBook(user: User): Promise<string> {
  const res = await user.request("POST", "/books", household);
  return ((await res.json()) as { id: string }).id;
}

describe("access tokens", () => {
  it("shows the secret once and keeps only a hash", async () => {
    const user = await h.signedInUser();
    const made = await tokenOf(user, "Laptop");
    expect(made.token).toMatch(/^cs_/);
    expect(made.scope).toBe("read");

    const list = await (await user.request("GET", "/tokens")).json();
    expect(list).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain(made.token);
    expect(JSON.stringify(list)).not.toContain("tokenHash");
  });

  it("is made, listed and revoked by its own user only", async () => {
    const owner = await h.signedInUser();
    const other = await h.signedInUser();
    const made = await tokenOf(owner);

    expect(await (await other.request("GET", "/tokens")).json()).toEqual([]);
    expect((await other.request("DELETE", `/tokens/${made.id}`)).status).toBe(404);
    expect((await owner.request("DELETE", `/tokens/${made.id}`)).status).toBe(204);
    expect((await rpc(made.token, "tools/list")).status).toBe(401);
  });

  it("cannot make tokens or read books through the regular API", async () => {
    const user = await h.signedInUser();
    const { token } = await tokenOf(user);
    for (const path of ["/api/tokens", "/api/books"]) {
      const res = await h.app.request(path, { headers: { authorization: `Bearer ${token}` } });
      expect(res.status).toBe(401);
    }
  });
});

describe("MCP endpoint", () => {
  it("refuses a request without a valid token", async () => {
    expect((await rpc(undefined, "tools/list")).status).toBe(401);
    expect((await rpc("cs_unknown", "tools/list")).status).toBe(401);
    expect((await rpc("not-a-token", "tools/list")).status).toBe(401);
  });

  it("answers the handshake of a client", async () => {
    const user = await h.signedInUser();
    const { token } = await tokenOf(user);
    const res = await rpc(token, "initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(res.status).toBe(200);
    const { result } = (await res.json()) as { result: { serverInfo: { name: string } } };
    expect(result.serverInfo.name).toBe("cash-scout");
  });

  it("only answers POST", async () => {
    const res = await h.app.request("/api/mcp", { method: "GET" });
    expect(res.status).toBe(405);
  });

  it("offers read-only tools, and nothing that writes", async () => {
    const user = await h.signedInUser();
    const { token } = await tokenOf(user);
    const res = await rpc(token, "tools/list");
    const { result } = (await res.json()) as {
      result: { tools: { name: string; annotations?: { readOnlyHint?: boolean } }[] };
    };
    const names = result.tools.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining(["list_books", "get_reference", "search_journal"]),
    );
    expect(result.tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
    expect(names.filter((n) => /^(create|update|delete|add|set|import|reconcile)/.test(n))).toEqual(
      [],
    );
  });

  it("lists the user's books and no one else's", async () => {
    const alice = await h.signedInUser();
    const bob = await h.signedInUser();
    const aliceBook = await newBook(alice);
    const bobBook = await newBook(bob);

    const { token } = await tokenOf(alice);
    const { isError, text } = await callTool(token, "list_books");
    expect(isError).toBe(false);
    const ids = (JSON.parse(text) as { id: string }[]).map((b) => b.id);
    expect(ids).toEqual([aliceBook]);
    expect(ids).not.toContain(bobBook);
  });

  it("refuses to read a book of another user", async () => {
    const alice = await h.signedInUser();
    const bob = await h.signedInUser();
    const bobBook = await newBook(bob);
    const { token } = await tokenOf(alice);

    for (const tool of ["get_reference", "account_balances", "search_journal", "net_worth"]) {
      const { isError } = await callTool(token, tool, { bookId: bobBook });
      expect(isError, tool).toBe(true);
    }
  });

  it("reads a book's reference data, journal and dashboard", async () => {
    const user = await h.signedInUser();
    const bookId = await newBook(user);
    const { token } = await tokenOf(user);

    const reference = await callTool(token, "get_reference", { bookId });
    expect(reference.isError).toBe(false);
    expect(JSON.parse(reference.text)).toHaveProperty("natures");

    const journal = await callTool(token, "search_journal", {
      bookId,
      limit: 10,
      reconciled: true,
    });
    expect(journal.isError).toBe(false);

    const dashboard = await callTool(token, "year_dashboard", { bookId, year: 2026 });
    expect(dashboard.isError).toBe(false);
    expect(JSON.parse(dashboard.text)).toMatchObject({ year: 2026, bookCurrency: "EUR" });
  });

  it("rejects arguments that are not valid", async () => {
    const user = await h.signedInUser();
    const { token } = await tokenOf(user);
    const { isError } = await callTool(token, "get_reference", { bookId: "not-an-id" });
    expect(isError).toBe(true);
  });

  it("stops serving a user who is banned", async () => {
    const user = await h.signedInUser();
    const { token } = await tokenOf(user);
    expect((await rpc(token, "tools/list")).status).toBe(200);
    await h.sql`update "user" set banned = true where id = ${user.id}`;
    expect((await rpc(token, "tools/list")).status).toBe(401);
  });
});
