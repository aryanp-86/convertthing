import type { TargetFormat } from "./protocol";

export type Output = { name: string; blob: Blob; format: string };

const STORE = new Set(["png", "jpg", "jpeg", "webp", "avif", "gif", "ico", "pdf", "mp4", "mov", "mkv", "webm", "ogg", "mp3", "aac", "m4a", "flac"]);

const FORBIDDEN = /[\\/:*?"<>|\u0000-\u001f\u007f-\u009f]/g;
const BIDI = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const MAX_NAME_BYTES = 200;
const encoder = new TextEncoder();

const byteLength = (text: string) => encoder.encode(text).length;

function truncate(text: string, maxBytes: number): string {
  let out = "";
  let bytes = 0;
  for (const char of text) {
    const size = byteLength(char);
    if (bytes + size > maxBytes) break;
    out += char;
    bytes += size;
  }
  return out;
}

export function safeName(name: string): string {
  let clean = name.replace(BIDI, "").replace(FORBIDDEN, "_").replace(/^[ .]+|[ .]+$/g, "");
  const dot = clean.lastIndexOf(".");
  let stem = dot > 0 ? clean.slice(0, dot) : clean;
  const ext = dot > 0 ? clean.slice(dot) : "";
  stem = stem.replace(/[ .]+$/g, "");
  if (RESERVED.test(stem.split(".")[0])) stem = `_${stem}`;
  stem = truncate(stem, Math.max(1, MAX_NAME_BYTES - byteLength(ext)));
  clean = `${stem}${ext}`;
  return clean === "" || clean === ext ? `file${ext}` : clean;
}

export function outputName(original: string, to: TargetFormat | string): string {
  const dot = original.lastIndexOf(".");
  const stem = dot > 0 ? original.slice(0, dot) : original;
  return safeName(`${stem}.${to}`);
}

export function dedupe(names: string[]): string[] {
  const taken = new Set<string>();
  const firsts = names.map((name) => {
    const key = name.toLowerCase();
    if (taken.has(key)) return false;
    taken.add(key);
    return true;
  });
  return names.map((name, i) => {
    if (firsts[i]) return name;
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    let n = 2;
    while (taken.has(`${stem} (${n})${ext}`.toLowerCase())) n += 1;
    const next = `${stem} (${n})${ext}`;
    taken.add(next.toLowerCase());
    return next;
  });
}

export const zipLevel = (format: string): 0 | 6 => (STORE.has(format.toLowerCase()) ? 0 : 6);

export async function buildDownload(outputs: Output[]): Promise<{ blob: Blob; filename: string }> {
  if (outputs.length === 1) return { blob: outputs[0].blob, filename: safeName(outputs[0].name) };
  const { Zip, ZipDeflate, ZipPassThrough } = await import("fflate");
  const names = dedupe(outputs.map((o) => safeName(o.name)));
  const chunks: Uint8Array[] = [];
  const zip = new Zip();
  const done = new Promise<void>((resolve, reject) => {
    zip.ondata = (error, chunk, final) => {
      if (error) return reject(error);
      chunks.push(chunk);
      if (final) resolve();
    };
  });
  for (let i = 0; i < outputs.length; i++) {
    const level = zipLevel(outputs[i].format);
    const entry = level === 0 ? new ZipPassThrough(names[i]) : new ZipDeflate(names[i], { level });
    zip.add(entry);
    const reader = outputs[i].blob.stream().getReader();
    for (;;) {
      const { done: finished, value } = await reader.read();
      if (finished) break;
      entry.push(value, false);
    }
    entry.push(new Uint8Array(0), true);
  }
  zip.end();
  await done;
  return { blob: new Blob(chunks as BlobPart[], { type: "application/zip" }), filename: "converted-files.zip" };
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
