import type { TargetFormat } from "./protocol";

export type Output =
  | { name: string; format: string; blob: Blob }
  | { name: string; format: string; pages: Blob[] }
  | { name: string; format: string; files: { name: string; blob: Blob }[] };

export const outputBytes = (o: Output) =>
  "pages" in o ? o.pages.reduce((n, p) => n + p.size, 0) : "files" in o ? o.files.reduce((n, f) => n + f.blob.size, 0) : o.blob.size;

const STORE = new Set(["png", "jpg", "jpeg", "webp", "avif", "gif", "ico", "pdf", "docx", "mp4", "mov", "mkv", "webm", "ogg", "mp3", "aac", "m4a", "flac"]);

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
  return safeName(`${stem}.${to === "svg-embed" ? "svg" : to}`);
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

const pageName = (n: number, count: number, ext: string) => `page-${String(n).padStart(Math.max(3, String(count).length), "0")}.${ext}`;

export async function buildDownload(outputs: Output[]): Promise<{ blob: Blob; filename: string }> {
  if (outputs.length === 1) {
    const [only] = outputs;
    if ("blob" in only) return { blob: only.blob, filename: safeName(only.name) };
    if ("pages" in only && only.pages.length === 1) return { blob: only.pages[0], filename: safeName(`${only.name}.${only.format}`) };
  }
  const { Zip, ZipDeflate, ZipPassThrough } = await import("fflate");
  const names = dedupe(outputs.map((o) => safeName(o.name)));
  const single = outputs.length === 1;
  const entries: { path: string; format: string; blob: Blob }[] = [];
  outputs.forEach((o, i) => {
    if ("blob" in o) {
      entries.push({ path: names[i], format: o.format, blob: o.blob });
      return;
    }
    if ("files" in o) {
      dedupe(o.files.map((f) => safeName(f.name))).forEach((file, n) => entries.push({ path: `${names[i]}/${file}`, format: o.format, blob: o.files[n].blob }));
      return;
    }
    const dir = single ? "" : `${names[i]}/`;
    o.pages.forEach((blob, n) => entries.push({ path: `${dir}${pageName(n + 1, o.pages.length, o.format)}`, format: o.format, blob }));
  });
  const chunks: Uint8Array[] = [];
  const zip = new Zip();
  const done = new Promise<void>((resolve, reject) => {
    zip.ondata = (error, chunk, final) => {
      if (error) return reject(error);
      chunks.push(chunk);
      if (final) resolve();
    };
  });
  for (const { path, format, blob } of entries) {
    const level = zipLevel(format);
    const entry = level === 0 ? new ZipPassThrough(path) : new ZipDeflate(path, { level });
    zip.add(entry);
    const reader = blob.stream().getReader();
    for (;;) {
      const { done: finished, value } = await reader.read();
      if (finished) break;
      entry.push(value, false);
    }
    entry.push(new Uint8Array(0), true);
  }
  zip.end();
  await done;
  const filename = single ? safeName(`${outputs[0].name}.zip`) : "converted-files.zip";
  return { blob: new Blob(chunks as BlobPart[], { type: "application/zip" }), filename };
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.className = "ph-no-capture";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
