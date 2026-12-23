# Wealth

Design notes from a brainstorm.

**Built:** loans (the model and API at `/books/:bookId/loans`, the schedule in `packages/domain`, the planned splits of a year, the remaining capital and its check against the journal, the Loans page, the book export, the online help and the README), then holdings: holding types, holdings with their sub-categories and loans, allocated categories (their data only), valuations, and the Holdings and Statement pages (API at `/books/:bookId/holdings`, holding types in the reference data, `holding.ts` in `packages/domain`), then the net worth (API at `/books/:bookId/net-worth`, `net-worth.ts` in `packages/domain`, the Net worth tab), then the returns: performance between valuations, the yearly figures and the computation of the allocated categories (API at `/books/:bookId/holdings/returns`, `returns.ts` in `packages/domain`).

## Intent

See what a book owns and owes, how it changes over the years, and what each holding earns, from the flows the journal already records and values entered by hand.

- **Loans**: their schedule feeds the budget, and their remaining capital the net worth (O1, O2, O3).
- **Investments** that are not bank accounts, such as a life insurance or a managed portfolio: is the manager doing well? (O3)
- **Property**: its value, its loans, and what it earns once rent, charges, tax and interest are counted (O3).

Each book has its own wealth. Nothing is consolidated across books: a person's private book may hold a share of a household property as a holding of its own.

## What it builds on

- Every account stays a bank account: a balance is its opening balance plus its entries. Savings accounts that work that way (_livrets_) are already accounts and count in the net worth through their balance.
- Money that leaves the accounts for a holding the book does not track, such as a payment into a life insurance, is already an entry in a sub-category of a saving nature. A withdrawal reads as negative saving.
- A loan payment is already a [split](splits.md): capital and interest in two sub-categories.

Wealth adds what the journal cannot hold: **values at a date**, and **schedules** of loans.

## Model

Behaviour is attached to **categories**, never to sub-categories: a sub-category says what an entry is, a category how it is treated (see the README's reference data).

### Holding type (built)

Reference data of the book, like the natures: no type is fixed in the code. A book makes its own, for instance _Investments_, _Retirement_, _Property_, _Liquid savings_.

| Field     | Notes                                                                                        |
| --------- | -------------------------------------------------------------------------------------------- |
| Name      | Per language                                                                                 |
| Position  | The order of the types, which is the order they stack in the net worth                       |
| Frequency | Optional: how often a holding of the type should be valued, in months; an older value is due |
| Archived  | Kept for past years                                                                          |

An **account** can be given a holding type, optionally (`book_account.holding_type_id`). It stays a bank account (its balance is its entries), and its balance stacks under that type in the net worth instead of with the other accounts: a _livret_ under _Liquid savings_. See [Net worth](#net-worth-built).

A type in use (by a holding or an account) cannot be deleted, only archived; an archived type cannot be given again.

### Holding (built)

An item of the book's wealth, in the book's reference data:

| Field          | Notes                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------- |
| Name           | Per language, like other reference data                                                           |
| Type           | A holding type of the book                                                                        |
| Sub-categories | Its sub-categories, each with a **role**: capital (in and out of the holding) or income and costs |
| Acquisition    | Optional, for a holding older than the journal: a date and a total cost, counted as capital in    |
| Archived       | Sold or closed: kept for past years                                                               |

- **Capital** sub-categories hold what goes into the holding and comes out of it: purchase, works, payments into a life insurance, withdrawals, the price of a sale, the capital lent and repaid.
- **Income and costs** sub-categories hold what it brings or costs while held: rent, charges, property tax, management fees, loan interest, insurance and penalties.
- A sub-category belongs to at most one holding, so a flow is never counted twice; a category shared by several holdings is [allocated](#allocated-categories) among them, and none of its sub-categories belongs to a holding. A holding is a precise thing, so it is linked by sub-categories (what an entry is), not by whole categories: the one rule of "behaviour is attached to categories" that gives way, as for the sub-categories of a [loan](#loan). The holding form creates a sub-category on the spot.
- A holding can have several loans; a loan finances at most one holding.
- **Sale**: the price is capital out, in the journal; the holding gets a valuation of 0 on the day of the sale, and is archived.
- A holding cannot use a sub-category of a transfer nature: a movement between the book's accounts is no flow of a holding.
- The loans are linked from the holding (`loan.holding_id`); a loan is changed as a whole without losing its link.
- A holding is deleted only when nothing refers to it (a valuation, a loan, a shared category); otherwise it is archived.

### Allocated categories (built)

A category that concerns several holdings without belonging to one, such as the income tax on rental income, which is paid as one amount. It lists the holdings it is shared by, and each year is allocated among them:

- by default **in proportion to each holding's net result** of the year: its income and costs categories. A holding in deficit gets a negative share: it lowers the tax, which is a gain for it. The current year is allocated on its figures so far.
- or by **percentages entered for a year**, which replace the computed key.

The allocation is computed, never stored on entries. It counts in the holding's yearly figures, not in the journal or the budgets.

The computed key, when the results of the holdings sharing the category do not add up to more than zero (a proportion would then turn the shares upside down): those with a positive result share it in proportion; with none, they all share it equally. The shares add up to the amount to the cent.

What is stored (`allocation`, `allocation_holding`, `allocation_share`): the category, its holdings (two at least), and for the years that have them, a percentage per holding; the percentages of a year name every holding and add up to 100. A category is either a holding's or shared, never both.

### Valuation (built)

A value at a date, entered by hand: `(holding, date, value, note)`, in the book currency. The note says where it comes from (manager's statement, estimate by an agent…).

- No detail of a portfolio: one value for the whole holding.
- Between two valuations the holding is worth the last one; no index or market price fills the gap.
- For a holding older than the journal, the first valuation is its value at that date; with no acquisition, it also counts as its first capital in.
- A holding has one value a day. A value is zero or more; a sale is a value of 0.

### Screens (built)

A **Wealth** entry in the ☰ menu gathers four tabs:

- **Net worth**, the one it opens on: see [Net worth](#net-worth-built).
- **Holdings**: the list with each holding's last value and date, flagged when due, and below it the shared categories. A page per holding gives its value, acquisition, loans (with their remaining capital) and categories; a small chart of its value (it stays what it was last entered until the next valuation) and of the capital put in (the acquisition and the capital flows up to today; without an acquisition, a first valuation older than every flow counts); its valuations; and the journal entries of its sub-categories as a list, forecasts marked.
- **Statement**: a date (today), and one line per holding that is not archived: the last value before the date, a new value and a note, each saved as soon as the field is left. Emptying the value removes the day's valuation. A line is flagged when its last value on or before the date is older than its type's frequency, or when there is none and the type has a frequency.
- **Loans** (built).

The old address of the loans (`?view=loans`) still opens the Loans tab.

### Loan (built)

| Field     | Notes                                                                                                  |
| --------- | ------------------------------------------------------------------------------------------------------ |
| Name      | And the lender, and a free note (contract number, contact)                                             |
| Amount    | Capital borrowed                                                                                       |
| Rate      | Yearly nominal rate                                                                                    |
| Term      | Number of monthly payments repaying capital, from the start of the amortisation                        |
| Start     | Date of the first payment                                                                              |
| Insurance | A rate on the capital borrowed, a rate on the remaining capital, or none                               |
| Before    | What is paid until the amortisation starts: interest only, or nothing (the interest joins the capital) |
| Account   | The account the payments are taken from                                                                |
| Parts     | The sub-categories of the capital, the interest and the insurance                                      |

Events, dated, change the schedule from their date:

- **Start of amortisation**: capital is repaid from the payment of its date or the next; without it, from the first. The term counts from it, so the payments before come on top: banks do both (an anticipation period added to the duration, or a deferral within it), and a deferral within the duration is entered by shortening the term. One per loan.
- **Drawdown**: capital released in steps, as in a purchase off plan.
- **Early repayment**: part of the capital, or all of it. A part keeps either the payment (the loan is shorter) or the term (the payment is lower).
- Each event can carry a free **note**.
- **Rate change**: from its date (for the payments after the day), a new yearly rate: a renegotiated loan, or an indexed rate that moves. It keeps the term (the payment is recomputed over the term left) or the payment (the loan gets shorter or longer), and can carry a penalty. A new contract with another lender is a buy-back and a loan of its own. The effective rate (TEG) stays that of the loan as contracted.
- **Buy-back**: a loan is repaid in full by another one. The old loan ends with an early repayment; the new one is a loan of its own.
- **Penalty**: a repayment or a buy-back can carry a penalty. It is a cost of its own, not part of the capital: a planned entry on the payment account, in the loan's penalty sub-category, which the loan must name to have one.
- **Change of insurer**: from its date, the insurance has new terms (none, a rate on the capital borrowed, or on the remaining capital). It counts for the payments of that day on, unlike the other events.

The schedule is never stored: `packages/domain` computes it from the loan and its events, like the cash projection (`loanSchedule`, in `loan.ts`).

How it is computed:

- A French constant-payment loan: each month the interest is a twelfth of the yearly rate on the capital left, the rest of the payment repays capital, the last payment takes what is left. Amounts are minor units, rounded to the nearest.
- The insurance can be **paid apart**: then it is not in the payment (the payment's total leaves it out), and it has its own account, in the loan's currency, which is the payment account by default. A change of insurer can move it in or out of the payment.
- The insurance is a twelfth of its rate on the capital borrowed, or on the capital left at the start of the month; it is paid before the amortisation when the interest is, and not when nothing is.
- Without drawdowns the whole amount is released at the start. With them, only what they release is borrowed, and their total cannot exceed the amount; each one sets a new payment.
- An event counts after the payments of its date and before the next one. A repayment of all that is left, or a buy-back, ends the loan.
- A loan whose drawdowns predate the journal is entered with its terms and events as they were: the schedule is computed from its start, so no opening capital is needed.
- Out of the loan's currency nothing is converted: its amounts are in the currency of its payment account, which cannot change.

## What the app does with it

### Loans in the budget

- The schedule is a help to plan: no figure of a holding is read from it but what is left to repay.
- From its schedule, a loan **generates planned splits** for a year: one per payment, on its account, with capital, interest and insurance as parts. The capital part is in a sub-category of a saving nature: repaying capital is saving.
- The **interest is the remainder**: it takes the gap with the statement line, which the import matches as for any planned split, so the capital stays that of the schedule. A payment with a single part (an early repayment, or interest only with no insurance) is an ordinary planned entry. A buy-back plans nothing: the new lender pays the old one.
- An insurance paid apart is a planned entry of its own on its account, outside the split, one per payment. So is the penalty of a repayment or a buy-back, on the payment account. `journal_entry.loan_part` tells them from the payment.
- The entries carry `loan_id`. **Plan** can be run again for a year: it adds the payments the journal lacks, replaces the unreconciled forecasts it planned whose amounts changed (keeping their day), and removes those the schedule no longer has. Reconciled entries are never touched. A payment entered by hand, with the same capital within five days, counts as planned. Deleting a loan unlinks its entries; they stay. Copying the previous year in the budget leaves them out.
- The **remaining capital** at a date comes from the schedule. The capital repaid in the journal is checked against it: the reconciled entries of the capital sub-category, against the schedules of the loans that share it, month by month from the first entry to the last month reconciled on the payment account (a loan may be older than the journal). A gap of more than one unit of the currency is flagged.

### Net worth (built)

At the end of each month or year: the balances of the accounts, plus the last valuation of each holding, minus the remaining capital of each loan. A chart stacks it by holding type, the accounts without a type in a block of their own, with the debts below zero.

- Everything is in the book currency, computed on demand, never stored.
- **Accounts**: the balances of the year dashboard's account balances: opening balance, book amounts of the entries by date, and the budget lines of the period's year, so a month or year ahead is the projection.
- **Holdings**: the last valuation on or before the period's end. Before its first valuation, a holding with an acquisition counts at its cost from the acquisition date; without one it counts as nothing. A sold holding counts 0 from its valuation of 0; archiving alone changes nothing, so past periods stay.
- **Loans**: the remaining capital of the computed schedule. A loan is owed from its drawdowns; without drawdowns, from a month before its first payment. A loan in another currency is converted at the rate of the last entry of its payment account by the period's end (the first one, before any); with no entry on that account it is left out, and the page says so.
- **Periods**: the twelve months of a chosen year, or every year, from the first holding an entry or a valuation to the last holding an entry, a budget or a valuation, the current year included. An acquisition or a loan older than that does not add years.
- **Table**: a block per holding type, in the types' order, with its holdings and accounts; the accounts without a type; the total owned; the loans, negative; the net worth. A line that is zero in every period shown is left out.

### Performance (built)

For a holding, between two valuations:

- **Gain** = closing value − opening value − net capital in (its capital sub-categories, and the acquisition).
- **Yearly return**: an internal rate of return on the dated capital flows of the journal, the opening value and the closing value (`xirr`: years of 365 days, as in a spreadsheet). None when the flows are all of one sign, as when everything is lost, when they fall on one day, or when no rate between −99.99 % and 10 000 % a year fits. Over a few weeks the yearly rate extrapolates a lot.
- A value includes the flows of its day. A sale is the price taken out and a value of 0 the same day.
- The **start** of a holding is its acquisition; without one, its first valuation when it is older than every capital flow; otherwise its first flow. The page of a holding gives a line per year with a valuation (from the last value before the year to its last one), one since the start, and one between two values chosen. The list of holdings gives the gain and the return since the start.
- Only what is dated up to today counts, forecasts included.

### Flows from the journal

Every flow of a holding is read from the journal, in its sub-categories: the journal says what was paid, a schedule only what should have been. The loans give what is left to repay. A loan's sub-categories must be among those of the holding; the page of the holding warns when one is not.

Flows that never reach a bank account (a loan paid to the seller or developer, income reinvested in a contract) are [compensations](compensations.md), not entries of an account per holding.

**All included**, for a holding with income and costs entries, or a loan (`fullPerformance`): the gain and rate on one's own money, so with the loans' leverage. It is the one the list shows for such a holding, and the only one for a financed holding.

- A value is the valuation less what is left to repay of its loans.
- One's own money: the capital movements, less the income and plus the costs, with its shares of the allocated categories (on the day of their last entry of the year).
- The flows are known from the journal only: a holding older than it is measured from its first valuation from December 31 before the first year with an entry. With a loan that has no exchange rate, there is none.
- The acquisition is for a holding older than the journal; a purchase in the journal is told by its flows, or it would count twice.

### Flows by year (built)

For a holding with entries in its sub-categories, a table laid out as the year dashboard: a column per year and a total.

- A line per capital sub-category and per income and costs sub-category, its share of the allocated ones, and the net income (result).
- The last valuation of the year, what is left to repay at its date and the net value.
- The savings effort (minus the capital and the result), the net income and the capital gain: the change of the net value less the capital movements up to the valuation. With valuations at year end the three add up to the change of net value.
- Years are budget years; the current one has its figures so far. A year's table starts with the first entry of the holding's sub-categories.
- A click on a category's amount lists its entries.

## Yields and sale decision

See [Yields and sale decision](holding-decision.md).

## Out of scope for now

- Market prices, indices or portfolio positions: every value is entered by hand.
- Whether buying back a loan pays off, which is a simulation.
- Wealth across books, and shares of a holding owned by several books.
- Tax on wealth (IFI).
- Suspending a loan's payments for a few months, which some banks allow: not modelled for now.
