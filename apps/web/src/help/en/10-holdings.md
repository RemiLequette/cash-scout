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

Some categories concern several holdings without belonging to one: the income tax on rental income is paid as one amount. **Share a category** lists the holdings it is shared by, and, if you wish, percentages for a year: they name every holding and add up to 100. This only records how the category is shared; allocating it among the holdings comes with the holdings' returns. A category is either a holding's or shared.
