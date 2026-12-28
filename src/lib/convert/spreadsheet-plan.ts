export type SheetFormat = "xlsx" | "ods";
export type SheetSource = SheetFormat | "csv";
export type SheetTarget = "csv" | "xlsx" | "ods" | "json" | "yaml" | "pdf" | "html" | "docx";

const ORDER: SheetTarget[] = ["csv", "xlsx", "ods", "json", "yaml", "pdf", "html", "docx"];

export const SHEET_TARGETS: Record<SheetFormat, SheetTarget[]> = {
  xlsx: ORDER.filter((t) => t !== "xlsx"),
  ods: ORDER.filter((t) => t !== "ods"),
};

export const SHEET_MIME: Record<SheetTarget, string> = {
  csv: "text/csv;charset=utf-8",
  json: "application/json",
  yaml: "application/yaml",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  pdf: "application/pdf",
  html: "text/html;charset=utf-8",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export const MAX_SHEET_BYTES = 100 * 1024 * 1024;
export const MAX_DOC_ROWS = 5000;
export const MAX_DOC_COLS = 30;

export function sharedSheetTargets(items: { source: SheetFormat }[]): SheetTarget[] {
  if (!items.length) return [];
  const candidates = ORDER.filter((t) => items.every((i) => i.source === t || SHEET_TARGETS[i.source].includes(t)));
  return candidates.filter((t) => !items.every((i) => i.source === t));
}
