import { describe, expect, it } from "vitest";
import {
  detectDateFormat,
  detectDecimal,
  draftFromMapping,
  draftProblems,
  findHeaderRow,
  mappingFromDraft,
  matchFormat,
  proposeMapping,
  sameHeaders,
} from "./statement-format.js";
import { readStatement, statementDate } from "./statement.js";

const boursorama = [
  [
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
  [
    "2026-10-30",
    "2026-10-30",
    "CARTE BOULANGERIE",
    "Boulangerie",
    "Alimentation",
    "Vie quotidienne",
    "-7,20",
    "",
    "0001",
    "Compte",
    "541.8",
    "Non",
  ],
];

const caisseEpargne = [
  ["Releve du compte", "", "", "", ""],
  ["", "", "", "", ""],
  ["Date operation", "Libelle simplifie", "Libelle operation", "Debit", "Credit"],
  ["19/11/2026", "DUPONT", "VIR SEPA DUPONT", "", "+150,00"],
  ["13/11/2026", "AGENCE", "PRLV AGENCE", "-1 933,60", ""],
];

describe("headers", () => {
  it("are the same whatever the case, accents, spaces and order", () => {
    expect(sameHeaders(["Date Opération", "Montant"], [" montant ", "date  operation"])).toBe(true);
    expect(sameHeaders(["Date", "Montant"], ["Date", "Montant", "Solde"])).toBe(false);
  });

  it("are found below title lines", () => {
    expect(findHeaderRow(caisseEpargne)).toBe(2);
    expect(findHeaderRow(boursorama)).toBe(0);
  });
});

describe("matchFormat", () => {
  const formats = [
    { id: "ce", headers: caisseEpargne[2]!, mapping: { headerRow: 2 } },
    { id: "bourso", headers: boursorama[0]!, mapping: { headerRow: 0 } },
  ];

  it("recognises a file by its exact headers", () => {
    expect(matchFormat(boursorama, formats)?.id).toBe("bourso");
    expect(matchFormat(caisseEpargne, formats)?.id).toBe("ce");
  });

  it("knows no file with one column more", () => {
    const wider = boursorama.map((row) => [...row, "Extra"]);
    expect(matchFormat(wider, formats)).toBeUndefined();
  });
});

describe("detection of values", () => {
  it("finds the date format", () => {
    expect(detectDateFormat(["2026-10-30"])).toBe("iso");
    expect(detectDateFormat(["30/10/2026", "1/2/2026"])).toBe("dmy");
    expect(detectDateFormat(["30.10.2026"])).toBe("dmy");
    expect(detectDateFormat(["20261030"])).toBe("yyyymmdd");
    expect(detectDateFormat(["hier"])).toBeUndefined();
    expect(statementDate("30-10-2026", "dmy")).toBe("2026-10-30");
    expect(statementDate("30-10/2026", "dmy")).toBeUndefined();
  });

  it("finds the decimal separator", () => {
    expect(detectDecimal(["-7,20", "1 234,50"])).toBe(",");
    expect(detectDecimal(["541.8", "1,234.50"])).toBe(".");
    expect(detectDecimal(["1.234", "12"])).toBe(",");
    expect(detectDecimal(["1500.5", "-20"])).toBe(".");
  });
});

describe("proposeMapping", () => {
  it("guesses the columns, debit and credit, and the formats", () => {
    const draft = proposeMapping(caisseEpargne);
    expect(draft).toMatchObject({
      headerRow: 2,
      // The bank's simplified label describes an entry better than the full one.
      columns: { date: [0], label: [1], debit: [3], credit: [4] },
      dateFormat: "dmy",
      decimal: ",",
    });
    expect(draft.columns.amount).toBeUndefined();
    expect(draftProblems(draft)).toEqual([]);
  });

  it("takes Boursorama's first Solde as the amount and the last as the balance", () => {
    expect(proposeMapping(boursorama).columns).toMatchObject({ amount: [6], balance: [10] });
  });

  it("proposes the NAME tag of a structured label as the description", () => {
    const table = [
      ["transactiondate", "amount", "description"],
      ["20260820", "1500.5", "/TRTP/SEPA/NAME/ACME/REMI/x"],
    ];
    expect(proposeMapping(table)).toMatchObject({
      columns: { date: [0], amount: [1], label: [2] },
      counterpartyTag: "NAME",
      dateFormat: "yyyymmdd",
      decimal: ".",
    });
  });
});

describe("drafts and mappings", () => {
  const headers = boursorama[0]!;
  const draft = {
    headerRow: 0,
    columns: {
      date: [0],
      label: [3],
      amount: [6],
      balance: [10],
    },
    dateFormat: "iso" as const,
    decimal: "," as const,
    balanceDecimal: "." as const,
  };

  it("names a column by its header, or by position when the header is there twice", () => {
    const mapping = mappingFromDraft(headers, draft);
    expect(mapping).toMatchObject({ date: "Date Opération", amount: 6, balance: 10 });
    const { lines, errors } = readStatement(boursorama, mapping, "EUR");
    expect(errors).toEqual([]);
    expect(lines[0]).toMatchObject({ amount: -720n, balance: 54180n, label: "Boulangerie" });
  });

  it("goes back to the same draft", () => {
    expect(draftFromMapping(headers, mappingFromDraft(headers, draft))).toMatchObject(draft);
  });

  it("lists what is missing", () => {
    expect(draftProblems({ headerRow: 0, columns: {}, decimal: "," })).toEqual([
      "date",
      "label",
      "amount",
      "dateFormat",
    ]);
  });
});

describe("amounts read with the wrong separator", () => {
  const table = [
    ["Date", "Label", "Amount"],
    ["2026-10-30", "a", "1500,50"],
    ["2026-10-30", "b", "1,234.50"],
    ["2026-10-30", "c", "1.234,50"],
  ];
  const read = (decimal: "," | ".") =>
    readStatement(
      table,
      mappingFromDraft(table[0]!, {
        headerRow: 0,
        columns: { date: [0], label: [1], amount: [2] },
        dateFormat: "iso",
        decimal,
      }),
      "EUR",
    );

  it("are refused rather than read a hundred times too big", () => {
    const point = read(".");
    expect(point.lines.map((l) => [l.label, l.amount])).toEqual([["b", 123450n]]);
    expect(point.errors.map((e) => e.row)).toEqual([2, 4]);
    const comma = read(",");
    expect(comma.lines.map((l) => [l.label, l.amount])).toEqual([
      ["a", 150050n],
      ["c", 123450n],
    ]);
  });
});
