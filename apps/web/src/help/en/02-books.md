# Books and members

A **book** is a fully separate set of finances: its own journal, accounts, reference data and budgets. Nothing is shared between books. A typical setup is one private book per person plus one for the household.

## Roles

Each member has a role in each book:

| Role       | Can                                              |
| ---------- | ------------------------------------------------ |
| **Owner**  | Everything, including members and reference data |
| **Editor** | Enter transactions and budgets                   |
| **Viewer** | Read only                                        |

A book with one member is private; with several, it is shared.

The browser tab carries the name of the open book and of the page shown, and a bookmark takes it over.

## Settings and members

Open **Settings and members** in the book's menu. An owner can:

- **rename** the book;
- choose the **languages** of the book. Categories and accounts get a name in each; every member reads them in their own language, or in the book's default one when a translation is missing;
- choose the **first month of the year** (see below);
- make it a **demo book** (see below);
- **add or remove members**. Users are created by the super user, on the **Users** page;
- delete the book.

A member can leave a book.

## The first month of the year

By default the year runs from January to December. If your accounts follow another rhythm (a school year, a financial year starting in July), choose its **first month**: a year always has **12 months**, from that one.

- A year is named after the year it **begins** in: with July, "2026" runs from July 2026 to June 2027, and shows as "2026-2027".
- Budgets, the dashboard, the evolution page and the planning of transfers follow it, and the month columns start at the first month.
- Returns, net worth and loans stay in calendar years.
- The month can no longer change once a **budget** exists, because a grid of 12 amounts would be read at other months. Choose it before budgeting.
- It is part of the exported file.

## Demo book

A demo book shows the app without showing real accounts. It is **shown at a fixed date**, its **demo date**, instead of today: its story stays the same whatever day it is shown.

- Everywhere in this book, "today" is the demo date: the _today_ line of the journal, past forecasts, the cash projection, the current month of the dashboard and the budget, returns, loans and the date proposed for a new entry.
- A **Demo** badge with that date shows beside the book's name.
- The book can still be changed, for the demonstration.
- The demo date is part of the exported file: an imported demo book is ready to show.

To make it a real book, clear the demo date in **Settings and members**.

## Undo and redo

The **↶** and **↷** arrows, at the top right, undo and redo your last changes in the open book; **Ctrl+Z** and **Ctrl+Y** (or **Ctrl+Shift+Z**) do the same, except in a field being typed in, where they act on the text.

- A change is everything one save changed: a transfer and its two entries, a loan plan and its payments, or a statement import are undone at once.
- The **last 20** changes of each member are kept, from one session to the next and whatever window made them.
- You undo only your own. If someone has since changed what you want to undo, or used what you had created, the undo is refused and nothing moves.
- A new change clears what could be redone.
- The book's settings, languages and members are not undone. A viewer has no arrows.

## Exporting and importing a book

**Export the book**, in the book's menu (every role, viewers included), downloads the whole book as one file: reference data, accounts, journal, loans, holdings and their valuations, budgets, rules and imported statements. Members are not part of it.

**Import a book**, on the list of books, creates a **new** book from such a file, on this installation or another one; you are its owner. Nothing is ever merged or replaced: to go back to a copy, import it, compare, then delete the old book. An installation older than the one that wrote the file may refuse it: update it first.

The file holds account numbers and bank labels in clear text: keep it as you would a bank statement. A viewer's file is complete too, imported statements and rules included. A member who exported it keeps that copy, and can import it, even after being removed from the book.

## The super user

The super user maintains the installation: it creates users and sets their initial password. It does **not** see a book's data unless it is a member of that book.

## Your password

**Change my password** is in the menu. Your other devices are signed out; this one stays signed in.
