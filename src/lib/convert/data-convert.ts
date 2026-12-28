import Papa from "papaparse";
import { parseDocument, stringify } from "yaml";
import type { DataFormat } from "./data-plan";
import { ConvertError } from "./protocol";

type Cell = string | number | boolean | null;
type Row = Record<string, unknown>;

const NOT_NESTED = "Nested data can't be written as CSV";
const NOT_LIST = "CSV needs a list of records";

const isRow = (value: unknown): value is Row => typeof value === "object" && value !== null && !Array.isArray(value);
const isCell = (value: unknown): value is Cell => value === null || ["string", "number", "boolean"].includes(typeof value);

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ConvertError("unreadable", "Not valid JSON");
  }
}

function parseYaml(text: string): unknown {
  const doc = parseDocument(text, { merge: true });
  if (doc.errors.some((e) => e.code === "MULTIPLE_DOCS")) throw new ConvertError("unsupported", "Multiple YAML documents aren't supported");
  if (doc.errors.length) throw new ConvertError("unreadable", "Not valid YAML");
  try {
    return doc.toJS();
  } catch {
    throw new ConvertError("unreadable", "Not valid YAML");
  }
}

export function uniqueHeaders(raw: string[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((name, i) => {
    const base = name === "" ? `column${i + 1}` : name;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}_${n}`;
  });
}

function parseCsv(text: string): Row[] {
  const { data, errors } = Papa.parse<string[]>(text, { skipEmptyLines: true });
  if (errors.some((e) => e.type === "Quotes")) throw new ConvertError("unreadable", "Not valid CSV");
  if (!data.length) throw new ConvertError("unreadable", "The CSV file is empty");
  const width = data.reduce((max, r) => Math.max(max, r.length), 0);
  const headers = uniqueHeaders(Array.from({ length: width }, (_, i) => data[0][i] ?? ""));
  return data.slice(1).map((cells) => Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? ""])));
}

function toCsv(value: unknown): string {
  if (!Array.isArray(value) || !value.every(isRow)) throw new ConvertError("unsupported", NOT_LIST);
  if (!value.length) throw new ConvertError("unsupported", "There are no records to write as CSV");
  const headers = [...new Set(value.flatMap((row) => Object.keys(row)))];
  const rows = value.map((row) =>
    headers.map((h) => {
      const cell = row[h];
      if (cell === undefined || cell === null) return "";
      if (!isCell(cell)) throw new ConvertError("unsupported", NOT_NESTED);
      return String(cell);
    }),
  );
  return Papa.unparse([headers, ...rows], { newline: "\n" }) + "\n";
}

export function convertData(text: string, from: DataFormat, to: DataFormat): string {
  const value = from === "json" ? parseJson(text) : from === "yaml" ? parseYaml(text) : parseCsv(text);
  if (to === "json") return JSON.stringify(value, null, 2) + "\n";
  if (to === "yaml") return stringify(value, { lineWidth: 0 });
  return toCsv(value);
}
