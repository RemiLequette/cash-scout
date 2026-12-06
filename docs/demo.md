# Example book and demo script

A fictitious household book that uses every feature of the app, to show cash-scout without showing real accounts, and to try it. Everything in it is invented: the people (Alex and Camille), the banks, the lenders, the amounts.

- **The book**: [`examples/famille-exemple.json`](../examples/famille-exemple.json), a [book file](book-export.md). It is tested: `apps/api/src/example-book.test.ts` imports it.
- **A statement to import during the demo**: [`examples/releve-depenses-decembre.csv`](../examples/releve-depenses-decembre.csv), in the Boursorama format, for the Spending account.

## Loading it

1. Sign in as the user who will give the demo, on the list of books choose **Import a book** and pick the file. The book _Famille Exemple_ appears, owned by that user. Importing again makes another copy; delete the old one by hand.
2. Optional, to show sharing: in **Settings and members** of the book, add a second user as a member (editor or viewer). Members are not part of a book file.
3. Better for a public demo: use a user of its own, so that the list of books shows nothing else.

The story is told **as of 29 November 2026**: the journal is reconciled up to the 20th, and the year ahead is planned. The file makes it a **demo book** at that date (the book's _demo date_, in its settings), so the app shows it as of that day whenever it is shown, and the figures below hold. Changes made during a demo stay: import again from the file for a fresh copy.

## What is in it

| Area       | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Book       | Euros, interface and names in French and English                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Accounts   | Current account (low-balance threshold 500), Spending account, Savings passbook (given the holding type _Cash savings_), a rental account, a travel account in pounds                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Reference  | 11 groups (two nested), 35 categories, 56 sub-categories (one archived: _Print press_), natures including _Exceptional_, two balances, three holding types                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Journal    | January 2024 to November 2026, about 1,700 entries: salaries as splits (net pay and tax withheld), planned and reconciled entries with variances, transfers with a delay and between currencies, compensations, an entry paid in dollars, an entry counted in the budget of the month before                                                                                                                                                                                                                                                                                              |
| Budget     | 2025, 2026 and 2027: grids per category with the account they are spent from and assumptions; planned entries; months up to October 2026 settled, November still open                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Projection | A roof repair planned for 14 January 2027 that puts the current account in overdraft until 27 January (lowest point about −660 €)                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Statements | Rules; an October statement already imported; a November statement of six lines waiting for review, one of which matches a planned entry                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Loans      | _Emprunt maison_ (220,000 € at 3.8 %, 20 years, insurance on the capital, a rate renegotiation in September 2025, a partial early repayment in June 2026 with penalty) and _Prêt auto_, _Prêt studio_ and _Prêt appartement_; payments planned as splits and reconciled up to today, capital checked against the journal                                                                                                                                                                                                                                                                  |
| Holdings   | _Maison_ (financed by the home loan, bought during the journal: the bank's payment to the seller is a compensation), _Studio loué_ and _Appartement loué_ (rented, each with its loan and its own categories, bought before the journal; the flat is in deficit), _Assurance-vie Horizon_ (payments and a withdrawal), _PEA Actions_ (not valued since June 2025, so the Statement flags it), _SCPI Atlas_ (sold and archived); property tax shared between the house and the studio, 70 / 30 for each year, and the tax on rents between the two rentals, in proportion to their results |
| Net worth  | 2023 to 2027, about 325,000 € at the end of 2026, by holding type, with the loans below zero                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

## Demo script

About 30 minutes. The wording is for the English interface; in French, _Patrimoine_ is the Wealth page, _Actif_ a holding and _Emprunt_ a loan. Each step says what to open, what to point out, and what to try.

### 1. The journal (O2, O3) · 4 min

Open the book. The journal opens on November and December 2026.

- The **today** line splits what is past and what is ahead. Past entries are green _reconciled_; the others are orange _forecasts_.
- **Budget lines** at the end of the month show what the grid still expects, for instance food.
- The message _1 past entry is not reconciled_ is the swimming course, waiting for the bank statement (step 5).
- Open a **salary**: a split. One bank movement, counted as net salary and tax withheld.
- Open an **Épargne mensuelle** line: a transfer, two entries, left out of the totals.
- Filters: choose the Spending account, then search _Station_.

### 2. The cash projection (O2) · 3 min

At the bottom of the journal, the account chart.

- The red message: the **current account is overdrawn from 14 to 27 January 2027**. The cause is a planned roof repair of 5,000 €.
- Open that entry and change its date to 28 January, or add a transfer from the Savings passbook on 12 January, and watch the overdraft go away.
- The travel account has its own chart, in pounds.

### 3. The budget (O1) · 4 min

Open **Budget** and choose 2027.

- Each category has a monthly **grid**, the account it is spent from, and **assumptions** in words.
- **Planned entries** add to the grid: salaries, bills, savings, the loan payments.
- Compare with 2026, where past months are settled and November is open: the budget line of a month is what the unplanned entries have not used.

### 4. The year dashboard and Evolution (O3) · 4 min

- **Dashboard**, 2026: natures in the order the book chose, with two **balances** (current, and with the exceptional spending). Expand all. Click a cell: the entries behind it appear below.
- The block of **account balances** at the bottom: past months are actual, December onward is projected.
- **Evolution**: the same rows, one column per year, with a chart by nature below. Switch to _Per month_.

### 5. Importing a bank statement (O2) · 4 min

Open **Import**.

- Two kept statements and the **rules** that propose a sub-category from the bank's label.
- Open the November statement: three lines come with a proposed sub-category from a rule, one is a candidate for the planned swimming course, one is proposed to be ignored by a rule (the card authorisation of 1 €), one has nothing yet. Accept the proposals, choose a sub-category for the garden centre, match the swimming line to its forecast, and import. The forecast is reconciled with the bank's amount and the message in the journal disappears.
- Live: import `examples/releve-depenses-decembre.csv` for the Spending account in the Boursorama format. Four lines, the supermarket and the bakery are recognised, the others are chosen on the spot, and a choice can become a rule.
- **Undo the import** puts everything back.

### 6. Wealth · 10 min

Open **Wealth**.

- **Net worth**: years, then months of 2026. The chart is stacked by holding type with the loans below zero, the net worth is the line. Expand the blocks: _Cash savings_ is the Savings passbook (an account with a holding type), _Property_ the house, the studio and the flat, _Investments_ the life insurance and the PEA. The SCPI, sold in April 2026, counts until then.
- **Holdings**: the types in their order, the value and its date, _to value_ on the PEA. Open the house: its acquisition, its loan, its categories, its valuations. At the bottom, the shared category _Property tax_ and its percentages by year.
- **Statement**: one line per holding to type in a new value at a date; try one for the PEA and watch the net worth follow.
- **Returns** (O3): in **Holdings**, the _Gain_ and _Yearly return_ columns since each start. Open the life insurance: is the manager doing well? A line per year, the withdrawal of February 2026 counted as capital taken out; choose two dates to measure between them. Open the SCPI (_Show archived_): a sale is the price taken out and a value of 0.
- **A rented flat**: open the _Rented flat_, then the _Rented studio_. The yearly figures give rent, costs, the share of the tax on rents, interest and insurance, the net result, the capital repaid, the net cash and the change of value. The flat is in deficit, so its share of the tax is positive: it saves tax that the studio would otherwise pay. Above, _All included_ gives the return on one's own money, loan and rents counted; switch to _Value only_ to see what the property's price alone did.
- **Loans**: the home loan. Events: the renegotiation and the early repayment. The schedule is computed, never stored, and each payment shows whether it is planned or reconciled. The remaining capital is checked against the capital repaid in the journal. Try **Add an event**, for instance an early repayment, and the schedule and the net worth move; delete it afterwards.

### 7. Reference data, languages, backup · 3 min

- **Reference data**: groups nested, categories with their code and nature, sub-categories. Archive or merge a sub-category; the entries follow.
- Switch the interface to French in the ☰ menu: names come in French, or in the book's default language when one is missing.
- The **natures and balances** list is the order of the dashboard.
- **Export the book** in the menu of the book: the whole book as a file, which is how this example is kept.

## What not to promise

Not built: schedules of recurring entries, market prices, a view across several books. See the [README](../README.md) and [Wealth](wealth.md).

## Keeping the example up to date

A change to the book file format raises its version and the test above fails. To refresh the file: import it, change the book in the app, export it, replace the file, and check that the test and the figures of this page still hold. A file written by an older version is still read.
