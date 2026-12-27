import { marked, type Token, type Tokens } from "marked";
import { parseDocument } from "htmlparser2";
import { SAFE_HREF, type Block, type Doc, type Inline } from "./document-model";
import { MAX_TEXT_BYTES } from "./document-plan";
import { ConvertError } from "./protocol";

type Node = { type: string; name?: string; data?: string; attribs?: Record<string, string>; children?: Node[] };

const UNREADABLE = "Not a readable document";
const SKIP = new Set(["script", "style", "head", "template", "iframe", "object", "embed", "noscript", "svg", "math", "form", "button"]);
const CONTAINERS = new Set(["html", "body", "div", "section", "article", "main", "header", "footer", "nav", "aside", "figure", "figcaption", "dl", "dt", "dd", "address", "details", "summary", "fieldset", "center", "li"]);
const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
const BLOCKS = new Set([...CONTAINERS, ...HEADINGS, "p", "ul", "ol", "table", "pre", "blockquote", "hr", "tr", "td", "th"]);
const DATA_IMAGE = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=\s]+)$/i;

type Style = { bold?: boolean; italic?: boolean; code?: boolean; href?: string };

const isElement = (n: Node) => n.type === "tag" || n.type === "script" || n.type === "style";
const textOf = (n: Node): string => (n.type === "text" ? (n.data ?? "") : (n.children ?? []).map(textOf).join(""));

function tidy(inlines: Inline[]): Inline[] {
  const out: Inline[] = [];
  let spaced = true;
  for (const part of inlines) {
    let text = part.text.replace(/[ \t\r\f]+/g, " ");
    if (spaced) text = text.replace(/^ /, "");
    text = text.replace(/ ?\n ?/g, "\n");
    if (!text) continue;
    spaced = text.endsWith(" ") || text.endsWith("\n");
    out.push({ ...part, text });
  }
  while (out.length) {
    const last = out[out.length - 1];
    last.text = last.text.replace(/[ \n]+$/, "");
    if (last.text) break;
    out.pop();
  }
  return out;
}

function imageDimensions(data: Uint8Array, mime: string): { width: number; height: number } | null {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (mime === "image/png") {
    if (data.length < 24 || view.getUint32(0) !== 0x89504e47 || view.getUint32(12) !== 0x49484452) return null;
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (data.length < 4 || view.getUint16(0) !== 0xffd8) return null;
  let at = 2;
  while (at + 9 < data.length) {
    if (data[at] !== 0xff) return null;
    const marker = data[at + 1];
    if (marker === 0xff) {
      at++;
      continue;
    }
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: view.getUint16(at + 5), width: view.getUint16(at + 7) };
    }
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

function toImage(node: Node): Block | null {
  const match = DATA_IMAGE.exec((node.attribs?.src ?? "").trim());
  if (!match) return null;
  const mime = match[1].toLowerCase() === "png" ? "image/png" : "image/jpeg";
  let data: Uint8Array;
  try {
    data = Uint8Array.from(atob(match[2].replace(/\s/g, "")), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  const size = imageDimensions(data, mime);
  if (!size || !size.width || !size.height) return null;
  const alt = node.attribs?.alt;
  return { type: "image", data, mime, ...size, ...(alt ? { alt } : {}) };
}

function inlinesOf(nodes: Node[], style: Style, images: Block[]): Inline[] {
  const out: Inline[] = [];
  for (const node of nodes) {
    if (node.type === "text") {
      out.push({ text: (node.data ?? "").replace(/\s+/g, " "), ...style });
      continue;
    }
    if (!isElement(node)) continue;
    const name = node.name ?? "";
    if (SKIP.has(name)) continue;
    if (name === "br") out.push({ text: "\n" });
    else if (name === "img") {
      const image = toImage(node);
      if (image) images.push(image);
    } else if (name === "strong" || name === "b") out.push(...inlinesOf(node.children ?? [], { ...style, bold: true }, images));
    else if (name === "em" || name === "i") out.push(...inlinesOf(node.children ?? [], { ...style, italic: true }, images));
    else if (name === "code") out.push(...inlinesOf(node.children ?? [], { ...style, code: true }, images));
    else if (name === "a") {
      const href = node.attribs?.href?.trim();
      out.push(...inlinesOf(node.children ?? [], href && SAFE_HREF.test(href) ? { ...style, href } : style, images));
    } else if (BLOCKS.has(name)) {
      const inner = inlinesOf(node.children ?? [], style, images);
      if (out.length) out.push({ text: "\n" });
      out.push(...inner, { text: "\n" });
    } else out.push(...inlinesOf(node.children ?? [], style, images));
  }
  return out;
}

const hasBlockChild = (node: Node): boolean => (node.children ?? []).some((c) => isElement(c) && !SKIP.has(c.name ?? "") && (BLOCKS.has(c.name ?? "") || c.name === "img" || hasBlockChild(c)));

function flush(run: Node[], out: Block[]) {
  if (!run.length) return;
  const images: Block[] = [];
  const inlines = tidy(inlinesOf(run, {}, images));
  if (inlines.length) out.push({ type: "paragraph", inlines });
  out.push(...images);
  run.length = 0;
}

function collectRows(node: Node, rows: Node[]) {
  for (const child of node.children ?? []) {
    if (!isElement(child)) continue;
    if (child.name === "tr") rows.push(child);
    else if (child.name === "thead" || child.name === "tbody" || child.name === "tfoot") collectRows(child, rows);
  }
}

function blocksOf(nodes: Node[]): Block[] {
  const out: Block[] = [];
  const run: Node[] = [];
  for (const node of nodes) {
    if (node.type === "text") {
      run.push(node);
      continue;
    }
    if (!isElement(node)) continue;
    const name = node.name ?? "";
    if (SKIP.has(name)) continue;
    if (HEADINGS.has(name)) {
      flush(run, out);
      const images: Block[] = [];
      const inlines = tidy(inlinesOf(node.children ?? [], {}, images));
      if (inlines.length) out.push({ type: "heading", level: Number(name[1]) as 1, inlines });
      out.push(...images);
    } else if (name === "p") {
      flush(run, out);
      flush([...(node.children ?? [])], out);
    } else if (name === "ul" || name === "ol") {
      flush(run, out);
      const items = (node.children ?? []).filter((c) => isElement(c) && c.name === "li").map((li) => blocksOf(li.children ?? []));
      if (items.length) out.push({ type: "list", ordered: name === "ol", items });
    } else if (name === "table") {
      flush(run, out);
      const rows: Node[] = [];
      collectRows(node, rows);
      const table = rows
        .map((tr) => (tr.children ?? []).filter((c) => isElement(c) && (c.name === "td" || c.name === "th")).map((cell) => tidy(inlinesOf(cell.children ?? [], {}, [])).map((i) => ({ ...i, text: i.text.replace(/\n{2,}/g, "\n") }))))
        .filter((r) => r.length);
      if (table.length) out.push({ type: "table", rows: table });
    } else if (name === "pre") {
      flush(run, out);
      out.push({ type: "code", text: textOf(node).replace(/^\r?\n/, "").replace(/\s+$/, "") });
    } else if (name === "blockquote") {
      flush(run, out);
      const blocks = blocksOf(node.children ?? []);
      if (blocks.length) out.push({ type: "quote", blocks });
    } else if (name === "hr") {
      flush(run, out);
      out.push({ type: "rule" });
    } else if (name === "img") {
      flush(run, out);
      const image = toImage(node);
      if (image) out.push(image);
    } else if (CONTAINERS.has(name) || hasBlockChild(node)) {
      flush(run, out);
      out.push(...blocksOf(node.children ?? []));
    } else run.push(node);
  }
  flush(run, out);
  return out;
}

export function readHtml(html: string): Doc {
  const root = parseDocument(html) as unknown as Node;
  return { blocks: blocksOf(root.children ?? []) };
}

export function decodeText(bytes: Uint8Array): string {
  if (bytes.length > MAX_TEXT_BYTES) throw new ConvertError("too_large", "Document is too large to convert");
  const start = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(start));
  } catch {
    throw new ConvertError("unreadable", UNREADABLE);
  }
}

export function readText(txt: string): Doc {
  const blocks: Block[] = txt
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n/)
    .map((p) => p.replace(/^\n+|\s+$/g, ""))
    .filter((p) => p.trim())
    .map((p) => ({ type: "paragraph" as const, inlines: [{ text: p }] }));
  return { blocks };
}

function inlineTokens(tokens: Token[] | undefined, style: Style = {}): Inline[] {
  const out: Inline[] = [];
  for (const t of tokens ?? []) {
    if (t.type === "strong") out.push(...inlineTokens((t as Tokens.Strong).tokens, { ...style, bold: true }));
    else if (t.type === "em") out.push(...inlineTokens((t as Tokens.Em).tokens, { ...style, italic: true }));
    else if (t.type === "del") out.push(...inlineTokens((t as Tokens.Del).tokens, style));
    else if (t.type === "codespan") out.push({ text: (t as Tokens.Codespan).text, ...style, code: true });
    else if (t.type === "link") {
      const link = t as Tokens.Link;
      out.push(...inlineTokens(link.tokens, SAFE_HREF.test(link.href.trim()) ? { ...style, href: link.href.trim() } : style));
    } else if (t.type === "br") out.push({ text: "\n" });
    else if (t.type === "image") continue;
    else if (t.type === "html") {
      const parsed = readHtml((t as Tokens.HTML).raw).blocks[0];
      if (parsed?.type === "paragraph") out.push(...parsed.inlines);
    } else if ("tokens" in t && (t as Tokens.Text).tokens) out.push(...inlineTokens((t as Tokens.Text).tokens, style));
    else if ("text" in t) out.push({ text: String((t as Tokens.Text).text), ...style });
  }
  return out;
}

function blockTokens(tokens: Token[]): Block[] {
  const out: Block[] = [];
  for (const t of tokens) {
    if (t.type === "heading") {
      const h = t as Tokens.Heading;
      out.push({ type: "heading", level: Math.min(6, Math.max(1, h.depth)) as 1, inlines: inlineTokens(h.tokens) });
    } else if (t.type === "paragraph") {
      const inlines = inlineTokens((t as Tokens.Paragraph).tokens);
      if (inlines.length) out.push({ type: "paragraph", inlines });
    } else if (t.type === "text") {
      const inlines = inlineTokens((t as Tokens.Text).tokens ?? [t]);
      if (inlines.length) out.push({ type: "paragraph", inlines });
    } else if (t.type === "list") {
      const list = t as Tokens.List;
      out.push({ type: "list", ordered: list.ordered, items: list.items.map((item) => blockTokens(item.tokens)) });
    } else if (t.type === "table") {
      const table = t as Tokens.Table;
      out.push({ type: "table", rows: [table.header, ...table.rows].map((row) => row.map((cell) => inlineTokens(cell.tokens))) });
    } else if (t.type === "code") out.push({ type: "code", text: (t as Tokens.Code).text });
    else if (t.type === "blockquote") out.push({ type: "quote", blocks: blockTokens((t as Tokens.Blockquote).tokens) });
    else if (t.type === "hr") out.push({ type: "rule" });
    else if (t.type === "html") out.push(...readHtml((t as Tokens.HTML).raw).blocks);
  }
  return out;
}

export function readMarkdown(md: string): Doc {
  return { blocks: blockTokens(marked.lexer(md)) };
}
