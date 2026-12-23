# Yields and sale decision

Design of the yields and the sale decision of a holding that brings an income, such as a rented property. It adds to [Wealth](wealth.md) and changes none of its figures.

**Built:** lot 1 (the calculations in `yields.ts` of `packages/domain`, the tax regimes in the reference data, the assumptions of a holding and the block on its page). Lot 2, [When to sell](#when-to-sell), is built too.

## Questions it answers

1. What does it yield, and how much do the charges take?
2. Is it worth more held for its income, or sold?
3. When should it be sold?

Everything below is computed on demand from the journal, the valuations, the loans and the assumptions of the holding.

## Income of a year

Each income and costs sub-category of a holding is marked **rent**, **charge** or **income tax**. The holding's share of an allocated category counts as income tax. The sub-categories of its loans are left out: a yield judges the holding, not how it is financed.

The figures use the last full year.

| Figure              | Formula                               |
| ------------------- | ------------------------------------- |
| Gross yield         | rent / value                          |
| Charges ratio       | charges / rent                        |
| Net yield           | (rent − charges) / value              |
| Net yield after tax | (rent − charges − income tax) / value |

Each yield is given on the last valuation and on the purchase price.

## Tax regimes

Holdings of one book follow different regimes (a furnished letting, a bare one, a company). A **tax regime** is reference data of the book, given to a holding: no regime is fixed in the code.

| Field                   | Notes                                                                   |
| ----------------------- | ----------------------------------------------------------------------- |
| Name                    | Per language                                                            |
| Gain taxes              | One or more: a rate, and an allowance per year held, by ranges of years |
| Depreciation added back | Whether the depreciation deducted is added to the gain                  |
| Distribution tax        | A rate on what is left to take out of a company; 0 for a person         |

The book enters the rates. The app gives no rate as true: the user checks them, and they change with the law.

## Assumptions of a holding

| Assumption                                                        | Default                    |
| ----------------------------------------------------------------- | -------------------------- |
| Purchase date and price, costs and works included (the tax basis) | the acquisition, if any    |
| Depreciation: deducted so far, and per year                       | none                       |
| Sale price today                                                  | the last valuation         |
| Selling fees, %                                                   | none                       |
| Early repayment penalty of its loans                              | none                       |
| Expected rate elsewhere, net of tax                               | none                       |
| Yearly change of the price, of the rent and charges, %            | 0                          |
| Income tax on the net income, %                                   | that of the last full year |

They are saved on the holding, and can be tried on screen without saving. The purchase date and price here are for tax and yields only: unlike the acquisition, they are not counted as capital, which the journal's flows already give.

## Net proceeds of a sale

For a sale in N years at price P:

    gain      = P − selling fees − tax basis (+ depreciation added back)
    gain tax  = sum over the regime's taxes of: rate × gain × (1 − allowance for the years held)
    proceeds  = P − selling fees − gain tax − remaining capital − penalty
    in pocket = proceeds − distribution tax

A loss bears no tax. The distribution tax applies to what exceeds the money the owner put into the company.

## Rent or resale

|                        | Rent                                                                     | Resale                                                     |
| ---------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Chosen                 | the rate                                                                 | the price                                                  |
| Value                  | net income after tax / rate                                              | the price                                                  |
| Return since the start | XIRR of the past flows, ending with the value less the remaining capital | XIRR of the past flows, ending with what is left in pocket |

The past flows are those of [All included](wealth.md#performance-built). The price has shortcuts: the last valuation, and the purchase price, which is the cautious reading with no gain.

## When to sell

The past is not counted: it changes nothing to the choice. For a sale in N years:

    return of keeping = XIRR(
      today:       − in pocket if sold today,
      years 1 … N: rent − charges − income tax − loan payments,
      year N:      + in pocket if sold then)

Keeping is worth it while this return is above the expected rate elsewhere. The page gives it for 1, 5, 10, 15 and 20 years. It is none when selling today would leave nothing.

The screen shows the comparison and its assumptions; it gives no order to sell.

A sale in N years is dated 31 December of the current year plus N. Each year ahead (`project` of `packages/domain`):

- a sub-category takes its planned entries of the calendar year when it has any, else the last full year changed by the yearly change; the current year counts what is left of that after what is entered, at most the part of the year still to come;
- the income tax is the planned one when there is any, else the typed percentage of the net income, else that of the last full year;
- the loan payments and the capital left come from the schedules.

## Lots

1. Marks on the sub-categories, yields, tax regimes, rent or resale.
2. When to sell.

## Not covered

- Surtax on large gains, and thresholds that depend on the whole household.
- A change of regime during the holding.
- Risk: two choices with the same return are not equally safe.
