import { readFileSync } from "node:fs";
import {
  columnMappingSchema,
  matchFormat,
  readStatement,
  type ColumnMappingInput,
} from "@cash-scout/domain";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { abnAmro, bankFormats, boursorama, caisseEpargne } from "../../test/bank-formats.js";
import { fileKind, guessDelimiter, readTable } from "./file.js";

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../../test/fixtures/statements/${name}`, import.meta.url)));

const read = (content: Uint8Array, mapping: ColumnMappingInput) =>
  readStatement(readTable(content).table, columnMappingSchema.parse(mapping), "EUR");

/** ABN AMRO's file saved as CSV with French settings has decimal commas. */
const abnAmroCsv = { ...abnAmro.mapping, decimal: "," } as const;

describe("Boursorama", () => {
  const { lines, errors } = read(fixture("boursorama.csv"), boursorama.mapping);

  it("reads every line", () => {
    expect(errors).toEqual([]);
    expect(lines).toHaveLength(4);
  });

  it("takes the amount from the first Solde column and the balance from the second", () => {
    expect(lines.map((l) => [l.amount, l.balance])).toEqual([
      [-720n, 54180n],
      [-1915n, 54900n],
      [500n, 56815n],
      [-123456n, 56315n],
    ]);
  });

  it("keeps the label, the cleaned counterparty, the bank category and the account", () => {
    expect(lines[0]).toMatchObject({
      row: 2,
      date: "2026-10-30",
      valueDate: "2026-10-30",
      label: "CARTE 28/10/26 BOULANGERIE DUPONT CB*0000",
      counterparty: "Boulangerie Dupont",
      bankCategory: "Alimentation",
      accountNumber: "00000000001",
    });
  });
});

describe("Caisse d'Epargne", () => {
  const { lines, errors } = read(fixture("caisse-epargne.csv"), caisseEpargne.mapping);

  it("reads debit and credit columns into one signed amount, with no balance", () => {
    expect(errors).toEqual([]);
    expect(lines.map((l) => [l.date, l.amount, l.balance])).toEqual([
      ["2026-11-19", 15000n, null],
      ["2026-11-13", -93360n, null],
      ["2026-11-05", -107671n, null],
    ]);
  });

  it("keeps the memo, the reference and the two category levels", () => {
    expect(lines[1]).toMatchObject({
      counterparty: "AGENCE TEST",
      reference: "0000000B00000002",
      bankCategory: "A categoriser - sortie d'argent Virement emis - a categoriser",
    });
    expect(lines[2]!.reference).toBe("");
  });
});

describe("a file that is not the format's", () => {
  it("is refused rather than misread", () => {
    expect(() => read(fixture("caisse-epargne.csv"), boursorama.mapping)).toThrow(
      /not in the file/,
    );
  });
});

describe("ABN AMRO saved as CSV", () => {
  const { lines, errors } = read(fixture("abn-amro.csv"), abnAmroCsv);

  it("reads the signed amounts, the dates and the balance", () => {
    expect(errors).toEqual([]);
    expect(lines.map((l) => [l.date, l.amount, l.balance])).toEqual([
      ["2026-08-20", 150050n, 250050n],
      ["2026-08-21", -2000n, 248050n],
      ["2026-08-25", -430n, 247620n],
    ]);
    expect(lines[0]?.accountNumber).toBe("123456789");
  });

  it("takes the counterparty from the NAME of a structured description", () => {
    expect(lines.map((l) => l.counterparty)).toEqual(["ACME ROTTERDAM", "", ""]);
  });

  it("reads a file saved as ANSI as well as UTF-8", () => {
    const text = [
      "accountNumber;transactiondate;amount;description;endsaldo;valuedate",
      "1;20260820;-1,00;/NAME/Café/REMI/x;0,00;20260820",
    ].join("\n");
    const ansi = Uint8Array.from(Buffer.from(text, "latin1"));
    const utf8 = Uint8Array.from(Buffer.from(text, "utf-8"));
    for (const file of [ansi, utf8]) {
      expect(read(file, abnAmroCsv).lines[0]?.counterparty).toBe("Café");
    }
  });
});

describe("CSV delimiter", () => {
  it("is guessed from the lines", () => {
    expect(guessDelimiter("a;b;c\n1;2,5;3\n")).toBe(";");
    expect(guessDelimiter('a,b,c\n1,"2;5",3\n4,5,6\n')).toBe(",");
    expect(guessDelimiter("a\tb\n1\t2\n")).toBe("\t");
  });

  it("lets a comma-separated file be read", () => {
    const text = "Date,Label,Amount\n2026-10-30,Coffee,-3.20\n";
    const { lines } = read(new TextEncoder().encode(text), {
      date: "Date",
      label: "Label",
      amount: "Amount",
      dateFormat: "iso",
      decimal: ".",
    });
    expect(lines.map((l) => l.amount)).toEqual([-320n]);
  });
});

/** A spreadsheet of the given kind built from rows, as a bank would give it. */
function spreadsheet(rows: unknown[][], bookType: "xlsx" | "biff8"): Uint8Array {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows, { cellDates: true }), "Sheet0");
  return new Uint8Array(XLSX.write(book, { type: "buffer", bookType }) as Buffer);
}

describe("spreadsheets", () => {
  const abnRows = [
    abnAmro.headers,
    [123456789, "EUR", 20260820, 20260820, 1000, 2500.5, 1500.5, "/TRTP/SEPA/NAME/ACME/REMI/x"],
    [123456789, "EUR", 20260821, 20260821, 2500.5, 2480.5, -20, "BEA, Betaalpas CAFE"],
  ];

  for (const bookType of ["biff8", "xlsx"] as const) {
    it(`reads ABN AMRO's ${bookType === "biff8" ? ".xls" : ".xlsx"} with numbers as decimal points`, () => {
      const content = spreadsheet(abnRows, bookType);
      expect(fileKind(content)).toBe("spreadsheet");
      const { lines, errors } = read(content, abnAmro.mapping);
      expect(errors).toEqual([]);
      expect(lines.map((l) => [l.date, l.amount, l.balance, l.counterparty])).toEqual([
        ["2026-08-20", 150050n, 250050n, "ACME"],
        ["2026-08-21", -2000n, 248050n, ""],
      ]);
      expect(lines[0]?.accountNumber).toBe("123456789");
    });
  }

  it("gives date cells as ISO dates, below a title line", () => {
    const content = spreadsheet(
      [
        ["Relevé de compte"],
        ["Date", "Libellé", "Montant"],
        [new Date(Date.UTC(2026, 9, 30)), "Café", -3.2],
      ],
      "xlsx",
    );
    const { table } = readTable(content);
    expect(table[2]?.slice(0, 3)).toEqual(["2026-10-30", "Café", "-3.2"]);
  });

  it("refuses a file that only looks like one", () => {
    const fake = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
    expect(() => readTable(fake)).toThrow(RangeError);
  });
});

describe("detection", () => {
  const formats = bankFormats.map((f, i) => ({ id: String(i), ...f, mapping: { headerRow: 0 } }));

  it("recognises each bank's file by its headers", () => {
    expect(matchFormat(readTable(fixture("boursorama.csv")).table, formats)?.name).toBe(
      "Boursorama",
    );
    expect(matchFormat(readTable(fixture("caisse-epargne.csv")).table, formats)?.name).toBe(
      "Caisse d'Epargne",
    );
    expect(matchFormat(readTable(fixture("abn-amro.csv")).table, formats)?.name).toBe("ABN AMRO");
  });
});
