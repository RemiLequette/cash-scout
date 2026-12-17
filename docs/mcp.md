# MCP server

Design notes from a brainstorm on 2026-12-17. Step 1 (read only) is built, the other steps are not. The aim is to let an AI assistant (Claude, from the desktop, the web or the phone) work on a book through the [Model Context Protocol](https://modelcontextprotocol.io): analyse it, help with the bank reconciliation, enter and budget. This note fixes the decisions to take and splits the work into steps that can be delivered one by one.

## Why it fits

- **One set of rules.** The routes (`apps/api/src/routes/`) and the pure calculations of `packages/domain` (projection, matching, import rules, loans, returns) can serve the tools as they serve the front end.
- **Isolation is in the database.** If the tools run every query through `withUser`, a tool can read only the books of its user, even with a bug ([Book isolation](../ARCHITECTURE.md#book-isolation)).
- **Safe writing already exists.** The import is a preview then a confirmation; every change goes through `version` (409 on conflict), the audit log and the undo ([Concurrent use](../ARCHITECTURE.md#concurrent-use)).

## Uses

From the safest to the riskiest, which is also the order of delivery.

| Use                      | What the assistant does                                                                                                                                       | Risk   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| **Reports and analysis** | Answers questions in plain language: why a category overspent, where the year will land, how net worth moved, what a loan buy-back would change.              | None   |
| **Consistency checks**   | Finds duplicates, forecasts never reconciled, entries without a category, balances that do not follow a statement.                                            | None   |
| **Reconciliation**       | Reads a kept batch and proposes, line by line, an existing entry, a sub-category, a transfer or a split, and the rules to create for labels it does not know. | Medium |
| **Entering**             | Turns a sentence ("45 € of groceries yesterday") into an entry, from a phone.                                                                                 | Medium |
| **Budgeting**            | Suggests amounts category by category, with the previous year at hand, for the [planning view](budget-planning.md).                                           | High   |

The rules of the book (`import_rule`) are mechanical; the assistant handles what they leave: opaque labels, internal transfers, splits.

## Decisions to take

### Where it runs

- **In the API**, an endpoint `/mcp` over streamable HTTP, behind the same Caddy: no new container, the same authentication and deployment, usable from the phone and from claude.ai.
- A local process (stdio) would need database access or a token on each machine: rejected.

Recommended: in the API.

### Authentication

- better-auth has an MCP / OAuth plugin: the client signs in as a user, with no home-made token scheme. A per-user API key is simpler but less standard.
- Whatever the choice: the credential belongs to **one user**, is **revocable** from the account page, and never gives more than the user's role in each book.
- A scope per credential: `read` (the default) or `read` + `write`.

### Reading

- Tools return **aggregates and rows with the fields needed**, not dumps: dashboard, what remains of the budgets, projection, net worth, holdings returns, a filtered journal with a limit.
- Every tool takes a `bookId`; nothing is guessed from a "current book".
- Amounts stay in minor units with their currency, as the API gives them; the assistant does not compute money, the domain does.

### Writing

1. **Off by default**, switched on by the credential's scope.
2. **Two steps.** The assistant never writes in the journal or the budgets directly. It saves a **draft** and the user confirms in the application: the review of an `import_batch` for the reconciliation (it already exists), a list of proposed entries for entering, a proposed grid for budgeting.
3. Anything it does write is covered by the **audit log** (the credential is named as the author) and by **undo**.
4. A `viewer` member never gets a writing tool.

### Privacy

Financial data goes to the model's provider. This is the decision that matters most, and it is the user's.

- Prefer aggregates to lines whenever the question allows it.
- Never send an account number; mask it in the tools' answers.
- A credential can be limited to chosen books; the demo book is the first to try.
- The statement files themselves (`local/statements/`) never go through a tool: only lines already in a batch.

## Steps

1. **Read only (built).** `/mcp`, authentication, per-user read credential. Tools: books, summary, dashboard, budget remaining, projection, net worth, returns, journal search, consistency checks. Proves the authentication and the deployment, and shows whether the assistant understands the book's categories.
2. **Assisted reconciliation.** Tools to read a batch and to record proposals on its lines (the status stays "to review"); the user validates in the existing review screen.
3. **Entry drafts.** Create entries as proposals to confirm.
4. **Budget suggestions.** Propose a year's grid for a category, as a draft.

Each step ends with tests like the other routes' (including a request of another user's book, which must see nothing) and an entry in the online help.

## Open questions

- OAuth plugin or API key: depends on what the clients used (desktop, phone, web) accept.
- Where a "proposed" entry lives: a flag on `journal_entry`, or a batch of its own like the import.
- Whether the consistency checks are also a screen of the application, the assistant then only calling them.
- Which languages the tool descriptions use: the book's names are per language, so tools should return the names in the user's language.

## Step 1 as built

- **Endpoint**: `POST /api/mcp`, stateless streamable HTTP (a server and a transport per request), in `apps/api/src/mcp.ts`.
- **Authentication**: a bearer **access token** per user, not OAuth. better-auth 1.7 has no ready MCP plugin here, and a token works with Claude Code and any client that sends headers. Tokens are `api_token` rows (migration 0057): the SHA-256 of a `cs_…` secret, a name, a scope (`read` only for now) and the last use. The secret is shown once, when made. Tokens are made, listed and revoked from **Assistant access** in the menu (`/api/tokens`, browser session only: a token cannot make tokens). The tokens of a banned user stop working. OAuth stays open for clients that cannot send a header (claude.ai).
- **Tools**: each one is a `GET` of the API's own routes, run in the process with the token's user, so membership checks and row-level security apply unchanged and nothing can write. They are `list_books`, `get_reference`, `search_journal`, `account_balances`, `cash_projection`, `year_dashboard`, `years_overview`, `budgets`, `net_worth`, `holdings`, `holdings_returns`, `loans` and `loan_schedule`. A date left out is the book's own: its demo date, else the server's.
- **Not yet**: the consistency checks (duplicates, forecasts never reconciled, entries without a category) are not a tool yet.
- **Account numbers** are in no answer of step 1: they only appear in import batches, which no tool reads.
