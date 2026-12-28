import Papa from "papaparse";
import { isDate, isError, readOds, readXlsx, SheetError, writeOds, writeXlsx } from "sheetthing";
import type { Cell, Sheet, Workbook } from "sheetthing";
import { stringify } from "yaml";
import { uniqueHeaders } from "./data-convert";
import type { Block, Doc, Inline } from "./document-model";
import { ConvertError } from "./protocol";
import { MAX_DOC_COLS, MAX_DOC_ROWS, SHEET_MIME, type SheetFormat, type SheetSource, type SheetTarget } from "./spreadsheet-plan";

export type SheetFile = { name: string; bytes: Uint8Array; mime: string };
export type SheetConversion = { files: SheetFile[]; doc?: Doc; notes: string[]; warnings: string[] };

const encode = (text: string) => new TextEncoder().encode(text);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function mapSheetError(error: unknown): unknown {
  if (!(error instanceof SheetError)) return error;
  return new ConvertError(error.code === "encrypted" ? "unsupported" : error.code, error.message, error.detail?.slice(0, 200));
}

const guarded = <T>(run: () => T): T => {
  try {
    return run();
  } catch (error) {
    throw mapSheetError(error);
  }
};

export function cellText(cell: Cell, forDoc = false): string {
  if (cell === null) return "";
  if (typeof cell === "string") return cell;
  if (typeof cell === "number") return String(cell);
  if (typeof cell === "boolean") return cell ? "TRUE" : "FALSE";
  if (isDate(cell)) return forDoc ? cell.date.replace("T", " ") : cell.date;
  if (isError(cell)) return cell.error;
  return "";
}

const widthOf = (sheet: Sheet) => sheet.rows.reduce((w, r) => Math.max(w, r.length), 0);
const isBlank = (sheet: Sheet) => sheet.rows.every((row) => row.every((c) => c === null));

export function selectSheets(book: Workbook): { sheets: Sheet[]; notes: string[] } {
  const visible = book.sheets.filter((s) => !s.hidden);
  const sheets = visible.filter((s) => !isBlank(s));
  const hidden = book.sheets.length - visible.length;
  const empty = visible.length - sheets.length;
  if (!sheets.length) throw new ConvertError("unsupported", hidden === book.sheets.length && hidden > 0 ? "Every sheet is hidden" : "The spreadsheet is empty");
  const notes: string[] = [];
  if (hidden) notes.push(`${count(hidden, "hidden sheet", "hidden sheets")} skipped`);
  if (empty) notes.push(`${count(empty, "empty sheet", "empty sheets")} skipped`);
  return { sheets, notes };
}

const defuse = (cell: Cell): string => {
  const text = cellText(cell);
  return typeof cell === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
};

export function sheetToCsv(sheet: Sheet): string {
  const width = widthOf(sheet);
  const rows = sheet.rows.map((row) => Array.from({ length: width }, (_, i) => defuse(row[i] ?? null)));
  return `\uFEFF${Papa.unparse(rows, { newline: "\n" })}\n`;
}

const dataValue = (cell: Cell): unknown => (cell !== null && typeof cell === "object" ? cellText(cell) : cell);

function sheetRecords(sheet: Sheet): { headers: string[]; records: unknown[][] } {
  const width = widthOf(sheet);
  const [first = [], ...rest] = sheet.rows;
  const headers = uniqueHeaders(Array.from({ length: width }, (_, i) => cellText(first[i] ?? null)));
  const records = rest.filter((row) => row.some((c) => c !== null)).map((row) => headers.map((_, i) => dataValue(row[i] ?? null)));
  return { headers, records };
}

export function sheetToJson(sheet: Sheet): string {
  const { headers, records } = sheetRecords(sheet);
  if (!records.length) return "[]\n";
  const objects = records.map((r) => `  {\n${headers.map((h, i) => `    ${JSON.stringify(h)}: ${JSON.stringify(r[i])}`).join(",\n")}\n  }`);
  return `[\n${objects.join(",\n")}\n]\n`;
}

export function sheetToYaml(sheet: Sheet): string {
  const { headers, records } = sheetRecords(sheet);
  return stringify(
    records.map((r) => new Map(headers.map((h, i) => [h, r[i]]))),
    { lineWidth: 0 },
  );
}

const tableBlock = (sheet: Sheet): Block => {
  const width = widthOf(sheet);
  const rows = sheet.rows.map((row) =>
    Array.from({ length: width }, (_, i): Inline[] => {
      const text = cellText(row[i] ?? null, true);
      return text === "" ? [] : [{ text }];
    }),
  );
  return { type: "table", rows };
};

export function sheetsToDoc(sheets: Sheet[], target: string): Doc {
  for (const sheet of sheets) {
    if (sheet.rows.length > MAX_DOC_ROWS || widthOf(sheet) > MAX_DOC_COLS) {
      throw new ConvertError("too_large", `Too big for ${target.toUpperCase()} (over 5,000 rows or 30 columns in a sheet). Try CSV or XLSX.`);
    }
  }
  const blocks: Block[] = [];
  sheets.forEach((sheet, i) => {
    if (i) blocks.push({ type: "pageBreak" });
    blocks.push({ type: "heading", level: 2, inlines: [{ text: sheet.name }] }, tableBlock(sheet));
  });
  return { blocks };
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(\.\d{3})?$/;
const TIME = /^(\d{2}):(\d{2}):(\d{2})(\.\d{3})?$/;
const DECIMAL = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;

const validDate = (y: number, m: number, d: number) => {
  if (y < 1900) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};
const validTime = (h: number, m: number, s: number) => h < 24 && m < 60 && s < 60;

export function typeCsvCell(text: string): Cell {
  if (text === "") return null;
  if (text === "TRUE" || text === "true") return true;
  if (text === "FALSE" || text === "false") return false;
  if (DECIMAL.test(text)) {
    const digits = text.replace(/^-/, "").split(/[eE]/)[0].replace(".", "").replace(/^0+/, "");
    return digits.length <= 15 && Number.isFinite(Number(text)) ? Number(text) : text;
  }
  const dt = DATETIME.exec(text);
  if (dt) {
    const [y, mo, d, h, mi, s] = dt.slice(1, 7).map(Number);
    return validDate(y, mo, d) && validTime(h, mi, s) ? { date: `${text.slice(0, 10)}T${text.slice(11)}` } : text;
  }
  const date = DATE.exec(text);
  if (date) return validDate(Number(date[1]), Number(date[2]), Number(date[3])) ? { date: text } : text;
  const time = TIME.exec(text);
  if (time) return validTime(Number(time[1]), Number(time[2]), Number(time[3])) ? { date: text } : text;
  return text;
}

export function csvToWorkbook(text: string, name: string): Workbook {
  const { data, errors } = Papa.parse<string[]>(text, { skipEmptyLines: true });
  if (errors.some((e) => e.type === "Quotes")) throw new ConvertError("unreadable", "Not valid CSV");
  if (!data.length) throw new ConvertError("unreadable", "The CSV file is empty");
  return { sheets: [{ name, rows: data.map((row) => row.map(typeCsvCell)), merges: [], hidden: false }] };
}

export function warningNote(warnings: string[]): string[] {
  if (!warnings.length) return [];
  return [warnings.length === 1 ? warnings[0] : `${warnings[0]} and ${warnings.length - 1} more`];
}

export function decodeCsv(bytes: Uint8Array): string {
  const start = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(start));
  } catch {
    throw new ConvertError("unreadable", "Not a readable data file");
  }
}

export function readWorkbook(bytes: Uint8Array, from: SheetFormat): Workbook {
  return guarded(() => (from === "xlsx" ? readXlsx(bytes) : readOds(bytes)));
}

export function convertSheetBytes(bytes: Uint8Array, from: SheetSource, to: SheetTarget, title: string): SheetConversion {
  const mime = SHEET_MIME[to];
  if (to === "xlsx" || to === "ods") {
    const book = from === "csv" ? csvToWorkbook(decodeCsv(bytes), title) : readWorkbook(bytes, from);
    if (from === to) throw new ConvertError("unsupported", "Nothing to convert");
    const { bytes: out, warnings } = guarded(() => (to === "xlsx" ? writeXlsx(book) : writeOds(book)));
    return { files: [{ name: `${title}.${to}`, bytes: out, mime }], notes: warningNote(warnings), warnings };
  }
  if (from === "csv") throw new ConvertError("unsupported", "Nothing to convert");
  const { sheets, notes } = selectSheets(readWorkbook(bytes, from));
  if (to === "pdf" || to === "html" || to === "docx") return { files: [], doc: sheetsToDoc(sheets, to), notes, warnings: [] };
  const render = to === "csv" ? sheetToCsv : to === "json" ? sheetToJson : sheetToYaml;
  return { files: sheets.map((sheet) => ({ name: `${sheet.name}.${to}`, bytes: encode(render(sheet)), mime })), notes, warnings: [] };
}
