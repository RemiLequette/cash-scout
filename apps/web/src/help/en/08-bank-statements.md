# Bank statements

**Import a statement**, in the book's menu, brings the lines of a bank export into the journal. It is for editors and owners of the book: a statement holds account numbers and labels.

## 1. Read the file

Choose the **account** and the **file** exported by the bank: CSV, or Excel (`.xlsx`, `.xls`, the first sheet). The separator and encoding of a CSV are guessed.

An **import format** says where the file holds what the application needs: the date, the amount, the description, and the balance and account number when there are any. Every other column is **kept as it is**: the review shows it and the rules can use it. A book starts without formats: the first file of each bank makes one. When the columns of the file are exactly those of a format of the book (case and accents aside), it is recognised and chosen by itself; the **Format** list lets you take another one. Otherwise the format screen opens with a proposal, drawn from the names of the columns and their values:

- the **header line**, when title lines come before it;
- a table of the **file's columns**, with a sample value, where you choose what each one is **read as**; read as nothing, a column is kept as it is. The operation date, the description and the amount are required. The amount is either one signed column, or a debit and a credit column;
- the choice offers only what no other column has taken, except the description: several columns can make it, and their texts are joined. It becomes the description of the entries created;
- when the description is a structured text, such as ABN AMRO's `/TRTP/SEPA/NAME/Acme/REMI/…`, the **tag to take out** (`NAME`) gives its value (`Acme`) as the description. The field shows only for such a description;
- the **date format** and the **decimal separator** of the amounts and of the balance.

The preview follows the changes. **Save** keeps the format under its name, in the book: the next files of the same bank are recognised. **Edit the format** and **New format** open this screen again.

The **Import formats** section, at the bottom of the page, lists the formats of the book: rename a format or change its columns with **Edit the format**, or delete it. Statements already kept keep the name of their format.

The file is read and shown line by line, with the sum of the lines and a warning when the balances of the bank do not follow. Nothing is saved yet.

**Keep for review** saves the lines as a statement in the list below, so the review can take several sittings. A line that an earlier statement of the same account already holds is marked **Seen before**: two exports that overlap do not count twice what they share.

## 2. Review the lines

**Open** a kept statement. Each line to review is one of:

- **A new entry**: choose its sub-category. The description is the bank's counterparty, and can be rewritten.
- **An entry already in the journal**: the line proposes to **reconcile** it instead of creating a duplicate. An entry already reconciled is proposed for the **same amount** within **5 days**. A **forecast** is proposed within **10 days** and within **10 %** of its amount, so a bill that came out a little higher is still found; it then takes the bank's amount. Click the proposal to accept it. **Accept the proposed matches** takes only those of the exact amount. For any other forecast, **Choose a forecast** lists the free forecasts of the account. A planned [split](04-journal.md) is proposed as **one** entry, for its **bank amount** (the sum of its parts), with its parts in brackets. On import, the parts keep their amounts except the **remainder**, which takes the difference with the bank; all of them take the bank's date.

The screen warns about the **forecasts of the period that no line is**: if one of the lines is one of them, choose it, or the entry will be written twice.

- **Ignored**: the line is left out, for example a line **seen before**, or a side of a transfer you entered and reconciled yourself.

- **Proposed by a rule**: see below. Rules only propose; **Accept the proposals of the rules** validates them.

Tick several lines to give them the same sub-category or to ignore them together. The filters show the lines to review, validated, ignored and imported. Above the table, **Search** looks in the description and in every cell of the line, **Rule applied** keeps the lines a given rule proposed (or those no rule touched), and **Sub-category** keeps the lines with that sub-category; they combine with the status filter. Click the **Date**, **Description** or **Amount** title to sort on it, again to reverse, a third time to return to the file's order.

### Transfers

There is no detection: **you create the transfer from one side**. On the line, **Transfer with account…** chooses the other account of the book (same currency; the book needs a transfer sub-category). The import creates both sides: this statement's, reconciled, and the other, **not reconciled**. When you import the other account's statement, its line **proposes to reconcile** that side. Undoing the import removes the transfer, unless the other side was reconciled since. Choosing a sub-category of a transfer category in the list asks for the other account at once, and a line or a rule without it is refused. A rule can also propose a transfer (see below).

### Splits

A line with a sub-category can become a [split](04-journal.md): **Split** opens its parts. You give the **fixed parts** (sub-category, description, signed amount); the line's sub-category is the **remainder**, which takes what the parts leave of the bank amount. The import creates the split, reconciled. **Remove the split** makes it a plain entry again. Undoing the import removes the whole split, unless one of its parts changed since.

## Rules

The **Rules** section of the import screen lists the rules of the book. A rule is **common** to every bank, or belongs to one **format**. A statement tries the rules of its format first, then the common rules, each group in its order: the first that fits a line wins. The [label](04-projects.md) is chosen apart: it comes from the first rule that fits and has one, so a rule can give only a label and still let another give the sub-category. Deleting a format deletes its rules. A rule has **conditions** (a cell of the line contains a text; for a rule of a format, one given column contains a text; money in or out; a minimum or maximum amount) and **actions** (a sub-category, a label, a new description, or ignore the line). An ignored line and a transfer have no label. With a transfer sub-category, the rule can name the **other account**: the line becomes a transfer with it (the rule is left out for a statement of that account, or of another currency). With another sub-category, **Split** gives it **fixed parts**: the line becomes a split whose remainder is the rule's sub-category. For example, a rule on "EDF" with an Electricity part of −80 and Gas as the remainder shares each direct debit, gas taking what varies. Rules are kept with the book: edit, reorder or delete them there at any time. Deleting a rule takes back what it proposed to lines not yet accepted.

Rules are tried on a statement when it is kept, and again with **Try the rules**, which follows the rules as they are now for the proposals you have not changed by hand. They only propose: the line keeps its sub-category in the list, tagged with the rule's name, and stays to review until you accept it. A line that could be reconciled with an entry of the journal is not accepted in bulk.

Under each line to review, the **Label** list shows the label proposed, to change or remove before the import. A split gives it to all its parts. A line reconciled with an entry gives it its label only when the entry has none.

When you classify a line by hand, a note offers to **create a rule** for it, and says how many other lines to review of the statement it would reach. You can also use **Create a rule** on any line with a sub-category. The form is filled with the line's description, so the next statements need less work. The form says how many lines to review of the statement the rule fits.

## Creating what is missing

The **+** beside a list creates the item without leaving the screen, and selects it:

- an **account**, on the import screen and in a rule (a bank account, in the book's currency unless you choose another);
- a **sub-category**, on a line, for the selected lines and in a rule. Pick its category, or create it with a nature and a group (optional), which can be new too. From a line, the name starts from the bank's category column, when there is one. If a sub-category with that name already exists (accents and case ignored), it is offered: **Use it** takes it, **Restore and use** takes it out of the archive, and the same category cannot get it twice;

The item is named in the book's default language. Other names, colours and order are set in the reference data.

In a rule, texts are looked for ignoring case and accents. A **description** replaces the line's own in the entry.

## 3. Import

**Import** writes the validated lines into the journal in one go:

- a new line becomes a **reconciled** entry dated as the bank dates it;
- a matched entry becomes **reconciled** and takes the bank's date (a forecast keeps its [budget month](04-journal.md)), and for a forecast the bank's amount (the side of a transfer keeps its date and amount).

When no line is left to review and the statement gives a balance, the screen offers to **set the opening balance** of the account so that the account matches the statement's last balance. It shows the old and the new amount; it is ticked for you only when the account has no entry yet. For an account in another currency, give the exchange rate of the import.

**Undo the import** deletes the entries it created and gives the reconciled ones their date, amount and state back; the lines are validated again. An entry you changed or deleted since is left alone. The opening balance is not restored.

Deleting a statement does not touch the journal. Its lines are no longer recognised as seen before.
