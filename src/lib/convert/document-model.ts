export type Inline = { text: string; bold?: boolean; italic?: boolean; code?: boolean; href?: string };

export type Block =
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; inlines: Inline[] }
  | { type: "paragraph"; inlines: Inline[] }
  | { type: "list"; ordered: boolean; items: Block[][] }
  | { type: "table"; rows: Inline[][][] }
  | { type: "code"; text: string }
  | { type: "quote"; blocks: Block[] }
  | { type: "image"; data: Uint8Array; mime: "image/png" | "image/jpeg"; width: number; height: number; alt?: string }
  | { type: "rule" }
  | { type: "pageBreak" };

export type Doc = { blocks: Block[] };

export const plainText = (inlines: Inline[]) => inlines.map((i) => i.text).join("");

export function bytesToBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export const SAFE_HREF = /^(?:https?:|mailto:)/i;

const columns = (table: Inline[][][]) => Math.max(0, ...table.map((r) => r.length));
export const padded = (table: Inline[][][]) => table.map((r) => [...r, ...Array.from({ length: columns(table) - r.length }, () => [] as Inline[])]);
