# Budget

The **Budget** page shows a year, category by category. Choose the year with the arrows, then **Plan** on a category. From there, move to another with **Previous**, **Next** or the search by name.

## Two ways to budget, which add up

- The **grid**: an amount per month, without saying which entries will spend it.
- **Planned entries**: future entries of the journal, each with a planned amount.

The budget of a month is the grid **plus** the planned amounts of its entries.

An entry is **planned** when it is created from the budget, or by the schedule of a [loan](09-loans.md). An entry made in the journal, or coming from a statement with no planned line, is **unplanned**, even when dated in the future and not reconciled: it uses up the month's grid and does not appear among the planned entries.

## The grid

Amounts read with the sign of the nature: spending is positive. Last year's budget and actuals are shown above, to help.

- **Account**: the account this budget should be spent from. It is required and drives the projection.
- **Exchange rate** when that account is not in the book currency.
- **Assumptions**: free text on what the plan relies on.

## Following the year

Under the year's **Budget** row, two rows, month by month and in total:

- **Reconciled**: the category's **reconciled** entries. Forecasts do not count, even past ones. The **Actual** row of the previous year counts all entries.
- **Remaining**: the budget less what is reconciled, whether the month is past or not, and whether its Budget line is reconciled or not. It follows the grid and the entries as you type them.

Both read with the sign of the nature. A negative remaining means overspending for spending, and more received than budgeted for income.

Nothing rolls over by itself: to carry over what was not used, add it yourself to the coming months of the grid.

## Filling the grid

The grid fills like a spreadsheet.

- **Move** with Enter and the left and right arrows. While typing, the arrows move in the text; Escape drops what was typed.
- **Select** several months by dragging, Shift+click or Shift+arrows. The sum of the selection is shown.
- **In a cell**: an amount, a formula (`=450*3`), or a change (`+10`, `+3%`, `-5%`, `*2`, `/2`). `-250` is a negative amount.
- **On the selection**, with the field and **Apply**: the same forms; here `-10` takes 10 away.
- **Fill right** (Ctrl+R): the first selected month up to the end of the selection, or to December for a single cell.
- **Copy last year's budget or actuals**: onto the selection, or the whole row when a single cell is selected.
- **Spread a total**: evenly, after the current shape, or after a row of last year. With no total typed, the current one is used.
- **Copy and paste** with a spreadsheet: Ctrl+C copies the selection, Ctrl+V pastes from the active cell. Delete empties a selection.
- **Undo and redo** (Ctrl+Z, Ctrl+Y) until you save.

Reconciled months do not change.

## Planned entries

The list under the grid is edited in place. It is saved with the grid by **Save**, all or nothing: until you save, the journal does not change.

- A line marked **⑂** is a part of a split, whose other parts may be in other categories (hover the mark). Its amount and sub-category change here, but its **day**, **account**, **duplicating** and **deleting** apply to the whole split.
- **Copy the previous year** takes all of the category's entries of the year before, planned or not, one year later, with their description, sub-category and account. Their amount becomes the planned amount. An entry already there (same date, sub-category and description) is not copied again. A split is copied whole, once, whichever of its categories you copy it from. Transfers and the payments of a [loan](09-loans.md) are not copied.
- **Schedule** creates a series of entries: first and last date, frequency, sub-category, description, account, amount. The series is not remembered: these are ordinary entries. **Add a part** creates a series of [splits](04-journal.md): a line per other sub-category, with its planned amount, and the **remainder** that will take the difference with the bank.
- **Tick** rows to give them a new amount or another day, change their account or sub-category, duplicate or delete them. Shift+click ticks a range; the box in the titles ticks all the rows the **filter** shows.
- The **⤓** button of a column title copies the value of the first **ticked** row (the first editable row shown when none is ticked) into all the rows shown below it, ticked or not: tick the row to start from, and the **filter** picks the group. A row that cannot take it is left unchanged (another currency, for an amount or a saved entry).
- The up and down arrows and Enter go from row to row.
- **Undo** takes back the last edit, copy, fill, creation or action on the ticked rows. Several keystrokes in the same field count as one step.

A reconciled entry is not changed here. In this list the amount is the **planned** one: changing it also replaces the expected amount.

## The Budget line

Each month whose grid is not zero has a **Budget** line on its last day, in the journal. Its amount is the grid less the month's **unplanned** entries, never past zero. A refund raises it. When those entries go past the grid, the line shows the amount **over budget**, reconciled or not.

Planned entries do not consume the grid: how they differ from their plan is their **variance**.

**Reconciling** the line lets the rest go and locks the month's cell. Until then the rest is expected, even for a past month. Nothing rolls over from a month to the next.

## Transfers

Transfer categories have no grid, only planned transfers. At the bottom of the Budget page, **Plan** next to **Planned transfers** opens those of the year.

The list has **one row per transfer** and is edited in place, like planned entries: leaving date, delay, sub-category, description, source and destination accounts, planned amount. A transfer belongs to the year it leaves its source account. The amount is typed without a sign. Between currencies, a second amount is the amount received; an account that is not in the book currency asks for its rate.

The journal does not change until **Save**, which writes all or nothing.

- **Copy the previous year** takes all the transfers of the year before, planned or not, one year later. The amount becomes the planned amount. A transfer already there (same date, sub-category, description and accounts) is not copied again, nor one using an archived account or sub-category.
- **Schedule** creates a series of transfers. The series is not remembered: these are ordinary transfers.
- **Tick** rows to give them a new amount or another day, change their source account, destination account or sub-category, duplicate or delete them. Shift+click ticks a range; the box in the titles ticks all the rows the **filter** shows. The new amount leaves transfers between currencies unchanged: type their two amounts on the row. A change of account is skipped on a row whose two accounts would become the same, or, for a stored transfer, whose currency would change.
- The **⤓** button of a column title fills down, as for planned entries. A row is left unchanged when its currencies do not allow the amount or account, or when its two accounts would become the same.
- **Undo** takes back the last edit, copy, fill, creation or action on the ticked rows. Several keystrokes in the same field count as one step.

A transfer with a reconciled side is not changed here. Changing the planned amount also replaces the expected amount of both sides.

## Change of the accounts

At the bottom, _income − spending − savings_ shows what the plan does to your accounts. It is information, not a target.
