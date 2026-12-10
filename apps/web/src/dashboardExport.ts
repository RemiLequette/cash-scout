import type { DashboardFact, DashboardRow, DashboardTerm } from "@cash-scout/domain";
import type { Borders, Fill, Font, Row, Worksheet } from "exceljs";

/** A line of the sheet below the rows of the grid: a bank account, or their total. */
export interface ExportAccount {
  name: string;
  months: bigint[];
}

/** Everything the workbook is written from; names are already in the page's language. */
export interface DashboardExport {
  fileName: string;
  year: number;
  currency: string;
  /** Digits of the currency, and digits shown: amounts stay exact whatever is shown. */
  digits: number;
  shownDigits: number;
  /** The last month that is past or under way: those after it are greyed. */
  currentMonth: number;
  months: string[];
  rows: (DashboardRow & {
    name: string;
    /** `RRGGBB` behind the row, if any. */
    fill: string | null;
    hidden: boolean;
  })[];
  terms: Map<string, DashboardTerm[]>;
  transfers: { accounts: ExportAccount[]; open: boolean };
  balances: ExportAccount[];
  facts: (Omit<DashboardFact, "natureId" | "groupIds" | "categoryId" | "subCategoryId"> & {
    nature: string;
    group: string;
    category: string;
    /** Null for a budget line. */
    subCategory: string | null;
  })[];
  labels: Record<
    | "sheet"
    | "data"
    | "total"
    | "perMonth"
    | "transfers"
    | "balances"
    | "balanceTotal"
    | "year"
    | "month"
    | "nature"
    | "group"
    | "category"
    | "subCategory"
    | "source"
    | "entries"
    | "budget"
    | "amount",
    string
  >;
}

const FIRST_MONTH = 2; // column B
const TOTAL = 14; // column N
const PER_MONTH = 15; // column O
const MONTH_COLUMNS = Array.from({ length: 12 }, (_, i) => i + FIRST_MONTH);
const columnLetter = (column: number) => String.fromCharCode(64 + column);

const solid = (rgb: string): Fill => ({
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: `FF${rgb}` },
});
const line = { style: "thin" as const, color: { argb: "FFDEE2E6" } };
const borders: Partial<Borders> = { right: line, bottom: line };

/** Writes the workbook: the grid with its formulas, then the figures as a flat list. */
export async function buildWorkbook(input: DashboardExport): Promise<ArrayBuffer> {
  // Loaded on demand: the library weighs more than the rest of the page.
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  // Excel recomputes on opening; the results written serve the readers that do not.
  book.calcProperties.fullCalcOnLoad = true;
  writeGrid(book.addWorksheet(input.labels.sheet), input);
  writeData(book.addWorksheet(input.labels.data), input);
  return (await book.xlsx.writeBuffer()) as ArrayBuffer;
}

function writeGrid(sheet: Worksheet, input: DashboardExport) {
  const { labels, currentMonth } = input;
  const unit = 10 ** input.digits;
  const value = (minor: bigint) => Number(minor) / unit;
  const decimals = input.shownDigits ? `.${"0".repeat(input.shownDigits)}` : "";
  const format = `#,##0${decimals};[Red]-#,##0${decimals};"–"`;

  sheet.views = [{ state: "frozen", xSplit: 1, ySplit: 1 }];
  sheet.properties.outlineProperties = { summaryBelow: false, summaryRight: false };
  sheet.columns = [
    { width: 38 },
    ...MONTH_COLUMNS.map(() => ({ width: 12 })),
    { width: 14 },
    { width: 12 },
  ];

  /** Styles the 15 cells of a row. */
  function dress(row: Row, style: { fill?: string | null; bold?: boolean; indent?: number }) {
    for (let column = 1; column <= PER_MONTH; column++) {
      const cell = row.getCell(column);
      const month = column - FIRST_MONTH + 1;
      const font: Partial<Font> = {
        name: "Calibri",
        size: 10,
        bold: style.bold || column >= TOTAL,
      };
      if (month > currentMonth && column < TOTAL) {
        font.italic = true;
        font.color = { argb: "FF868E96" };
      }
      cell.font = font;
      cell.border = borders;
      const fill = style.fill ?? (column >= TOTAL ? "F1F3F5" : null);
      if (fill) cell.fill = solid(fill);
      if (column > 1) cell.numFmt = format;
    }
    row.getCell(1).alignment = { indent: style.indent ?? 0 };
  }

  const header = sheet.addRow([
    `${input.year} · ${input.currency}`,
    ...input.months,
    labels.total,
    labels.perMonth,
  ]);
  dress(header, { fill: "E9ECEF", bold: true });
  header.eachCell((cell, column) => {
    cell.font = { name: "Calibri", size: 10, bold: true };
    if (column > 1) cell.alignment = { horizontal: "center" };
  });

  // A total may point at a row further down: the places are known before writing.
  const first = header.number + 1;
  const numberOf = new Map(input.rows.map((row, i) => [row.key, first + i]));

  const totals = (row: Row, months: bigint[]) => {
    const total = value(months.reduce((a, b) => a + b, 0n));
    const range = `${columnLetter(FIRST_MONTH)}${row.number}:${columnLetter(TOTAL - 1)}${row.number}`;
    row.getCell(TOTAL).value = { formula: `SUM(${range})`, result: total };
    row.getCell(PER_MONTH).value = {
      formula: `${columnLetter(TOTAL)}${row.number}/12`,
      result: total / 12,
    };
  };
  /** The months of a row as sums of other rows. */
  const sums = (row: Row, months: bigint[], parts: { row: number; sign: 1 | -1 }[]) => {
    MONTH_COLUMNS.forEach((column, i) => {
      const letter = columnLetter(column);
      const formula = parts
        .map((p, at) => `${p.sign < 0 ? "-" : at ? "+" : ""}${letter}${p.row}`)
        .join("");
      row.getCell(column).value = { formula, result: value(months[i]!) };
    });
  };

  let deepest = 0;
  const nest = (row: Row, level: number, hidden: boolean) => {
    // Excel nests 7 levels at most.
    row.outlineLevel = Math.min(level, 7);
    row.hidden = hidden;
    deepest = Math.max(deepest, row.outlineLevel);
  };

  for (const line of input.rows) {
    const row = sheet.addRow([line.name]);
    const parts = input.terms.get(line.key);
    if (parts) {
      sums(
        row,
        line.months,
        parts.map((p) => ({ row: numberOf.get(p.key)!, sign: p.sign })),
      );
    } else {
      MONTH_COLUMNS.forEach((column, i) => (row.getCell(column).value = value(line.months[i]!)));
    }
    totals(row, line.months);
    dress(row, {
      fill: line.fill,
      bold: line.kind === "nature" || line.kind === "balance" || line.kind === "group",
      indent: line.depth,
    });
    nest(row, line.depth, line.hidden);
  }

  const account = (item: ExportAccount, hidden: boolean) => {
    const row = sheet.addRow([item.name, ...item.months.map(value)]);
    dress(row, { indent: 1 });
    nest(row, 1, hidden);
    return row;
  };
  /** Writes in `row` the sum of the account rows from `from` to `to`. */
  const sumOf = (row: Row, accounts: ExportAccount[], from: number, to: number) => {
    const months = MONTH_COLUMNS.map((_, i) => accounts.reduce((s, a) => s + a.months[i]!, 0n));
    MONTH_COLUMNS.forEach((column, i) => {
      const letter = columnLetter(column);
      const formula = `SUM(${letter}${from}:${letter}${to})`;
      row.getCell(column).value = { formula, result: value(months[i]!) };
    });
    dress(row, { fill: "E9ECEF", bold: true });
    return months;
  };

  const { accounts, open } = input.transfers;
  if (accounts.length > 0) {
    const head = sheet.addRow([labels.transfers]);
    accounts.forEach((item) => totals(account(item, !open), item.months));
    totals(head, sumOf(head, accounts, head.number + 1, sheet.rowCount));
  }

  if (input.balances.length > 0) {
    const title = sheet.addRow([labels.balances]);
    title.getCell(1).font = { name: "Calibri", size: 10, bold: true };
    input.balances.forEach((item) => account(item, false));
    const last = sheet.rowCount;
    const total = sheet.addRow([labels.balanceTotal]);
    sumOf(total, input.balances, title.number + 1, last);
  }

  sheet.properties.outlineLevelRow = Math.min(deepest + 1, 7);
  // No "fit to page": with outline properties, exceljs writes a file Excel refuses.
  sheet.pageSetup = { orientation: "landscape", paperSize: 9, printTitlesRow: "1:1" };
}

function writeData(sheet: Worksheet, input: DashboardExport) {
  const { labels } = input;
  const unit = 10 ** input.digits;
  const decimals = input.digits ? `.${"0".repeat(input.digits)}` : "";
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.columns = [
    { header: labels.year, width: 8 },
    { header: labels.month, width: 8 },
    { header: labels.nature, width: 18 },
    { header: labels.group, width: 30 },
    { header: labels.category, width: 26 },
    { header: labels.subCategory, width: 26 },
    { header: labels.source, width: 12 },
    { header: labels.amount, width: 14, style: { numFmt: `#,##0${decimals}` } },
  ];
  sheet.getRow(1).font = { bold: true };
  for (const fact of input.facts) {
    sheet.addRow([
      input.year,
      fact.month,
      fact.nature,
      fact.group,
      fact.category,
      fact.subCategory ?? "",
      fact.subCategory === null ? labels.budget : labels.entries,
      Number(fact.amount) / unit,
    ]);
  }
  sheet.autoFilter = { from: "A1", to: `H${input.facts.length + 1}` };
}

/** Builds the workbook and hands it to the browser to save. */
export async function downloadDashboard(input: DashboardExport) {
  const content = await buildWorkbook(input);
  const url = URL.createObjectURL(
    new Blob([content], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = input.fileName;
  link.click();
  URL.revokeObjectURL(url);
}
