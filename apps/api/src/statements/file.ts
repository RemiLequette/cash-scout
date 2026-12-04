import { parse } from "csv-parse/sync";
import * as XLSX from "xlsx";

/**
 * Reads a statement file into a table of cells, whatever its kind: a CSV (its
 * encoding and delimiter are guessed) or a spreadsheet, `.xlsx` or `.xls` (its
 * first sheet). What the cells mean is the job of a column mapping.
 */

export type FileKind = "csv" | "spreadsheet";

const starts = (content: Uint8Array, bytes: number[]) => bytes.every((b, i) => content[i] === b);

/** A zip (`.xlsx`) or an OLE compound file (`.xls`) is a spreadsheet; anything else is text. */
export function fileKind(content: Uint8Array): FileKind {
  return starts(content, [0x50, 0x4b, 0x03, 0x04]) ||
    starts(content, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
    ? "spreadsheet"
    : "csv";
}

/** UTF-8 when the file is valid UTF-8, else Windows-1252: a spreadsheet's two ways to save a CSV. */
function decode(content: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(content);
  } catch {
    return new TextDecoder("windows-1252").decode(content);
  }
}

const delimiters = [";", ",", "\t"] as const;

/**
 * The delimiter that splits the first lines most regularly: the one found the
 * same number of times on the most lines (quotes are not looked into, which is
 * enough to choose).
 */
export function guessDelimiter(text: string): (typeof delimiters)[number] {
  const lines = text
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "")
    .slice(0, 30);
  let best: (typeof delimiters)[number] = ";";
  let bestScore = -1;
  for (const delimiter of delimiters) {
    const counts = lines.map((line) => line.split(delimiter).length - 1).filter((n) => n > 0);
    const frequency = new Map<number, number>();
    for (const n of counts) frequency.set(n, (frequency.get(n) ?? 0) + 1);
    const score = Math.max(0, ...frequency.values());
    if (score > bestScore) {
      best = delimiter;
      bestScore = score;
    }
  }
  return best;
}

/** Reads a CSV file into a table of cells; a byte order mark is dropped. */
export function readCsvTable(content: Uint8Array): string[][] {
  const text = decode(content);
  return parse(text, {
    bom: true,
    // The delimiter is guessed on the lines; a byte order mark there changes nothing.
    delimiter: guessDelimiter(text),
    skip_empty_lines: true,
    relax_column_count: true,
    relax_quotes: true,
  }) as string[][];
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/**
 * A cell as text: a date as `2026-10-30`, a number with a decimal point and no
 * thousands separator, a formula by its value.
 */
function cellText(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.v === undefined || cell.v === null) return "";
  switch (cell.t) {
    case "n": {
      const value = cell.v as number;
      if (cell.z !== undefined && XLSX.SSF.is_date(cell.z)) {
        const date = XLSX.SSF.parse_date_code(value);
        if (date) return `${pad(date.y, 4)}-${pad(date.m)}-${pad(date.d)}`;
      }
      // Rounded to the cent's far side, to drop binary noise such as 0.30000000000000004.
      return String(Number(value.toFixed(8)));
    }
    case "d": {
      const date = cell.v as Date;
      return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
    }
    case "b":
      return cell.v ? "TRUE" : "FALSE";
    case "e":
      return "";
    default:
      return String(cell.v);
  }
}

/** Reads the first sheet of a spreadsheet into a table of cells. */
export function readSpreadsheetTable(content: Uint8Array): string[][] {
  let book: XLSX.WorkBook;
  try {
    book = XLSX.read(content, { type: "array", cellNF: true, cellDates: false, dense: false });
  } catch {
    throw new RangeError("The spreadsheet cannot be read");
  }
  const name = book.SheetNames[0];
  const sheet = name === undefined ? undefined : book.Sheets[name];
  if (!sheet || !sheet["!ref"]) return [];
  const range = XLSX.utils.decode_range(sheet["!ref"]);
  const table: string[][] = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      row.push(cellText(sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined));
    }
    if (row.some((cell) => cell.trim() !== "")) table.push(row);
  }
  return table;
}

/** Reads a statement file of any kind into a table of cells. */
export function readTable(content: Uint8Array): { kind: FileKind; table: string[][] } {
  const kind = fileKind(content);
  return {
    kind,
    table: kind === "spreadsheet" ? readSpreadsheetTable(content) : readCsvTable(content),
  };
}
