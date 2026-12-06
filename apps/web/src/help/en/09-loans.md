# Loans

**Loans**, a tab of **Wealth** in the menu, lists the loans of the book. A loan holds its terms and its events; its **schedule** is computed from them, never typed. It is a help to budget: the figures of a [holding](10-holdings.md) come from the journal, the loan only giving them what is left to repay. From it, the loan plans its payments in the journal, so the budget and the cash projection see them.

## Terms

- **Note**: free text for the contract number, the contact, what was agreed. It is shown on the loan.
- **Payment account**: the account the payments are taken from. The loan is in its currency.
- **Amount borrowed**, **yearly rate** (nominal: a month's interest is a twelfth of it) and **number of monthly payments** repaying capital.
- **First payment**: the date of the first payment; the next ones fall on the same day of each month (the last day of a shorter month).
- **Insurance**: none, a rate on the capital borrowed (the insurance stays the same), or a rate on the remaining capital (it falls with it). **Insurance outside the payment** makes it an entry of its own, on the account you choose (the payment account by default), instead of a part of the payment.
- **Before the amortisation**: what is paid until capital starts being repaid, when an event sets that start: the **interest only**, or **nothing** (the interest joins the capital).
- **Sub-categories** of the capital, the interest and the insurance. Repaying capital is saving: choose a sub-category of a category of a **saving** nature for it, and spending ones for the interest and the insurance. Transfer categories are not offered.

Payments are constant: the interest is computed on the capital left, and the rest of the payment repays capital. The last payment takes what is left. A bank's own rounding or day count can differ by a few cents.

## Events

An event changes the schedule from its date. Each can carry a **note**, for what was agreed. It counts after the payment of the same day.

- **Start of amortisation**: capital is repaid from the payment of that day, or the next one. Without this event it is repaid from the first payment. Set it when capital is released in steps or when repayment is deferred; the **number of monthly payments** counts from it, so the payments before come on top. For a deferral your contract counts within the duration, enter what is left of the duration (234 for 240 with 6 months deferred). A loan has one.
- **Drawdown**
- **Early repayment**: an amount, or all that is left. It can carry a **penalty**, which is a cost, not capital: name the loan's **penalty sub-category** (spending) to enter one. For a part, choose what it **keeps**: the payment (the loan is shorter) or the term (the payment is lower).
- **Change of insurer**: from its date, the insurance has new terms: none, a rate on the capital borrowed or on the remaining capital, inside or outside the payment, on any account of the loan's currency. It counts for the payments of that day on.
- **Rate change**: from its date, the loan has a new yearly rate, for a renegotiated loan or an indexed rate that moves. Choose what it **keeps**: the term (the payment changes: lower if the rate falls, higher if it rises) or the payment (the loan gets shorter, or longer). It can carry a **penalty** or fees, as an early repayment does. For a new contract with another lender, use a buy-back and a loan of its own.
- **Buy-back**: the loan is repaid in full by another one. A **penalty** can be entered, as for an early repayment. Enter the new loan as a loan of its own. The new lender pays the old one, so no payment is planned for the buy-back.

## Effective rate (TEG)

The loan shows its **effective annual rate**, with and without the insurance (an insurance paid apart counts): the yearly rate that makes the capital received equal to everything paid. It is that of the loan as contracted, so only the drawdowns and the start of amortisation count of the events, and the capital is taken to be released a month before the first payment. Fees other than insurance are not counted.

## Remaining capital

The list gives the capital left at the date you choose (today by default), the next payment and the last one.

The capital repaid in the journal is checked against the schedule, month by month, over the months the journal covers: from the first entry in the capital sub-category to the last month reconciled on the payment account. A gap of more than one unit of the currency is flagged on the list and on the loan. Several loans sharing a capital sub-category are compared together.

## Planning a year

Choose the loan and the year, then **Plan**. For each payment of the year, the journal gets a [split](04-journal.md) on the payment account: the capital, the interest and the insurance, each in its sub-category, with the loan's name as description. An insurance outside the payment is not part of the split: it is a planned entry of its own, on its account. A penalty is a planned entry of its own on the payment account, in the penalty sub-category. A payment with a single part (an early repayment, or interest only with no insurance) is an ordinary planned entry.

- The **interest is the remainder**: when a statement is imported, the line is matched to the planned payment and the interest takes the difference with the bank amount, so the capital stays that of the schedule.
- **Plan** can be run again at any time, after an event for example. It adds the payments the journal lacks, replaces the forecasts it planned whose amounts changed (keeping their day), and removes those the schedule no longer has. Reconciled payments are never touched.
- A payment you entered by hand, with the same capital within five days, counts as planned.
- Deleting a loan leaves the entries planned from it in the journal.
- **Copy the previous year** in the [budget](06-budget.md) does not copy the payments of a loan: plan them again.

The Journal column of the schedule shows what the journal holds for each payment: planned or reconciled.
