# Labels

Design notes from a brainstorm. The application says **label** (decided on 2026-12-22); the code, the database and the API keep `project`, since `label` there is the bank's wording of a statement line. These notes use "project".

**Built:** the model and API (`/books/:bookId/projects`, `?projectId=` and `bulk-project` on the journal), the Projects page and the page of a project, the Project field in the entry, split and compensation forms, the selection action and the filter of the journal, the book export, the online help and the README. The year-long demo book has no project yet.

## Intent

Follow what a particular subject costs: a trip, works on a house, a wedding. The spending of a subject is spread over many categories and many months; a **project** gathers it without changing how it is treated.

A sub-category says what an entry is, a category says how it is treated (budget). A project says why: it is a third axis, independent of the other two.

## Model

A **project** is reference data of the book, like a nature or a holding type: a name and an archived state. No kind is hard-coded. The name is plain text, not one per language of the book: "Japan 2027" has no translation, and two projects of a book do not share a name. It may have a start and an end date, for information; they are not yet used to propose the project. Projects may last several years.

A journal entry has **zero or one project**. This is a nullable key on `journal_entry`, as `split_id` and `loan_id` are.

- **One project only**, not several tags: the totals of the projects then partition the entries, nothing is counted twice, and the form has a single field. Going to several tags later would mean a link table in place of the key.
- The project belongs to the **entry**, not to a group. The parts of a [split](splits.md) may have different projects: the 20 of souvenirs in a mixed purchase belong to the trip, the groceries do not.
- The two sides of a [compensation](compensations.md) may each have a project, for instance a friend's refund counted against the trip.
- The sides of a **transfer** have none: they are not spending.
- The total of a project is a **net cost**: spending and income (refunds, insurance) add up with their signs, in the book currency (`book_amount`), so foreign-currency trips need nothing more.

## A lens, not a bucket

A project changes no total elsewhere. An entry of a project still counts in the budget of its category, in the year dashboard and in the cash projection. The project only gives another way to find and add up entries.

## Tagging

Tagging one entry at a time would not be used. So:

- The **form** of an entry has a Project field.
- In the **journal**, a selection of several entries can be given a project, or have it removed. The sides of transfers in the selection are left alone, and the action says how many. The usual filters by date and account, and a filter by project, help to select the entries of a stay. As the journal shows one account at a time, the filter combines with that account.
- A part of a split is tagged as any entry. Splitting an entry gives the new part the entry's project, to be changed in the form; a part left without a project in a request keeps its own.
- Duplicating an entry keeps its project. Copying the previous year in the budget's plan does not: a project is a subject of its own time.

## The project page

One page per project, from the **Projects** entry of the book's menu:

- the net cost, which reads as a cost (spending positive, refunds and income reducing it), and the number of entries;
- the breakdown by category, then by sub-category, the heaviest first;
- the timeline, by month, when the entries span several months;
- the list of its entries, over all accounts, read-only.

Archiving a project hides it from the choices of the forms; its entries keep it. Deleting one clears the project of its entries, in one action that can be undone.

## Planning

The planned amount of an entry already exists, and forecast entries are allowed. A trip prepared in advance, with its flights booked, therefore gives a **planned against actual** per project with no new mechanism. This is left to a second version.

## Labels in statement rules

A [statement rule](bank-import.md#rules) can give a label. It is chosen **apart** from the rest: the first fitting rule that has one gives it, whatever rule decides the sub-category, so that "payments in yen → Japan 2027" adds to "supermarket → groceries". A rule that only gives a label leaves the line to the rules after it.

The review shows the label of each line, to change or remove. The line remembers the rule that proposed it (`import_line.project_rule_id`): a label chosen by hand stays when the rules are tried again. Transfers and ignored lines have none. A split takes it on all its parts. A line reconciled with an entry gives it its label only when the entry, or the whole split, has none, and undoing the import takes it back. An archived label is not proposed.

## Other effects

- **Undo and redo:** the new table needs the undo trigger and deferrable foreign keys, as the other tables of the book.
- **Book export and import:** projects and the key on entries join the file.
- **Demo books:** an example project in the demo book is still to be added (the book file is not generated).
- **Entry suggestions:** unchanged.
- **MCP server:** the entries' `projectId` is already in what the server reads; the list of projects and their totals are not exposed yet (see [MCP](mcp.md)).
- **Documentation:** README (journal), online help in English and French.

## Left for later

Not in the first version: planned against actual, a label chosen for a whole batch or for the selected lines, the project in the budget and the Evolution view.

Deleting a project makes its entries lose it; archiving is the usual way.

## Out of scope

- Several projects per entry.
- A budget of its own for a project, separate from the categories' budgets.
- Excluding a project from the usual totals, to isolate exceptional spending: it changes the meaning of the figures and would be discussed apart.
- Sharing costs between people, and debts between them.
- Projects on the sides of a transfer.
