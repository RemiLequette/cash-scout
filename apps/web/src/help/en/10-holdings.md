# Holdings

**Wealth** in the menu gathers four tabs: **Net worth** (see [Net worth](11-net-worth.md)), **Holdings**, **Statement** and **Loans** (see [Loans](09-loans.md)). A holding is something the book owns and values by hand: a life insurance, a managed portfolio, a property. Its accounts stay bank accounts; a holding is for what is not one.

## Holding types

A **holding type** (_Investments_, _Retirement_, _Property_…) is reference data, in the **Holding types** tab of the reference data. It has a name per language and an order, which is the order of the types in the net worth. Its **frequency** is how often a holding of the type should be valued, in months; leave it empty if there is none.

- Use the arrows to reorder. **Archive** a type you no longer use: it stays on the holdings that have it. A type still used by a holding or an account cannot be deleted.
- An **account** can be given a holding type in the account's form. It stays a bank account, with its balance made of its entries; the type is for the net worth, which counts its balance under that type, for a savings account for instance.

## A holding

**New holding** asks for:

- a **name** per language and a **type**;
- its **capital sub-categories**: what goes into it and comes out of it, such as the purchase, works, payments into a life insurance, withdrawals, the price of a sale, and for a property on credit the capital lent and the capital repaid;
- its **income and costs sub-categories**: what it brings or costs while held, such as rent, charges, property tax, management fees, and the interest, insurance and penalties of its loans;
- the **loans** that finance it: a holding can have several, a loan finances one holding only;
- optionally, for a holding older than the journal, an **acquisition**: its date and total cost, counted as capital put in.

A sub-category belongs to at most one holding, so that a flow is never counted twice; it says what the entry is, so a holding takes the precise ones (its own rent, its own payments), not a whole category. The **+** beside each list creates a sub-category without leaving the form. A sub-category of a transfer nature cannot be chosen: a movement between your accounts is no flow of a holding.

**A sale** is a valuation of 0 on the day of the sale, and the holding is then **archived**: it stays for past years and leaves the choices. A holding can be deleted only while nothing refers to it (no valuation, loan or shared category).

## Valuations

A **valuation** is the value of the holding on a date, in the book's currency, with a **note** that says where it comes from (the manager's statement, an agent's estimate…). There is one a day, and no detail of a portfolio. Between two valuations the holding is worth the last one.

On the page of a holding, **Add a valuation** enters one by hand; each can be edited or deleted. A small chart shows the value over time and the capital put in: the acquisition, then what leaves your accounts into its capital sub-categories and what comes back. Without an acquisition, a first valuation older than every flow counts as the capital put in. Below, the **flows** are the entries of its sub-categories; forecasts are marked.

## Statement

**Statement** takes the valuations of all the holdings in one go. Choose the date (today by default); each line shows the last value before it, and takes the **new value** and a **note**, saved as soon as you leave the field. Emptying a value removes the valuation of that day.

A holding whose last value is older than its type's frequency, or which has none, is flagged **To value**. The flag also shows in the list.

## Shared categories

Some categories concern several holdings without belonging to one: the income tax on rental income is paid as one amount. **Share a category** lists the holdings it is shared by, and, if you wish, percentages for a year: they name every holding and add up to 100. A category is either a holding's or shared.

Each year the category is allocated among its holdings, for their yearly figures only: the journal and the budgets do not change. With percentages for the year, they are used. Without, each holding takes a share **in proportion to its net result** of the year (its income and costs categories). A holding in deficit takes a negative share: it lowers the tax, which is a gain for it. When the results of the holdings do not add up to more than zero, those with a positive result share the category; with none, all share it equally. The current year is allocated on its figures so far.

## The flows of a holding

**Everything counted of a holding comes from the journal**, in its sub-categories. The schedule of a loan only serves to [plan its payments](09-loans.md) and to know what is left to repay: its amounts never replace those of the journal. A loan sub-category not linked to the holding is not counted; its page says so.

So give each holding its own sub-categories. For a property on credit: the capital repaid in the capital sub-categories, the interest and insurance in income and costs, each loan naming its sub-categories.

What does not go through your accounts, such as a loan paid straight to the seller or developer, is recorded as a **compensation** (see [Journal](04-journal.md)), dated on the release: on the plus side, a "capital lent" sub-category; on the minus side, the one of the price paid, both in capital sub-categories. Income reinvested in an investment is recorded the same way, plus in its income and minus in its capital. So is a **tax saving**: plus, a sub-category of its income and costs; minus, your income tax.

The **acquisition** entered on a holding is for one older than the journal. For a purchase the journal holds, leave it empty: its flows say it.

## Returns

The list of holdings gives the **gain** and the **yearly return** of each since the date shown, up to its last valuation; the page of a holding details them. The yearly return is a rate per year, whatever the length of the period.

For a holding with **income and costs** or a loan, they are **all included**: they measure your own money, with the loan's leverage. **All included** counts:

- as values, the valuation of the holding **less what is left to repay** on its loans;
- as money put in, its capital, less the rents and other income, plus the charges and the share of tax.

The flows are known from the journal only. For a holding older than it, the all-included return starts from the first valuation from the end of the year before its first entry; enter a value around that date. With very little money of your own, the rate can be very high, or not exist.

**Value only**, offered for a holding without a loan, leaves out income and costs: it is the return of an investment whose income stays in its value. It compares values:

- **Gain** = closing value − opening value − capital put in, less what was taken out (its capital sub-categories, and the acquisition).
- **Yearly return**: the internal rate of return of those dated amounts and the two values, as a spreadsheet's XIRR. A dash when there is none, for instance when everything is lost. Over a short period, a yearly rate extrapolates a lot.
- A line per year with a valuation (from the last value before the year to its last one), one **since the start**, and, from three valuations, one between two values you choose.

The start is the acquisition; without one, a first valuation older than every flow; otherwise the first flow. For a holding older than the journal, give an **acquisition**, or a first valuation dated before its first flow: with neither, what it was worth before the journal reads as a gain.

## Rental yield, income or resale

A holding with income and costs sub-categories has one more block on its page. The interest, insurance and penalties of its loans are left out: a yield judges the holding, not how it is financed.

**Mark each sub-category** as **Rent**, **Charge** or **Tax**. One without a mark is not counted, and the page says so. A share of a shared category counts as tax. A tax saving is marked **Tax**, not Rent.

The yields are those of the last full year, on the last valuation and on the purchase price:

- **Gross**: the rent over the value.
- **Charges ratio**: the charges over the rent.
- **Net**: rent less charges; **Net after tax**: less the tax too.

The table below compares two choices:

- **Held for income**: the value is the net income after tax divided by your **income rate**.
- **Resale**: at the **price** entered, or the last valuation, less the selling fees, the tax on the gain, the capital left to repay and the penalty. **Purchase price** gives the cautious reading, with no gain.

The **IRR since the start** takes the past flows with everything included and ends them with what would be left to you today.

Everything counts as you type. **Save** keeps the regime, the entries and the marks on the holding; your valuations and other figures do not change. The purchase date and price are for tax and yields only: unlike the acquisition, they are not counted as capital put in.

### When to sell

Under the comparison, one line for a sale at the end of a year, 1, 5, 10, 15 and 20 years from now: the price, the **flow of the year** (rent less charges, tax and loan payments), the tax on the gain, what would be left to you and the **return of keeping**. It compares with a sale today: what that would leave you is the money put in, each year's flow and the later sale are what it brings. The past does not count. It is marked ▲ when it reaches your **expected rate elsewhere**, ▼ otherwise.

- A sub-category with **planned entries** in a calendar year takes them as they are: enter whole years. Otherwise the last full year is extended with the change of the rent and charges; for the current year only what is not entered yet counts, and no more than the part of the year still to come.
- The **tax** is that of the planned entries, or else your percentage of the net income, by default that of the last full year.
- The **price** changes each year by the percentage typed; the payments and the capital left come from the schedules of the loans.

It compares your assumptions and takes no account of risk: it does not tell you to sell.

### Tax regimes

They are made in the reference data, **Tax regimes** tab: the taxes on the gain, each with its rate and allowances per year held, the depreciation added back, the distribution tax of a company. **No rate is given**: enter yours and check them, as they change with the law. The surtax on large gains is not computed.

## Flows by year

The table has a column per year and a total. Amounts are seen from your accounts: money leaving them is negative. Click the amount of a sub-category to list its entries below.

- **Capital** and **Income and costs**: a line per sub-category, then the share of the shared categories.
- **What it is worth**: the last valuation of the year and, for a property on credit, what is left to repay at that date and the **net value**.
- **Where the change comes from**: the **savings effort** (what you put in out of your pocket, income deducted; negative when the holding brings more than it takes), the **net income** and the **capital gain**. The three make the change of the net value from one year to the next. Without a loan, the change of value is the capital put in plus the capital gain, the net income staying on your accounts.

The capital gain is blank for a year without a valuation. It counts the flows up to the date of the valuation: value the holding at year end for the figures of a column to match. Years are the budget's; the current one is to date.
