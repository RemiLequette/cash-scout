import type { ColumnMappingInput } from "@cash-scout/domain";

/**
 * The formats of three banks, as the migration `0045_import_formats` creates them
 * in the books that existed then. Tests use them on the anonymised fixtures.
 */
export interface BankFormat {
  name: string;
  headers: string[];
  mapping: ColumnMappingInput;
}

/**
 * Boursorama's "export operations" CSV. Two columns are called "Solde": the first holds the
 * amount of the line, the second the balance of the account after it, so both go by position.
 */
export const boursorama: BankFormat = {
  name: "Boursorama",
  headers: [
    "Date Opération",
    "Date Valeur",
    "Libellé",
    "Libellé Suggéré",
    "Catégorie",
    "Catégorie Parente",
    "Solde",
    "Commentaire",
    "Numéro Compte",
    "Libellé Compte",
    "Solde",
    "Pointage",
  ],
  mapping: {
    headerRow: 0,
    date: "Date Opération",
    valueDate: "Date Valeur",
    label: "Libellé",
    counterparty: "Libellé Suggéré",
    bankCategory: "Catégorie",
    amount: 6,
    balance: 10,
    accountNumber: "Numéro Compte",
    dateFormat: "iso",
    decimal: ",",
    // The balance has a decimal point, the amounts a comma.
    balanceDecimal: ".",
  },
};

/** Caisse d'Epargne's CSV: debit and credit columns, no balance. */
export const caisseEpargne: BankFormat = {
  name: "Caisse d'Epargne",
  headers: [
    "Date de comptabilisation",
    "Libelle simplifie",
    "Libelle operation",
    "Reference",
    "Informations complementaires",
    "Type operation",
    "Categorie",
    "Sous categorie",
    "Debit",
    "Credit",
    "Date operation",
    "Date de valeur",
    "Pointage operation",
  ],
  mapping: {
    headerRow: 0,
    date: "Date operation",
    valueDate: "Date de valeur",
    label: "Libelle operation",
    counterparty: "Libelle simplifie",
    memo: "Informations complementaires",
    reference: "Reference",
    bankCategory: ["Categorie", "Sous categorie"],
    debit: "Debit",
    credit: "Credit",
    dateFormat: "dmy",
    decimal: ",",
  },
};

/**
 * ABN AMRO's statement, a `.xls` file, or the same saved as CSV with French settings.
 * Read from the spreadsheet, the amounts have a decimal point; saved as CSV, a comma.
 * The counterparty is the `NAME` of the structured description; card payments have none.
 */
export const abnAmro: BankFormat = {
  name: "ABN AMRO",
  headers: [
    "accountNumber",
    "mutationcode",
    "transactiondate",
    "valuedate",
    "startsaldo",
    "endsaldo",
    "amount",
    "description",
  ],
  mapping: {
    headerRow: 0,
    date: "transactiondate",
    valueDate: "valuedate",
    label: "description",
    counterpartyTag: "NAME",
    amount: "amount",
    balance: "endsaldo",
    accountNumber: "accountNumber",
    dateFormat: "yyyymmdd",
    decimal: ".",
  },
};

export const bankFormats = [boursorama, caisseEpargne, abnAmro];

type Requester = {
  request: (method: string, path: string, body?: unknown) => Response | Promise<Response>;
};

/** Adds a bank's format to a book, as the migration did; returns its id. */
export async function addFormat(
  user: Requester,
  bookId: string,
  format: BankFormat = boursorama,
): Promise<string> {
  const res = await user.request("POST", `/books/${bookId}/statements/formats`, format);
  if (res.status !== 201) throw new Error(`format: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { id: string }).id;
}
