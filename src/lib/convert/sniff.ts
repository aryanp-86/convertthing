import type { DataFormat } from "./data-plan";
import type { DocFormat } from "./document-plan";
import type { ImageFormat } from "./protocol";
import type { SheetFormat } from "./spreadsheet-plan";
import type { readZipDirectory } from "./zip";

const HEAD = 4096;
const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"]);
const AVIF_BRANDS = new Set(["avif", "avis"]);

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
const ascii = (b: Uint8Array, at: number, len: number) => String.fromCharCode(...b.subarray(at, at + len));

function sniffIso(b: Uint8Array): ImageFormat | null {
  if (b.length < 12 || ascii(b, 4, 4) !== "ftyp") return null;
  const size = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
  const end = Math.min(size >= 16 ? size : b.length, b.length);
  const brands = [ascii(b, 8, 4)];
  for (let at = 16; at + 4 <= end; at += 4) brands.push(ascii(b, at, 4));
  if (brands.some((x) => AVIF_BRANDS.has(x))) return "avif";
  if (brands.some((x) => HEIC_BRANDS.has(x))) return "heic";
  return null;
}

function sniffSvg(b: Uint8Array): boolean {
  let text = new TextDecoder("utf-8").decode(b.subarray(0, HEAD));
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const head = /^\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[^>]*(?:\[[\s\S]*?\])?\s*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>/]/i;
  return head.test(text);
}

export function sniffImage(head: Uint8Array): ImageFormat | null {
  const b = head.subarray(0, HEAD);
  if (b.length < 2) return null;
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(b, [0xff, 0xd8, 0xff])) return "jpg";
  const tag = ascii(b, 0, 6);
  if (tag === "GIF87a" || tag === "GIF89a") return "gif";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "webp";
  if (startsWith(b, [0x49, 0x49, 0x2a, 0x00]) || startsWith(b, [0x4d, 0x4d, 0x00, 0x2a])) return "tiff";
  if (startsWith(b, [0x00, 0x00, 0x01, 0x00]) && b.length >= 6) return "ico";
  if (startsWith(b, [0xff, 0x0a]) || startsWith(b, [0x00, 0x00, 0x00, 0x0c, 0x4a, 0x58, 0x4c, 0x20, 0x0d, 0x0a, 0x87, 0x0a])) return "jxl";
  const iso = sniffIso(b);
  if (iso) return iso;
  if (b[0] === 0x42 && b[1] === 0x4d && b.length >= 14) return "bmp";
  if (sniffSvg(b)) return "svg";
  return null;
}

const PDF_LEAD = 1024;
const TEXT_BY_EXT: Record<string, DocFormat> = { txt: "txt", md: "md", markdown: "md", html: "html", htm: "html" };
const TEXT_BY_MIME: Record<string, DocFormat> = { "text/plain": "txt", "text/markdown": "md", "text/html": "html" };

function isUtf8Text(head: Uint8Array): boolean {
  if (head.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(head, { stream: true });
    return true;
  } catch {
    return false;
  }
}

const DATA_BY_EXT: Record<string, DataFormat> = { json: "json", yaml: "yaml", yml: "yaml", csv: "csv" };
const DATA_BY_MIME: Record<string, DataFormat> = {
  "application/json": "json",
  "application/yaml": "yaml",
  "application/x-yaml": "yaml",
  "text/yaml": "yaml",
  "text/x-yaml": "yaml",
  "text/csv": "csv",
};

export const isDataExtension = (ext: string) => ext.toLowerCase() in DATA_BY_EXT;

export function sniffData(head: Uint8Array, ext: string, mime: string): DataFormat | null {
  const format = ext ? DATA_BY_EXT[ext.toLowerCase()] : DATA_BY_MIME[mime.toLowerCase().split(";")[0].trim()];
  return format && isUtf8Text(head) ? format : null;
}

export function sniffDocument(head: Uint8Array, ext: string, mime: string, zip: ReturnType<typeof readZipDirectory>): DocFormat | null {
  const lead = head.subarray(0, PDF_LEAD + 5);
  for (let i = 0; i + 5 <= lead.length && i <= PDF_LEAD; i++) {
    if (lead[i] === 0x25 && ascii(lead, i, 5) === "%PDF-") return "pdf";
  }
  if (startsWith(head, [0x50, 0x4b, 0x03, 0x04])) {
    const names = new Set(zip?.map((e) => e.name));
    return names.has("[Content_Types].xml") && names.has("word/document.xml") ? "docx" : null;
  }
  const format = ext ? TEXT_BY_EXT[ext.toLowerCase()] : TEXT_BY_MIME[mime.toLowerCase().split(";")[0].trim()];
  return format && isUtf8Text(head) ? format : null;
}

const CFB = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const ODS_MIME = "application/vnd.oasis.opendocument.spreadsheet";

export function sniffSpreadsheet(head: Uint8Array, ext: string, zip: ReturnType<typeof readZipDirectory>): SheetFormat | null {
  const lower = ext.toLowerCase();
  if (startsWith(head, CFB)) return lower === "xlsx" ? "xlsx" : null;
  if (!startsWith(head, [0x50, 0x4b, 0x03, 0x04])) return null;
  const names = new Set(zip?.map((e) => e.name));
  if (names.has("xl/workbook.xml") || names.has("xl/workbook.bin")) return "xlsx";
  if (ascii(head, 30, 8) === "mimetype" && ascii(head, 38, ODS_MIME.length) === ODS_MIME) return "ods";
  return !zip && (lower === "xlsx" || lower === "ods") ? lower : null;
}
