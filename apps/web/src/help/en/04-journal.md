# Journal

The journal holds one entry per transaction, **past or future**, for the open book.

## An entry

| Field           | Notes                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------ |
| Date            | Year and month are derived from it                                                               |
| Account         | Its currency is the entry's currency                                                             |
| Sub-category    | Sets the category, group and nature                                                              |
| Description     | Free text                                                                                        |
| Amount          | **Signed**, as on the bank statement: −12.50 for a payment                                       |
| Exchange rate   | Shown when the account is not in the book's currency. Kept when saved, so past totals never move |
| Original amount | Optional, for information: what you really paid in another currency                              |
| Reconciled      | Matched with the bank statement. An entry that is not reconciled is a **forecast**               |

The category decides whether an amount is income or spending, never its sign.

## Budget month

An entry counts in the month of its date. When it falls just before or just after the month it belongs to (a salary paid on the 31st, a rent taken on the 2nd), tick **Count in …**: up to the 15th it counts in the month before, from the 16th in the month after. The journal says so next to its date (“→ Nov”).

- Budgets, the dashboard and the journal's period filter follow that month.
- Balances, the projection and reconciling always follow the date.
- When importing a statement moves a forecast to another month, the box is ticked for you, so that it stays in its month.
- If you change the date, the box stays ticked as long as the same month can be reached.

## Entering fast

- **New entry** opens the form. **Start from a frequent entry** proposes the entries you made yourself most often in the last 12 months (planned ones are left out), dated today. A new entry is ticked **Reconciled**: untick it to enter a forecast. That forecast is not a planned entry: it uses up the budget grid (see [Budget](06-budget.md)).
- The arrow of **New entry** also starts a **split**, a **transfer** or a **compensation**.
- **Duplicate** copies an existing entry.
- **Mark reconciled** and **Mark as forecast** change the status of an entry from the list.

## Acting on several entries

Filter the journal, then click **Select** (on a phone, under **Filters**): every entry shown is ticked. Untick those to leave alone, then choose **Mark reconciled**, **Mark as forecast**, **Change sub-category**, **Labels**, to add or remove one (see [Labels](04-projects.md)) or **Delete**. **Undo** takes back the whole action at once.

- Only the entries loaded are concerned: on a long period, the journal tells how many it shows.
- **Delete** leaves the sides of transfers and the parts of splits: open one to delete the whole.
- **Change sub-category** also changes parts of splits, except to a transfer sub-category, but not transfers.
- Marking one part of a split marks the whole split.
- Compensations and budget lines have no tick box.

## Splits

A **split** counts one bank movement in several sub-categories. Example: a manager pays you 850 of net rent, which you record as 1000 of gross rent and −150 of management fees. **New entry ▾ › New split**, the account, the **bank amount** (850) and a line per part.

- One of the parts is the **remainder**: its amount is the bank's minus the other parts, and is worked out for you. Pick it with the round button.
- Each part is an ordinary entry, marked **⑂** with the bank amount. The date, account and reconciled state are those of the whole split. Open one of the parts to change the split, add or remove parts, duplicate it or delete it whole.
- **Split** (in the form of an ordinary entry) makes an existing entry, an imported one for instance, the remainder of a split: its bank amount does not change, and the statement line stays linked to it.
- A split changes neither the totals nor the balances: each part counts in its own category, and the account moves by the bank amount.
- Sub-categories of a transfer category are not offered. For a loan, split the capital and the interest into two sub-categories.
- Plan them with the budget's [Schedule](06-budget.md). When a statement is imported, a line is matched to the planned split and the remainder takes the difference (see [Bank statements](08-bank-statements.md)).

## Compensations

A **compensation** counts an amount in two sub-categories without any money moving. Example, in a shared book: a member pays 50 of groceries from their own account. **New entry ▾ › New compensation**, the account, 50, with _Contribution_ in + and _Food_ in −.

- It shows as two lines, with a **±** mark, on an account in the book's currency, with nothing to reconcile. Choose the account of the movement it goes with: it shows next to it.
- Open either line to change, duplicate or delete the whole compensation.
- The amount is positive, in the book's currency. For a refund, swap the two sub-categories.
- Both lines count in the totals and the dashboard, and use up the budget of their categories. They cancel out: the account balance does not move.
- Sub-categories of a transfer category are not offered.
- Nothing is linked between books: in their own book, the member records their ordinary bank entry.

## Finding things

The journal shows **one account at a time**. Pick it in the list at the top, which gives each account's reconciled balance; the journal keeps the choice for each book. An orange dot counts an account's past forecasts.

Each entry shows the account's **balance** once it is counted, forecasts included, as on a bank statement. Filters hide entries but leave that balance as it is.

The journal opens on two months: up to the 15th, the previous month and the current one; from the 16th, the current month and the next one. Filter by period (year, months), category, sub-category, status and free-text search. **Filters** opens the category and status choices; the status choice **Compensations** shows only the compensations. The header shows the income, spending and net of what is displayed. A line marks **today** between past and future entries.

## Forecasts and reconciling

Enter what you know is coming (rent, a bill) as a forecast. When the bank shows it, set the amount to the bank's and tick **Reconciled**. Forecasts feed the cash projection.

## Budget lines

At the end of each month budgeted in a category's grid, a computed **Budget** line shows what is still expected, on the budget's account (see [Budget](06-budget.md)). It cannot be edited; reconciling it lets the rest go. To see the entries only, turn **Budget lines** off in the filters.

A message above the journal reports the past entries of the account shown that are not reconciled, Budget lines included.

## Account chart

At the bottom of the journal, a chart shows the balance of the account shown day by day, past and projected. The other filters do not act on it. Change its start and length from its own controls, or hide it.

**Overdrafts are shown loudly**: the part under zero turns red, and a message gives, per account, the stretch of the overdraft and its lowest point.
