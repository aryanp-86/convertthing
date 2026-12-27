import pdfMake from "pdfmake/build/pdfmake";
import { bytesToBase64, padded, SAFE_HREF, type Block, type Doc, type Inline } from "./document-model";

const DEVA = "[\u0900-\u097F\u200C\u200D\uA8E0-\uA8FF]";
const DEVA_RUN = new RegExp(`${DEVA}+(?:[\\s\\p{P}]+${DEVA}+)*`, "gu");

export type PdfFonts = {
  roboto: Record<"Regular" | "Medium" | "Italic" | "MediumItalic", Uint8Array>;
  deva: Record<"Regular" | "Bold", Uint8Array>;
};

type PdfRun = { text: string; font?: string; bold?: boolean; italics?: boolean; link?: string; color?: string; decoration?: string; background?: string };

function pdfRuns(inlines: Inline[]): PdfRun[] {
  const out: PdfRun[] = [];
  for (const part of inlines) {
    const style: PdfRun = { text: "", bold: part.bold, italics: part.italic };
    if (part.href && SAFE_HREF.test(part.href)) Object.assign(style, { link: part.href, color: "#0563c1", decoration: "underline" });
    if (part.code) style.background = "#eeeeee";
    let last = 0;
    for (const m of part.text.matchAll(DEVA_RUN)) {
      if (m.index > last) out.push({ ...style, text: part.text.slice(last, m.index) });
      out.push({ ...style, text: m[0], font: "NotoDeva" });
      last = m.index + m[0].length;
    }
    if (last < part.text.length) out.push({ ...style, text: part.text.slice(last) });
  }
  return out;
}

const registered = new WeakSet<PdfFonts>();
const PAGE_WIDTH = 595.28 - 112;
const PAGE_HEIGHT = 841.89 - 112;
const HEADING_SIZES = [22, 18, 15, 13, 12, 11];

export async function writePdf(doc: Doc, fonts: PdfFonts): Promise<Uint8Array> {
  if (!registered.has(fonts)) {
    const file = (data: Uint8Array) => ({ data });
    pdfMake.addVirtualFileSystem({
      "Roboto-Regular.ttf": file(fonts.roboto.Regular),
      "Roboto-Medium.ttf": file(fonts.roboto.Medium),
      "Roboto-Italic.ttf": file(fonts.roboto.Italic),
      "Roboto-MediumItalic.ttf": file(fonts.roboto.MediumItalic),
      "NotoSansDevanagari-Regular.ttf": file(fonts.deva.Regular),
      "NotoSansDevanagari-Bold.ttf": file(fonts.deva.Bold),
    });
    pdfMake.setFonts({
      Roboto: { normal: "Roboto-Regular.ttf", bold: "Roboto-Medium.ttf", italics: "Roboto-Italic.ttf", bolditalics: "Roboto-MediumItalic.ttf" },
      NotoDeva: { normal: "NotoSansDevanagari-Regular.ttf", italics: "NotoSansDevanagari-Regular.ttf", bold: "NotoSansDevanagari-Bold.ttf", bolditalics: "NotoSansDevanagari-Bold.ttf" },
    });
    pdfMake.setUrlAccessPolicy?.(() => false);
    registered.add(fonts);
  }

  const convert = (blocks: Block[]): object[] => {
    const out: object[] = [];
    let breakBefore = false;
    const push = (node: object) => {
      out.push(breakBefore ? { ...node, pageBreak: "before" } : node);
      breakBefore = false;
    };
    for (const b of blocks) {
      if (b.type === "pageBreak") breakBefore = out.length > 0 || breakBefore;
      else if (b.type === "heading") push({ text: pdfRuns(b.inlines), fontSize: HEADING_SIZES[b.level - 1], bold: true, margin: [0, 10, 0, 4] });
      else if (b.type === "paragraph") push({ text: pdfRuns(b.inlines), margin: [0, 0, 0, 6] });
      else if (b.type === "list") {
        const items = b.items.map((item) => ({ stack: convert(item) }));
        push(b.ordered ? { ol: items, margin: [0, 0, 0, 6] } : { ul: items, margin: [0, 0, 0, 6] });
      } else if (b.type === "table") {
        const table = padded(b.rows);
        if (table.length && table[0].length) {
          push({
            table: { widths: table[0].map(() => "*"), body: table.map((r) => r.map((cell) => ({ text: pdfRuns(cell).length ? pdfRuns(cell) : "" }))) },
            layout: "lightHorizontalLines",
            margin: [0, 0, 0, 8],
          });
        }
      } else if (b.type === "code") push({ text: pdfRuns([{ text: b.text }]).map((r) => ({ ...r, background: "#f0f0f0" })), fontSize: 9, preserveLeadingSpaces: true, margin: [0, 0, 0, 8] });
      else if (b.type === "quote") push({ stack: convert(b.blocks), margin: [16, 0, 0, 6], color: "#555555" });
      else if (b.type === "image") {
        const src = `data:${b.mime};base64,${bytesToBase64(b.data)}`;
        const fits = b.width * 0.75 <= PAGE_WIDTH && b.height * 0.75 <= PAGE_HEIGHT;
        push(fits ? { image: src, width: b.width * 0.75, height: b.height * 0.75, margin: [0, 0, 0, 6] } : { image: src, fit: [PAGE_WIDTH, PAGE_HEIGHT], margin: [0, 0, 0, 6] });
      } else push({ canvas: [{ type: "line", x1: 0, y1: 0, x2: PAGE_WIDTH, y2: 0, lineWidth: 0.5, lineColor: "#999999" }], margin: [0, 4, 0, 8] });
    }
    return out;
  };

  const content = convert(doc.blocks);
  const bytes = await pdfMake
    .createPdf({ pageSize: "A4", pageMargins: 56, defaultStyle: { font: "Roboto", fontSize: 11, lineHeight: 1.3 }, content: content.length ? content : [{ text: "" }] })
    .getBuffer();
  return new Uint8Array(bytes);
}
