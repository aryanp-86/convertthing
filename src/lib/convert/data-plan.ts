export type DataFormat = "json" | "yaml" | "csv";

export const DATA_TARGETS: Record<DataFormat, DataFormat[]> = {
  json: ["yaml", "csv"],
  yaml: ["json", "csv"],
  csv: ["json", "yaml"],
};

export const DATA_MIME: Record<DataFormat, string> = {
  json: "application/json",
  yaml: "application/yaml",
  csv: "text/csv;charset=utf-8",
};

export const MAX_DATA_BYTES = 10 * 1024 * 1024;

const ORDER: DataFormat[] = ["json", "yaml", "csv"];

export function sharedDataTargets(items: { source: DataFormat }[]): DataFormat[] {
  if (!items.length) return [];
  const candidates = ORDER.filter((t) => items.every((i) => i.source === t || DATA_TARGETS[i.source].includes(t)));
  return candidates.filter((t) => !items.every((i) => i.source === t));
}
