# Projects

Design notes from a brainstorm.

**Status:** not built. The decisions below are settled; what is left open is listed at the end.

## Intent

Follow what a particular subject costs: a trip, works on a house, a wedding. The spending of a subject is spread over many categories and many months; a **project** gathers it without changing how it is treated.

A sub-category says what an entry is, a category says how it is treated (budget). A project says why: it is a third axis, independent of the other two.

## Model

A **project** is reference data of the book, like a nature or a holding type: a name and an archived state. No kind is hard-coded. It may have a start and an end date, for information: they help to propose the project and to archive it once over. Projects may last several years.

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
- In the **journal**, a selection of several entries can be given a project, or have it removed. A filter by project, and the usual filters by date and account, help to select the entries of a stay.
- A part of a split is tagged as any entry; splitting an entry keeps its project on every part, to be changed by hand.
- Duplicating or copying the previous year keeps the project of the entry.

## The project page

One page per project:

- the net cost, and the number of entries;
- the breakdown by category, then by sub-category;
- the timeline, by month (by day when the project is short);
- the list of its entries.

Archiving a project hides it from the choices of the form; its entries keep it.

## Planning

The planned amount of an entry already exists, and forecast entries are allowed. A trip prepared in advance, with its flights booked, therefore gives a **planned against actual** per project with no new mechanism. This is left to a second version.

## Other effects

- **Undo and redo:** the new table needs the undo trigger and deferrable foreign keys, as the other tables of the book.
- **Book export and import:** projects and the key on entries join the file.
- **Demo books:** one example project, with dates relative to the demo date.
- **Entry suggestions:** unchanged.
- **MCP server:** the projects and the entries' project are exposed read-only, once the server exists (see [MCP](mcp.md)).
- **Documentation:** README (journal), online help in English and French.

## Left for later

Not in the first version: planned against actual, the project in the statement import (a project chosen for a batch or a line, or given by a rule), the project in the budget and the Evolution view.

Deleting a project makes its entries lose it; archiving is the usual way.

## Out of scope

- Several projects per entry.
- A budget of its own for a project, separate from the categories' budgets.
- Excluding a project from the usual totals, to isolate exceptional spending: it changes the meaning of the figures and would be discussed apart.
- Sharing costs between people, and debts between them.
- Projects on the sides of a transfer.
