import type { SheetFormat } from "./spreadsheet-plan";

export type DataFormat = "json" | "yaml" | "csv";
export type DataTarget = DataFormat | SheetFormat;

export const DATA_TARGETS: Record<DataFormat, DataTarget[]> = {
  json: ["yaml", "csv"],
  yaml: ["json", "csv"],
  csv: ["json", "yaml", "xlsx", "ods"],
};

export const DATA_MIME: Record<DataFormat, string> = {
  json: "application/json",
  yaml: "application/yaml",
  csv: "text/csv;charset=utf-8",
};

export const MAX_DATA_BYTES = 10 * 1024 * 1024;

const ORDER: DataTarget[] = ["json", "yaml", "csv", "xlsx", "ods"];

export function sharedDataTargets(items: { source: DataFormat }[]): DataTarget[] {
  if (!items.length) return [];
  const candidates = ORDER.filter((t) => items.every((i) => i.source === t || DATA_TARGETS[i.source].includes(t)));
  return candidates.filter((t) => !items.every((i) => i.source === t));
}
