# cash-scout architecture

How cash-scout is built. What it does and why is in the [README](README.md); objectives are referred to as O1 (plan), O2 (project forward) and O3 (control and analyse).

## Overview

```
 Browser (desktop, mobile PWA)
   └─ apps/web     React + Mantine, i18next
          │  HTTPS, typed client
 Node container
   └─ apps/api     Hono + Drizzle, better-auth
          │  SQL, row-level security
 PostgreSQL container
```

Two containers in Docker Compose: one Node container serving the API and the built front end, and PostgreSQL. An optional third service runs backups.

## Repository

A pnpm workspace, TypeScript everywhere:

| Package           | Content                                                                                                                                            |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`        | React front end                                                                                                                                    |
| `apps/api`        | HTTP API, authentication, database access, import                                                                                                  |
| `packages/domain` | Types, zod validation schemas, and pure calculations: what remains of a month's budget, cash projection, yearly balance, loan schedules, net worth |

`packages/domain` has no dependency on the database or the browser. The API and the front end use the same schemas, so a form validates exactly as the server does, and the calculations are tested in isolation.

## Back end

- **Hono** for the HTTP API: very light, and its typed client gives the front end the API's types without code generation.
- **Drizzle ORM** on **PostgreSQL**: schema and migrations in TypeScript, SQL kept visible for reporting queries.
- **better-auth** for authentication: local accounts, secure session cookies, password hashing. OIDC can be added later. There is no public sign-up: the super user, created at first start from `SUPERUSER_*` variables, creates the users (better-auth admin plugin). A forgotten password is reset by the super user, which ends the user's open sessions; users change their own password from the header. No email is sent.
- **Audit log**: who created, changed or deleted what, per book, so members of a shared book can follow changes.

### Book isolation

Books are fully separate (see the README). Isolation is enforced twice:

1. **In the API**: every request names a book; the API checks the user's membership and role before anything else.
2. **In the database**: every book-owned table carries `book_id`, and PostgreSQL **row-level security** lets a request see only its user's books. A query that forgets a filter still cannot read another book.

How the database side works:

- Migrations run as the database owner. The API then runs every query as the role `cashscout_app`, which is not the table owner and cannot bypass row-level security.
- Each request touching book data runs in a transaction that sets `app.user_id` (`withUser` in `apps/api/src/db/client.ts`). Without it, no book row is visible.
- Policies call `app_book_ids(min_role)`, the books of the current user with at least a role. Reading needs membership; changing a book or its members needs the owner role.
- Every other book-owned table gets the same policies, with `editor` for writes (reference data since `0004_reference_isolation.sql`, the journal since `0006_journal_isolation.sql`, budgets since `0008_budgets_isolation.sql`, splits since `0038_splits_isolation.sql`, loans since `0040_loans_isolation.sql`, holdings since `0042_holdings_isolation.sql`, projects since `0058_projects.sql`).
- A child item refers to its parent through a composite foreign key `(parent_id, book_id)`, so it cannot point to another book's item even through a bug.
- Tests check it directly: unfiltered queries, and writes into another user's book that bypass the API.

### Data rules

- **Money** is stored as integer minor units (`bigint`), never floating point, with an ISO 4217 currency code; the number of decimals comes from the currency. The sign is kept as entered; how it reads comes from the category's nature.
- **Currencies**: an entry stores its amount in the account's currency, the exchange rate (`numeric`: 1 unit of the account currency = rate units of the book currency) and the book amount, all fixed when saved. The rate is 1 when the account is in the book currency; otherwise the request gives it, until the rates table suggests one. Changing the amount keeps the saved rate; only an explicit new rate replaces it. An entry cannot move to an account in another currency. Reports sum book amounts. Display-currency views convert with the period's average rate.
- **Planned amount**: set to the amount when the entry is created; the API never changes it afterwards.
- **Rates**: a global `exchange_rate` table (date, base, quote, rate, source), filled daily by a job from the European Central Bank reference rates, plus manual rates per book that take precedence.
- **Derived values** (year, month, category, group, nature) are never stored on an entry; they come from the date and the sub-category.
- **Budget month**: an entry only stores `month_shifted`. Shifted, it counts in the month before (date up to the 15th) or after (`budgetMonth` in `packages/domain`, `BUDGET_DATE` in SQL). Budgets, the dashboard cells and the journal's month filter follow it; balances, projection and matching follow the date.
- **Reference data names** are stored per item in a `names` JSON column, one name per language (`{"fr": "Alimentation", "en": "Food"}`). The API checks them against the book's languages and requires the default one; names in a language the book drops are kept. Entries, rules and reports reference items by id.
- **Archiving** sets `archived_at`: the item stays for past data and is hidden from choices. A new entry cannot use an archived account or sub-category; an existing entry keeps the ones it has. Deleting is refused while an item is in use; merging a sub-category moves its entries to another one, then deletes it, in one transaction.
- **Transfers** are a `transfer` row (the delay in days, a version) and two journal entries that point to it with `transfer_id` and `transfer_leg` (`source` or `destination`), at most one of each. `/books/:bookId/transfers` creates, changes and deletes the three in one transaction; deleting the transfer cascades to its entries. The journal API refuses to change or delete a side except its `reconciled` flag. A change is published as a `journal` event.
- **Opening balance**: an account holds `opening_balance` (minor units of its currency) and `opening_book_amount` (minor units of the book currency, at the rate given when it was set). It is not dated and in no category: an account's balance is its opening balance plus its entries, in the journal balances, the cash projection and the dashboard. `POST /books/:bookId/reference/accounts/:id/opening` sets it, to an amount or from a bank balance (the reconciled entries, up to an optional day, then add up to it).
- **Journal entries** reserve `schedule_id` for schedules; it stays empty until they exist.
- **Loans** are a `loan` row (terms, in minor units of the payment account's currency, and the sub-categories of the capital, interest and insurance) and its `loan_event` rows (drawdown, early repayment, buy-back). The schedule is never stored: `loanSchedule` in `packages/domain` computes it, so the API gives the remaining capital at any date. `POST /books/:bookId/loans/:id/plan` writes a year's payments as planned splits, whose entries carry `loan_id`; running it again adds what lacks, replaces the unreconciled forecasts whose amounts changed and removes those the schedule no longer has. The capital repaid in the journal is compared with the schedules sharing its sub-category, over the months the journal covers ([Wealth](docs/wealth.md)).

- **Projects** are a `project` row (a name, optional start and end dates, `archived_at`; [Projects](docs/projects.md)) linked to entries by `journal_entry_project` and to statement lines by `import_line_project`, so there can be several. Never on the sides of a transfer (the API sees to it). Only entries that already have it can keep an archived project. `GET /books/:bookId/projects` lists them with their number of entries and net amount; `GET .../projects/:id` adds the entries by sub-category and month, which the page groups by category. Deleting a project takes it off its entries in the same transaction. The journal reads `?projectId=`, and `POST /journal/bulk-project` adds a project to several entries, or takes it off them. A change is published as a `journal` event.
- **Holdings** are a `holding` row (a type, an optional acquisition), its categories with a role (`holding_category`: a category is in one row at most), its `valuation` rows (a value in minor units of the book currency, one a day) and the loans that point to it (`loan.holding_id`). A holding type is reference data (`holding_type`), which an account may point to. A category shared by several holdings is an `allocation` with its holdings and, per year, percentages that add up to 100; the allocation itself is computed, not stored ([Wealth](docs/wealth.md)). `GET /books/:bookId/holdings/returns` computes each holding's performance between its valuations and its yearly figures (`returns.ts` in `packages/domain`) from the journal, the valuations and the loans' schedules.

### Concurrent use

A book can be open in several windows at once, by one member or several.

- **Versions**: books and every row edited by the app (reference items, journal entries, budgets) carry an integer `version`, raised by each update. A client sends back the `version` it read with its change; if the row has moved on or is gone, the API answers 409 and the client reloads. Without a `version` the change wins, which is what scripts and imports use.
- **Events**: `GET /api/books/:bookId/events` is a stream of server-sent events, open to members. After each successful change under `/books/:bookId`, a middleware publishes its scope (`book`, `members`, `reference`, `journal`, `budgets`, `loans`, `holdings`) and the windows reload the matching queries. Events carry no data, so nothing is read with another user's rights. A window that lost its connection reloads the whole book when the browser reconnects.
- **Undo**: a trigger on every book-owned table records each changed row, before and after, in `undo_change`, grouped by transaction into `undo_action` (one per user and book, the last 20 kept; `0044_undo.sql`). `undo_apply` plays the user's last action backwards, or the first undone one forwards again, with the user's rights. Each row must still be as the action left it, its `version` aside, or nothing is done (409); a restored row gets a new `version`. Foreign keys are `DEFERRABLE`, so rows come back in any order and references are checked at the end of the undo: a new foreign key must be declared deferrable too. Book settings, languages and members are not recorded, nor are the creation and import of a book.
- **Limit**: the event bus is in the memory of the API process. Running several API instances needs a relay between them, for example PostgreSQL `LISTEN` / `NOTIFY`.

### Reports and projection

- Pivots, dashboards and history are computed in SQL (`GROUP BY` over the journal joined with reference data) and returned as rows (O3).
- What remains of the budgets, and the cash projection, are computed on demand by `packages/domain` from the journal, schedules and budgets, so they are never stale (O1, O2).
- If volumes ever require it, aggregates can be cached per book and month; not needed at household scale.

### Import

Reference data and journals are imported from CSV files by `pnpm import:reference` and `pnpm import:journal`, in one transaction and with the rights of an editor of the book ([format](docs/import.md)).

For bank statements: CSV and spreadsheet (`.xlsx`, `.xls`) reading, OFX and QIF parsing, column mappings kept as import formats of the book and recognised by the headers of a file, classification rules, and matching against unreconciled planned entries live in the API. Import runs as a preview first: the user reviews, classifies unknown labels, creates rules, then confirms. A statement file read for an account is kept as an `import_batch` with its `import_line`s, shown to editors only (a viewer gets them in the book export), so that a review can span several sittings; a line already held by an earlier batch of the account is flagged by its fingerprint. In the review each line becomes a new entry (a sub-category) or an existing one (a proposal: same account and amount, a date within 5 days, one line per entry), or is ignored; importing a batch writes its validated lines in one transaction, as reconciled entries that keep the id of their batch (`journal_entry.import_batch_id`); a line declared a transfer creates both sides, the other account's left unreconciled for its statement to match; and can set the account's opening balance from the statement's last balance; an import can be undone. The book's import rules (`import_rule`: conditions on the text, bank category, direction and amount; actions on the sub-category, description and ignoring) are pure functions of `packages/domain` (`rules.ts`) applied by the API to the lines of a batch; they propose, the user accepts.

## Front end

- **Vite**, **React**, **TanStack Router** (routes) and **TanStack Query** (server state).
- **Mantine** for components: forms, date pickers, notifications, dark mode, locale support.
- **TanStack Table** for the pivot view and the journal; **ECharts** for charts.
- **Column titles never scroll away**: in every table of data, the row of column titles stays in view while the rows scroll. `DataTable` (`apps/web/src/table.tsx`) does it; use it for a new table.
- **Responsive**, for desktop and mobile web, installable as a **PWA** on the phone. Always online: no offline entry.

### Internationalisation

- No user-facing text in the code: **i18next** with **ICU** message files, one per language (`locales/en.json`, `locales/fr.json`).
- Dates, numbers and amounts formatted with `Intl` for the user's locale.
- A language is added by contributing a message file, without code changes. Each user picks their interface language; reference data names follow it, with the book's default language as fallback.

## Local development

Everything runs on the developer's machine before any server exists. Two modes, same database:

| Mode            | How                                                                                                                                    | Used for                                                                           |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **Dev**         | `docker compose up db` starts PostgreSQL only; `pnpm dev` runs the API and Vite on the host with hot reload                            | Daily coding                                                                       |
| **Local stack** | `docker compose --profile stack up --build` runs the same `app`, `db` and `backup` services as on a server, at `http://localhost:8080` | Testing the image, migrations at start, backup and restore, before each deployment |

- **Requirements**: Node 22 LTS, pnpm (through `corepack enable`), Docker Desktop (WSL 2 on Windows).
- **Configuration**: `.env.example` is versioned; each developer copies it to `.env`, which is ignored.
- **Tests**: `pnpm test` runs the API tests against a `<database>_test` database on the same server, recreated at each run; CI does the same with a PostgreSQL service.
- **Demo data**: `pnpm seed` creates fictitious users and books (a private book, a household book, schedules, budgets in two currencies), so every screen can be tried without real data.
- **Real data stays out of the repository**: imports of real books, dumps and the local restic repository go to `local/`, which is ignored by Git. Tests and examples use fictitious data only.
- **Backup in local**: the `backup` service writes dumps to `local/backups` and its off-site copy to a restic repository in `local/offsite`, so the full backup and restore cycle is tested before a real destination is chosen.

## Deployment

- `docker-compose.yml` with:
  - `app`: one Node image built from the workspace, serving the API and the static front end;
  - `db`: PostgreSQL, data on a named volume;
  - `backup` (optional but recommended): see [Backup](#backup).
- Configuration through environment variables; migrations run at start.
- A release is a Git tag `vX.Y.Z`, the only record of the version: `scripts/release.ps1` makes it from the workstation, `scripts/deploy.sh` installs the latest one and passes it to the image build, and About shows it.
- HTTPS is left to the host's reverse proxy (Caddy, Traefik, nginx).
- Step-by-step installation, update, data moves and restore: [Deploying to a server](docs/deployment.md).

## Backup

The database holds years of financial history that cannot be rebuilt, on a private server with no managed service behind it. At household scale it weighs a few megabytes, so simple full dumps are enough; continuous archiving (WAL, point-in-time recovery) is not worth its complexity when entries are typed by hand and a lost day can be re-entered.

| Layer              | What                                                                                                                                                                                                                                        | Protects against                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Nightly dump       | The `backup` service runs `pg_dump` (custom format) every night into a mounted folder. It keeps 7 daily, 4 weekly and 12 monthly dumps.                                                                                                     | Database corruption, a bad manual operation on the server                |
| Pre-migration dump | The `app` service dumps the database before running migrations at start. If a migration fails, the app does not start.                                                                                                                      | A faulty upgrade                                                         |
| Off-site copy      | The `backup` service sends the dump folder to another place with **restic**: encrypted on the server before sending, deduplicated, to any restic backend (S3-compatible storage, SFTP, a disk on another machine).                          | Loss of the server or its disk                                           |
| Book export        | A member of a book, whatever their role, exports it as a versioned JSON archive: reference data, journal, budgets, rules, statements. Importing it creates a new book, on the same instance or another one ([format](docs/book-export.md)). | Restoring one book without rolling back the others; leaving the instance |

- **Encryption**: the restic password is kept outside the server, in the administrator's password manager. Without it the off-site copy is unreadable, by anyone.
- **Restore is tested**: `scripts/restore-check` restores the latest dump into a temporary PostgreSQL container and checks it (migrations level, row counts per book, journal balances). The `backup` service runs it weekly and reports the result in the super user's admin page; CI runs it against a test dump.
- **Mistakes by users** (a wrong deletion, a bad import) are handled in the application first: the audit log shows what changed, and an import can be undone as one batch. A full restore is the last resort, because all books share one database and it would roll them all back; the book export covers the case of one book.
- **As built**: the layers run as host scripts and a crontab rather than a `backup` service: `scripts/backup.sh` (dump), `scripts/offsite.sh` (restic copy of the dumps and `.env`) and `scripts/restore-check.sh` (restore test, run by hand). Failures are signalled by a healthchecks.io ping instead of the admin page ([deployment](docs/deployment.md#off-site-backup)).
- **Monitoring** (planned): the admin page shows the date and size of the last dump and of the last off-site copy, and warns when either is older than two days.

## Quality

- **Vitest** for `packages/domain` and the API, against a real PostgreSQL in tests.
- **Playwright** for main flows: entry, import, budget, projection.
- ESLint and Prettier; CI on GitHub Actions.

## License

MIT.
