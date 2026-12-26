import { zip } from "fflate";
import type { TargetFormat } from "./protocol";

export type Output = { name: string; blob: Blob; format: string };

const STORE = new Set(["png", "jpg", "jpeg", "webp", "avif", "gif", "ico", "pdf", "mp4", "mov", "mkv", "webm", "ogg", "mp3", "aac", "m4a", "flac"]);

export function outputName(original: string, to: TargetFormat | string): string {
  const dot = original.lastIndexOf(".");
  const stem = dot > 0 ? original.slice(0, dot) : original;
  return `${stem}.${to}`;
}

export function dedupe(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const key = name.toLowerCase();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count === 1) return name;
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    return `${stem} (${count})${ext}`;
  });
}

export const zipLevel = (format: string): 0 | 6 => (STORE.has(format.toLowerCase()) ? 0 : 6);

export async function buildDownload(outputs: Output[]): Promise<{ blob: Blob; filename: string }> {
  if (outputs.length === 1) return { blob: outputs[0].blob, filename: outputs[0].name };
  const names = dedupe(outputs.map((o) => o.name));
  const entries: Record<string, [Uint8Array, { level: 0 | 6 }]> = {};
  for (let i = 0; i < outputs.length; i++) {
    entries[names[i]] = [new Uint8Array(await outputs[i].blob.arrayBuffer()), { level: zipLevel(outputs[i].format) }];
  }
  const data = await new Promise<Uint8Array>((resolve, reject) =>
    zip(entries, (error, result) => (error ? reject(error) : resolve(result))),
  );
  return { blob: new Blob([data as BlobPart], { type: "application/zip" }), filename: "converted-files.zip" };
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
