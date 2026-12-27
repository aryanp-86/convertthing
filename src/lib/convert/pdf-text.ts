import type { PDFDocumentProxy } from "pdfjs-dist";
import { cleanPageText } from "./devanagari";
import type { Block, Doc } from "./document-model";
import { ConvertError } from "./protocol";

type TextItem = { str: string; transform: number[]; width: number; height: number; hasEOL?: boolean };
export type PdfLine = { text: string; y: number; height: number };

const GAP = 0.15;

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
};

function pageLines(items: TextItem[]): PdfLine[] {
  const lines: (PdfLine & { end: number })[] = [];
  let current: (PdfLine & { end: number }) | null = null;
  for (const item of items) {
    if (item.str === "" && !item.hasEOL) continue;
    const y = item.transform[5];
    const height = item.height || Math.abs(item.transform[3]) || 10;
    if (current && Math.abs(y - current.y) > Math.max(1, 0.35 * Math.min(height, current.height))) current = null;
    if (item.str !== "") {
      if (!current) {
        current = { text: "", y, height, end: item.transform[4] };
        lines.push(current);
      }
      const x = item.transform[4];
      if (current.text && x - current.end > height * GAP && !/\s$/.test(current.text) && !/^\s/.test(item.str)) current.text += " ";
      current.text += item.str;
      current.end = x + item.width;
      current.height = Math.max(current.height, height);
    }
    if (item.hasEOL) current = null;
  }
  return lines;
}

export async function readPdfLines(pdf: PDFDocumentProxy): Promise<{ pages: PdfLine[][]; lost: boolean }> {
  const pages: PdfLine[][] = [];
  let lost = false;
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    const lines = pageLines((content.items as unknown[]).filter((i): i is TextItem => typeof (i as TextItem).str === "string"));
    const cleaned = cleanPageText(lines.map((l) => l.text).join("\n"));
    lost ||= cleaned.lost;
    const texts = cleaned.text.split("\n");
    pages.push(lines.map((l, i) => ({ ...l, text: texts[i] ?? l.text })));
    page.cleanup();
  }
  return { pages, lost };
}

function pageBlocks(lines: PdfLine[]): Block[] {
  const visible = lines.filter((l) => l.text.trim());
  if (!visible.length) return [];
  const typical = median(visible.map((l) => l.height));
  const gap = typical * 1.5;
  const groups: PdfLine[][] = [];
  for (const line of visible) {
    const group = groups[groups.length - 1];
    const prev = group?.[group.length - 1];
    const sameSize = prev && Math.max(prev.height, line.height) / Math.min(prev.height, line.height) < 1.25;
    if (prev && sameSize && prev.y - line.y <= gap) group.push(line);
    else groups.push([line]);
  }
  return groups.map((group): Block => {
    const text = group.map((l) => l.text.trim()).join(" ");
    const ratio = Math.max(...group.map((l) => l.height)) / typical;
    if (group.length <= 2 && ratio >= 1.25) return { type: "heading", level: ratio >= 1.8 ? 1 : 2, inlines: [{ text }] };
    return { type: "paragraph", inlines: [{ text }] };
  });
}

export async function readPdfText(pdf: PDFDocumentProxy): Promise<{ doc: Doc; lost: boolean }> {
  const { pages, lost } = await readPdfLines(pdf);
  const blocks: Block[] = [];
  pages.forEach((lines, i) => {
    if (i > 0) blocks.push({ type: "pageBreak" });
    blocks.push(...pageBlocks(lines));
  });
  if (!blocks.some((b) => b.type !== "pageBreak")) throw new ConvertError("unreadable", "No text found. The PDF may be scanned.");
  return { doc: { blocks }, lost };
}
