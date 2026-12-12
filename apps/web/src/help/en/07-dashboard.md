# Dashboard

The **Dashboard** reads one year at a glance. It never changes data, and every member can see it, viewers included. Amounts are in the book's currency.

## Reading it

- **Columns**: the 12 months, the year's total and the value per month (a twelfth of the total, forecasts included).
- **Rows**: your natures and balances, in the order set in the reference data. A nature opens on its groups, categories and sub-categories. Use _Expand all_ and _Collapse all_.
- A category's cell is the sum of the month's entries (by their [budget month](04-journal.md)), reconciled or not, and of its Budget line. Future values are shown differently from past ones. The current month is shaded.
- The **Budget** line appears under an expanded category, so that its sub-categories and this line add up to the category.
- **Round** hides the cents.
- **Transfers**, above the balances, gives what transfers brought into (positive) or took out of (negative) the accounts, by date. Unfold the line for each account, and select a cell to see its entries. The overall line is not zero when a transfer straddles two months.
- **Account balances at month end** sums the entries up to each month's end. Future months are the projected balance. Compensations, which have no account, move no balance. Balances follow the dates: with entries counted in another month, a month's change may differ from the sum of its cells.

## Detail panel

Select a cell: the panel at the bottom lists the **entries** behind it, read-only. Resize or hide it, and open the journal from there.

## Budget tab

The bottom panel has two tabs: **Entries** and **Budget**. The second is a chart without figures: hover a month to read the amounts. It stands under the month columns of the table and scrolls with it. The month of the selected cell is highlighted.

- **Line shown**: the selected line. A category gives its budget; a group, a nature or a balance adds up its categories. A sub-category or a Budget line shows its **category**, since budgets are per category. Transfers and account balances have no budget.
- **Monthly**: two bars per month, the **budget** (the grid plus the planned amounts of the entries) and the **actual**, **reconciled** entries only, like _Reconciled_ on the [Budget](06-budget.md) page.
- **Cumulative**: two running totals. The budget runs from January to December. The actual stops at the last month past and is carried on, dashed, with the budget of the months left; the month under way counts for the larger of the two, so that an overspend already seen is not wiped out.

Amounts read as in the table. The tab and the view chosen are kept.

## Export to Excel

The **Excel** button saves the year shown as a workbook of two sheets.

- The first one is the grid, folded as on screen: the outline buttons on the left open the rows. Totals, groups and computed balances are formulas: change the amount of a sub-category or of a Budget line and they follow. So do the transfers line and the total of the accounts. The account balances stay values.
- The second one, **Data**, lists one amount per sub-category (or Budget line) and month, with its nature, groups and category, for a pivot table. Transfers are not in it.

Amounts are exact: _Round_ only changes how they show.

## Evolution

The **Evolution** page takes the rows of the dashboard with one column per year, from the first to the last year holding entries or a budget.

- **From** picks the first year shown and hides the earlier ones. The choice is kept. Balances still count the hidden years.
- Each column is the year's total, forecasts and Budget lines included. The current year is shaded, years ahead are shown differently.
- **Per year / Per month**: the year's total, or a twelfth of it. Balances do not change.
- **Account balances at year end** is December's balance of the dashboard.
- The **chart**, under the table, shows for each year one column per nature, stacked by top-level group in the group's colour. A negative group is drawn below zero. Point at a column for its detail. The boxes on the left pick the natures the chart shows; the table keeps them all, and the choice is kept.
