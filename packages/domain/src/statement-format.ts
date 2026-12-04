import { z } from "zod";
import {
  columnMappingSchema,
  dateFormats,
  normaliseHeader,
  statementDate,
  type ColumnMapping,
} from "./statement.js";

/**
 * Import formats: a column mapping the user made for a bank's files, kept in the
 * book with the header texts of the file it was made from. A new file is
 * recognised by its headers; a file no format knows gets a proposed mapping.
 */

/** The fields of a statement line, in the order the mapping screen shows them. */
export const statementFields = [
  "date",
  "valueDate",
  "amount",
  "debit",
  "credit",
  "label",
  "counterparty",
  "memo",
  "reference",
  "bankCategory",
  "balance",
  "accountNumber",
] as const;
export type StatementField = (typeof statementFields)[number];

/** The fields that can join several columns. */
export const multiColumnFields: readonly StatementField[] = [
  "label",
  "counterparty",
  "memo",
  "bankCategory",
];

export const importFormatInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  /** The header texts of the file the format was made from, as they were. */
  headers: z.array(z.string().max(200)).min(1).max(200),
  mapping: columnMappingSchema,
});
export type ImportFormatInput = z.infer<typeof importFormatInputSchema>;

/** What detection needs of a stored format. */
export interface KnownFormat {
  id: string;
  headers: readonly string[];
  mapping: Pick<ColumnMapping, "headerRow">;
}

/** The normalised, non-empty header texts, sorted: two files with the same columns have the same. */
export function headerSignature(headers: readonly string[]): string[] {
  return headers
    .map(normaliseHeader)
    .filter((h) => h !== "")
    .sort();
}

export function sameHeaders(a: readonly string[], b: readonly string[]): boolean {
  const x = headerSignature(a);
  const y = headerSignature(b);
  return x.length === y.length && x.every((h, i) => h === y[i]);
}

/**
 * The first format whose headers are exactly the file's, at the format's header
 * line. Formats are tried in the order given: the most recently used first.
 */
export function matchFormat<F extends KnownFormat>(
  table: readonly (readonly string[])[],
  formats: readonly F[],
): F | undefined {
  return formats.find((f) => {
    const row = table[f.mapping.headerRow];
    return row !== undefined && sameHeaders(row, f.headers);
  });
}

const filled = (row: readonly string[]) => row.filter((cell) => cell.trim() !== "").length;

/**
 * The header line of a file that no format knows: among the first lines, the
 * first that has as many filled cells as the fullest, with no number in them
 * (title lines above a table have fewer cells, data lines have numbers).
 */
export function findHeaderRow(table: readonly (readonly string[])[]): number {
  const head = table.slice(0, 30);
  const most = Math.max(0, ...head.map(filled));
  const textOnly = (row: readonly string[]) =>
    row.every((cell) => !/^[-+]?[\d\s.,]+$/.test(cell.trim()) || cell.trim() === "");
  const index = head.findIndex((row) => filled(row) === most && textOnly(row));
  if (index >= 0) return index;
  return Math.max(
    0,
    head.findIndex((row) => filled(row) === most),
  );
}

/** Up to `count` non-empty values of a column, below the header line. */
export function columnSamples(
  table: readonly (readonly string[])[],
  headerRow: number,
  column: number,
  count = 20,
): string[] {
  const samples: string[] = [];
  for (let i = headerRow + 1; i < table.length && samples.length < count; i++) {
    const value = (table[i]![column] ?? "").trim();
    if (value !== "") samples.push(value);
  }
  return samples;
}

/** The date format every sample reads in, preferring ISO; undefined when none does. */
export function detectDateFormat(
  samples: readonly string[],
): (typeof dateFormats)[number] | undefined {
  if (samples.length === 0) return undefined;
  return dateFormats.find((format) => samples.every((s) => statementDate(s, format) !== undefined));
}

/**
 * The decimal separator of amounts: the one that comes last when both appear,
 * the only one otherwise, unless it is followed by exactly three digits (a
 * thousands separator). The most frequent answer wins; a comma when nothing tells.
 */
export function detectDecimal(samples: readonly string[]): "," | "." {
  let comma = 0;
  let point = 0;
  for (const sample of samples) {
    const text = sample.replace(/\s/g, "");
    const lastComma = text.lastIndexOf(",");
    const lastPoint = text.lastIndexOf(".");
    if (lastComma < 0 && lastPoint < 0) continue;
    if (lastComma >= 0 && lastPoint >= 0) {
      if (lastComma > lastPoint) comma++;
      else point++;
      continue;
    }
    const at = Math.max(lastComma, lastPoint);
    if (/^\d{3}$/.test(text.slice(at + 1))) continue;
    if (lastComma >= 0) comma++;
    else point++;
  }
  return point > comma ? "." : ",";
}

/** The columns chosen for each field, by position: what the mapping screen edits. */
export interface MappingDraft {
  headerRow: number;
  columns: Partial<Record<StatementField, number[]>>;
  counterpartyTag?: string | undefined;
  dateFormat?: (typeof dateFormats)[number] | undefined;
  decimal: "," | ".";
  balanceDecimal?: "," | "." | undefined;
}

/** Header names that say which field a column is, exact names first. */
const known: Record<StatementField, { exact: string[]; contains: string[] }> = {
  valueDate: {
    exact: ["date valeur", "date de valeur", "valuedate", "value date", "rentedatum"],
    contains: ["valeur", "value"],
  },
  date: {
    exact: [
      "date operation",
      "date de l'operation",
      "transactiondate",
      "transaction date",
      "booking date",
      "date",
      "datum",
      "boekdatum",
    ],
    contains: ["date", "datum"],
  },
  amount: { exact: ["montant", "amount", "bedrag", "montant (eur)"], contains: ["montant"] },
  debit: { exact: ["debit", "debit euros"], contains: ["debit"] },
  credit: { exact: ["credit", "credit euros"], contains: ["credit"] },
  counterparty: {
    exact: [
      "libelle suggere",
      "libelle simplifie",
      "beneficiaire",
      "tiers",
      "counterparty",
      "payee",
      "naam",
    ],
    contains: ["beneficiaire", "tiers"],
  },
  label: {
    exact: ["libelle operation", "libelle", "description", "omschrijving", "label", "wording"],
    contains: ["libelle", "description"],
  },
  memo: {
    exact: ["informations complementaires", "commentaire", "memo", "mededelingen"],
    contains: ["complementaire", "commentaire"],
  },
  reference: { exact: ["reference", "ref"], contains: [] },
  bankCategory: { exact: [], contains: ["categorie", "category"] },
  balance: { exact: ["solde", "balance", "endsaldo", "saldo"], contains: ["solde", "saldo"] },
  accountNumber: {
    exact: ["numero compte", "numero de compte", "accountnumber", "account number", "iban"],
    contains: ["compte", "account"],
  },
};

/** The order fields pick their column in: the specific ones before the general ones. */
const proposalOrder: StatementField[] = [
  "valueDate",
  "date",
  "debit",
  "credit",
  "amount",
  "counterparty",
  "label",
  "memo",
  "reference",
  "bankCategory",
  "accountNumber",
  "balance",
];

/**
 * A first mapping for a file no format knows: columns guessed from their header
 * names, the date format and the decimal separator from their values. The user
 * checks and completes it.
 */
export function proposeMapping(table: readonly (readonly string[])[]): MappingDraft {
  const headerRow = findHeaderRow(table);
  const names = (table[headerRow] ?? []).map(normaliseHeader);
  const taken = new Set<number>();
  const columns: MappingDraft["columns"] = {};
  const free = (i: number) => !taken.has(i) && names[i] !== "";

  for (const field of proposalOrder) {
    const { exact, contains } = known[field];
    let found: number[] = [];
    if (field === "bankCategory") {
      found = names.flatMap((n, i) => (free(i) && contains.some((c) => n.includes(c)) ? [i] : []));
    } else {
      const byExact = exact.map((e) => names.findIndex((n, i) => free(i) && n === e));
      let index = byExact.find((i) => i >= 0) ?? -1;
      if (index < 0)
        index = names.findIndex((n, i) => free(i) && contains.some((c) => n.includes(c)));
      if (index >= 0) found = [index];
    }
    if (found.length === 0) continue;
    // A debit and a credit column replace one amount column.
    if (field === "amount" && (columns.debit || columns.credit)) continue;
    columns[field] = found;
    found.forEach((i) => taken.add(i));
  }

  const samplesOf = (field: StatementField) =>
    (columns[field] ?? []).flatMap((c) => columnSamples(table, headerRow, c));
  const amounts = [...samplesOf("amount"), ...samplesOf("debit"), ...samplesOf("credit")];
  const decimal = detectDecimal(amounts);
  const balances = samplesOf("balance");
  const balanceDecimal = balances.length > 0 ? detectDecimal(balances) : decimal;
  const counterpartyTag =
    !columns.counterparty && samplesOf("label").some((s) => s.includes("/NAME/"))
      ? "NAME"
      : undefined;
  return {
    headerRow,
    columns,
    counterpartyTag,
    dateFormat: detectDateFormat(samplesOf("date")),
    decimal,
    balanceDecimal: balanceDecimal === decimal ? undefined : balanceDecimal,
  };
}

/**
 * A column as the mapping names it: by its header text when the text is there
 * and unique, by its position otherwise (Boursorama has two "Solde").
 */
export function columnRef(headers: readonly string[], index: number): string | number {
  const name = normaliseHeader(headers[index] ?? "");
  if (name === "") return index;
  const count = headers.filter((h) => normaliseHeader(h) === name).length;
  return count === 1 ? headers[index]!.trim() : index;
}

/** The position of a column the mapping names, or -1 when the headers do not have it. */
export function columnIndex(headers: readonly string[], ref: string | number): number {
  if (typeof ref === "number") return ref < headers.length ? ref : -1;
  const name = normaliseHeader(ref);
  return headers.findIndex((h) => normaliseHeader(h) === name);
}

/** What is missing for a draft to be a mapping: the keys of the problems, for messages. */
export function draftProblems(draft: MappingDraft): string[] {
  const has = (field: StatementField) => (draft.columns[field]?.length ?? 0) > 0;
  const problems: string[] = [];
  if (!has("date")) problems.push("date");
  if (!has("label")) problems.push("label");
  if (!has("amount") && !has("debit") && !has("credit")) problems.push("amount");
  if (has("amount") && (has("debit") || has("credit"))) problems.push("amountTwice");
  if (!draft.dateFormat) problems.push("dateFormat");
  return problems;
}

/** The mapping a complete draft stands for; throws when {@link draftProblems} finds any. */
export function mappingFromDraft(headers: readonly string[], draft: MappingDraft): ColumnMapping {
  const ref = (i: number) => columnRef(headers, i);
  const one = (field: StatementField) => {
    const first = draft.columns[field]?.[0];
    return first === undefined ? undefined : ref(first);
  };
  const many = (field: StatementField) => {
    const list = draft.columns[field] ?? [];
    if (list.length === 0) return undefined;
    return list.length === 1 ? ref(list[0]!) : list.map(ref);
  };
  const mapping = {
    headerRow: draft.headerRow,
    date: one("date"),
    valueDate: one("valueDate"),
    amount: one("amount"),
    debit: one("debit"),
    credit: one("credit"),
    label: many("label"),
    counterparty: many("counterparty"),
    counterpartyTag: draft.counterpartyTag || undefined,
    memo: many("memo"),
    reference: one("reference"),
    bankCategory: many("bankCategory"),
    balance: one("balance"),
    accountNumber: one("accountNumber"),
    dateFormat: draft.dateFormat,
    decimal: draft.decimal,
    balanceDecimal:
      draft.balanceDecimal && draft.balanceDecimal !== draft.decimal
        ? draft.balanceDecimal
        : undefined,
  };
  return columnMappingSchema.parse(
    Object.fromEntries(Object.entries(mapping).filter(([, v]) => v !== undefined)),
  );
}

/** A stored mapping as the screen edits it, against the headers of the file at hand. */
export function draftFromMapping(headers: readonly string[], mapping: ColumnMapping): MappingDraft {
  const columns: MappingDraft["columns"] = {};
  for (const field of statementFields) {
    const value = mapping[field];
    if (value === undefined) continue;
    const refs = Array.isArray(value) ? value : [value];
    const indexes = refs.map((r) => columnIndex(headers, r)).filter((i) => i >= 0);
    if (indexes.length > 0) columns[field] = indexes;
  }
  return {
    headerRow: mapping.headerRow,
    columns,
    counterpartyTag: mapping.counterpartyTag,
    dateFormat: mapping.dateFormat,
    decimal: mapping.decimal,
    balanceDecimal: mapping.balanceDecimal,
  };
}
