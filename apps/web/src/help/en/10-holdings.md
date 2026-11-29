# Holdings

**Wealth** in the menu gathers four tabs: **Net worth** (see [Net worth](11-net-worth.md)), **Holdings**, **Statement** and **Loans** (see [Loans](09-loans.md)). A holding is something the book owns and values by hand: a life insurance, a managed portfolio, a property. Its accounts stay bank accounts; a holding is for what is not one.

## Holding types

A **holding type** (_Investments_, _Retirement_, _Property_…) is reference data, in the **Holding types** tab of the reference data. It has a name per language and an order, which is the order of the types in the net worth. Its **frequency** is how often a holding of the type should be valued, in months; leave it empty if there is none.

- Use the arrows to reorder. **Archive** a type you no longer use: it stays on the holdings that have it. A type still used by a holding or an account cannot be deleted.
- An **account** can be given a holding type in the account's form. It stays a bank account, with its balance made of its entries; the type is for the net worth, which counts its balance under that type, for a savings account for instance.

## A holding

**New holding** asks for:

- a **name** per language and a **type**;
- its **capital categories**: what goes into the holding and comes out of it, such as a purchase, works, payments into a life insurance, withdrawals, the price of a sale;
- its **income and costs categories**: what it brings or costs while held, such as rent, charges, property tax, management fees;
- the **loans** that finance it: a holding can have several, a loan finances one holding only;
- optionally, for a holding older than the journal, an **acquisition**: its date and total cost, counted as capital put in.

A category belongs to at most one holding, so that a flow is never counted twice. A category of a transfer nature cannot be chosen: a movement between your accounts is no flow of a holding.

**A sale** is a valuation of 0 on the day of the sale, and the holding is then **archived**: it stays for past years and leaves the choices. A holding can be deleted only while nothing refers to it (no valuation, loan or shared category).

## Valuations

A **valuation** is the value of the holding on a date, in the book's currency, with a **note** that says where it comes from (the manager's statement, an agent's estimate…). There is one a day, and no detail of a portfolio. Between two valuations the holding is worth the last one.

On the page of a holding, **Add a valuation** enters one by hand; each can be edited or deleted. A small chart shows the value over time and the capital put in: the acquisition, then what leaves your accounts into its capital categories and what comes back. Without an acquisition, a first valuation older than every flow counts as the capital put in. Below, the **flows** are the entries of its categories; forecasts are marked.

## Statement

**Statement** takes the valuations of all the holdings in one go. Choose the date (today by default); each line shows the last value before it, and takes the **new value** and a **note**, saved as soon as you leave the field. Emptying a value removes the valuation of that day.

A holding whose last value is older than its type's frequency, or which has none, is flagged **To value**. The flag also shows in the list.

## Shared categories

Some categories concern several holdings without belonging to one: the income tax on rental income is paid as one amount. **Share a category** lists the holdings it is shared by, and, if you wish, percentages for a year: they name every holding and add up to 100. A category is either a holding's or shared.

Each year the category is allocated among its holdings, for their yearly figures only: the journal and the budgets do not change. With percentages for the year, they are used. Without, each holding takes a share **in proportion to its net result** of the year (its income and costs categories, less its loans' interest, insurance and penalties). A holding in deficit takes a negative share: it lowers the tax, which is a gain for it. When the results of the holdings do not add up to more than zero, those with a positive result share the category; with none, all share it equally. The current year is allocated on its figures so far.

## Returns

The list of holdings shows each one's **gain** and **yearly return** from the date shown, up to its last valuation; the page of a holding details them. The yearly return is a rate per year, whatever the length of the period.

For a holding with **income and costs** in the journal, such as a rented property, both are with **everything included**: they measure your own money, the loan's leverage with it. On its page, **All included** counts:

- as values, the holding's valuation **less what is left to repay** on its loans;
- as money put in, the capital (acquisition, works, a sale taken out) less what the loans lent, plus the loan payments, less the rents and other income, plus the costs, the tax share and the penalties, plus or minus the tax savings recorded in its categories.

The income and costs are only known from the journal. For a holding older than it, the return all included starts at the first valuation from the end of the year before its first entry; enter a value around that date. With a very small down payment, the rate can be very large, or there can be none.

To count an **income tax saving** the journal does not show, record a **compensation** (see [Journal](04-journal.md)): plus, a sub-category of an income and costs category of the holding; minus, your income tax.

**Value only** leaves out the loans, the income and the costs: it is the one for an investment, whose income stays in its value. It compares values:

- **Gain** = closing value − opening value − capital put in, less what was taken out (its capital categories, and the acquisition).
- **Yearly return**: the internal rate of return of those dated amounts and of the two values, as a spreadsheet's XIRR. A dash when there is none, for instance when everything is lost. Over a short period the yearly rate extrapolates a lot.
- A line per year with a valuation (from the last value before the year to the last one of the year), one **since the start**, and, from three valuations, one between two values you choose.

The start is the acquisition; without one, a first valuation older than every flow; otherwise the first flow. So for a holding older than the journal, give an **acquisition**, or a first valuation dated before its first flow: without either, what it was worth before the journal reads as gain.

**Yearly figures** appear for a holding with income and costs categories: each category, its share of the shared ones, its loans' interest, insurance and penalties, the **net result**, the **capital repaid**, the **net cash** it brings (or costs, in red), and the **change of value**, which leaves out the capital put in and is blank for a year without a valuation. Years are those of the budget; the current one is to date.

The loans of a holding are read from their schedules. Their entries in the journal are therefore not counted again, even in a category of the holding, and repaying a loan is not capital put in: for a property bought with a loan, the acquisition gives its **total cost**, and the capital categories hold only what comes on top, such as works, or the price of a sale. What paid the purchase in the journal, a down payment for instance, must not also be in a capital category.
