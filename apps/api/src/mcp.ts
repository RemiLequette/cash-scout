import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { Hono } from "hono";
import { z } from "zod";
import type { Db } from "./db/client.js";
import type { BookEvents } from "./events.js";
import type { AppEnv, SessionUser } from "./http.js";
import { booksRoutes } from "./routes/books.js";
import { authenticateToken } from "./tokens.js";

/**
 * The MCP endpoint (docs/mcp.md, step 1): read-only tools over the books of the
 * user a bearer token stands for.
 *
 * A tool is a GET of the API's own routes, run in this process with the token's
 * user. So it has exactly the rights of that user (membership checks and
 * row-level security included) and nothing is written: the tools never issue
 * another method.
 */

type Query = Record<string, string | number | undefined>;

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "A date as YYYY-MM-DD");
const bookId = z.uuid().describe("The id of the book, from list_books");
const todayHint = "today defaults to the book's date (the demo date of a demo book)";

/** The routes the tools read, mounted once; the acting user comes with each request. */
function internalApp(db: Db, events: BookEvents) {
  return new Hono<AppEnv & { Bindings: { user: SessionUser } }>()
    .use("*", async (c, next) => {
      c.set("user", c.env.user);
      await next();
    })
    .route("/books", booksRoutes(db, events));
}

function toolsFor(user: SessionUser, app: ReturnType<typeof internalApp>) {
  const server = new McpServer(
    { name: "cash-scout", version: "0.1.0" },
    {
      instructions:
        "Read-only access to the user's Cash Scout books. Start with list_books, then " +
        "get_reference to learn the accounts and categories of a book: other answers " +
        "name them by id. Amounts are decimal strings in the currency given; " +
        "never compute with them as floating point numbers.",
    },
  );

  async function read(path: string, query: Query = {}): Promise<Response> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const search = params.size > 0 ? `?${params}` : "";
    return app.request(`/books${path}${search}`, { method: "GET" }, { user });
  }

  const reply = async (response: Response): Promise<CallToolResult> => {
    const text = await response.text();
    return { isError: !response.ok, content: [{ type: "text", text }] };
  };

  const get = async (path: string, query?: Query) => reply(await read(path, query));

  /** The date the book counts as today: its demo date, else the server's. */
  async function todayOf(id: string): Promise<string> {
    const response = await read(`/${id}`);
    const body = response.ok ? ((await response.json()) as { demoDate: string | null }) : undefined;
    return body?.demoDate ?? new Date().toISOString().slice(0, 10);
  }

  const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

  server.registerTool(
    "list_books",
    {
      description: "The books the user is a member of, with their currency, language and role.",
      annotations: readOnly,
    },
    () => get(""),
  );

  server.registerTool(
    "get_reference",
    {
      description:
        "A book's reference data: languages, accounts, groups, categories, sub-categories, natures, " +
        "balances and holding types, with their names in each language. Other tools refer to these by id.",
      inputSchema: { bookId },
      annotations: readOnly,
    },
    ({ bookId }) => get(`/${bookId}/reference`),
  );

  server.registerTool(
    "search_journal",
    {
      description:
        "Entries of a book's journal, newest first, with filters. Amounts are in the account's " +
        "currency, bookAmount in the book's. An unreconciled entry is a forecast. " +
        "Use limit and offset to page.",
      inputSchema: {
        bookId,
        from: date.optional().describe("First date, inclusive"),
        to: date.optional().describe("Last date, inclusive"),
        accountId: z.uuid().optional(),
        categoryId: z.uuid().optional(),
        subCategoryId: z.uuid().optional(),
        reconciled: z.boolean().optional().describe("true: reconciled only; false: forecasts only"),
        q: z.string().max(100).optional().describe("Text in the description, any case"),
        limit: z.number().int().min(1).max(500).default(100),
        offset: z.number().int().min(0).default(0),
      },
      annotations: readOnly,
    },
    ({ bookId, reconciled, ...filters }) =>
      get(`/${bookId}/journal`, {
        ...filters,
        reconciled: reconciled === undefined ? undefined : String(reconciled),
      }),
  );

  server.registerTool(
    "account_balances",
    {
      description: "The balance of each account of a book, with the reconciled part.",
      inputSchema: { bookId },
      annotations: readOnly,
    },
    ({ bookId }) => get(`/${bookId}/journal/balances`),
  );

  server.registerTool(
    "cash_projection",
    {
      description:
        "Daily balance of each account between two dates, forecasts and the budget not yet " +
        `spent included. ${todayHint}.`,
      inputSchema: { bookId, from: date, to: date, today: date.optional() },
      annotations: readOnly,
    },
    async ({ bookId, from, to, today }) =>
      get(`/${bookId}/journal/projection`, { from, to, today: today ?? (await todayOf(bookId)) }),
  );

  server.registerTool(
    "year_dashboard",
    {
      description:
        "A budget year, month by month: what was spent per sub-category, the budget lines, " +
        `the transfers and the balances. ${todayHint}.`,
      inputSchema: { bookId, year: z.number().int(), today: date.optional() },
      annotations: readOnly,
    },
    async ({ bookId, year, today }) =>
      get(`/${bookId}/dashboard`, { year, today: today ?? (await todayOf(bookId)) }),
  );

  server.registerTool(
    "years_overview",
    {
      description: `Every year of a book at once, one amount per year and category. ${todayHint}.`,
      inputSchema: { bookId, today: date.optional() },
      annotations: readOnly,
    },
    async ({ bookId, today }) =>
      get(`/${bookId}/dashboard/years`, { today: today ?? (await todayOf(bookId)) }),
  );

  server.registerTool(
    "budgets",
    {
      description: "The budget grid of a year, by category and month, with its planned entries.",
      inputSchema: { bookId, year: z.number().int() },
      annotations: readOnly,
    },
    ({ bookId, year }) => get(`/${bookId}/budgets`, { year }),
  );

  server.registerTool(
    "net_worth",
    {
      description: `The net worth of a book by period, from its accounts, holdings and loans. ${todayHint}.`,
      inputSchema: { bookId, year: z.number().int().optional(), today: date.optional() },
      annotations: readOnly,
    },
    async ({ bookId, year, today }) =>
      get(`/${bookId}/net-worth`, { year, today: today ?? (await todayOf(bookId)) }),
  );

  server.registerTool(
    "holdings",
    {
      description: `The holdings of a book (property, savings...) and their value at a date. ${todayHint}.`,
      inputSchema: { bookId, date: date.optional() },
      annotations: readOnly,
    },
    ({ bookId, date }) => get(`/${bookId}/holdings`, { date }),
  );

  server.registerTool(
    "holdings_returns",
    {
      description: `The performance of each holding, between its valuations and per year. ${todayHint}.`,
      inputSchema: { bookId, today: date.optional() },
      annotations: readOnly,
    },
    async ({ bookId, today }) =>
      get(`/${bookId}/holdings/returns`, { today: today ?? (await todayOf(bookId)) }),
  );

  server.registerTool(
    "loans",
    {
      description: `The loans of a book with the capital remaining at a date. ${todayHint}.`,
      inputSchema: { bookId, date: date.optional() },
      annotations: readOnly,
    },
    async ({ bookId, date }) => get(`/${bookId}/loans`, { date: date ?? (await todayOf(bookId)) }),
  );

  server.registerTool(
    "loan_schedule",
    {
      description: "The payment schedule of one loan: capital, interest and insurance per payment.",
      inputSchema: { bookId, loanId: z.uuid() },
      annotations: readOnly,
    },
    ({ bookId, loanId }) => get(`/${bookId}/loans/${loanId}/schedule`),
  );

  return server;
}

const unauthorized = () =>
  new Response(JSON.stringify({ error: "A valid access token is required" }), {
    status: 401,
    headers: { "content-type": "application/json", "www-authenticate": "Bearer" },
  });

/** `POST /mcp`: stateless streamable HTTP, one server per request. */
export function mcpRoutes(db: Db, events: BookEvents) {
  const app = internalApp(db, events);
  return (
    new Hono()
      .post("/", async (c) => {
        const header = c.req.header("authorization") ?? "";
        const token = /^Bearer\s+(\S+)$/i.exec(header)?.[1];
        const auth = token ? await authenticateToken(db, token) : undefined;
        if (!auth) return unauthorized();

        const server = toolsFor(auth.user, app);
        const transport = new WebStandardStreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
          enableJsonResponse: true,
        });
        await server.connect(transport);
        try {
          return await transport.handleRequest(c.req.raw);
        } finally {
          void server.close();
        }
      })
      // Stateless: nothing to stream to a client or to end.
      .all("/", (c) => c.json({ error: "Method not allowed" }, 405, { allow: "POST" }))
  );
}
