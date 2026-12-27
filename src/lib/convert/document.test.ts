// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cleanPageText } from "./devanagari";
import { plainText, type Block, type Doc } from "./document-model";
import { readDocx } from "./docx-read";
import { writeDocx } from "./docx-write";
import { decodeText, readHtml, readMarkdown, readText } from "./document-read";
import { writeHtml, writeMarkdown, writeText } from "./document-write";
import { writePdf } from "./pdf-write";
import { openPdf } from "./pdf-open";
import { readPdfLines, readPdfText } from "./pdf-text";
import { ConvertError } from "./protocol";
import { fixture, nodeAssets, nodeFonts } from "./test-support";

const HINDI = "हिन्दी में क्षमा, त्रिकोण, ज्ञान, श्रम";
const text = (name: string) => readFileSync(path.join(__dirname, "../../../e2e/fixtures", name), "utf8");
const types = (doc: Doc) => doc.blocks.map((b) => b.type);
const find = <T extends Block["type"]>(doc: Doc, type: T) => doc.blocks.find((b) => b.type === type) as Extract<Block, { type: T }>;
const shape = (blocks: Block[]): unknown[] =>
  blocks.map((b) => {
    if (b.type === "list") return { type: b.type, ordered: b.ordered, items: b.items.map(shape) };
    if (b.type === "table") return { type: b.type, rows: b.rows.map((r) => r.map(plainText)) };
    if (b.type === "quote") return { type: b.type, blocks: shape(b.blocks) };
    if (b.type === "heading" || b.type === "paragraph") return { type: b.type, text: plainText(b.inlines) };
    return { type: b.type };
  });

describe("readDocx", () => {
  it("reads the sample structure", async () => {
    const doc = await readDocx(fixture("sample.docx"));
    const h1 = find(doc, "heading");
    expect(h1.level).toBe(1);
    expect(plainText(h1.inlines)).toBe("Sample document");
    const para = doc.blocks.find((b) => b.type === "paragraph" && plainText(b.inlines).startsWith("A paragraph"))!;
    const inlines = (para as Extract<Block, { type: "paragraph" }>).inlines;
    expect(inlines.find((i) => i.text === "bold")?.bold).toBe(true);
    expect(inlines.find((i) => i.text === "italic")?.italic).toBe(true);
    expect(inlines.find((i) => i.text === "link")?.href).toBe("https://example.com");
    const lists = doc.blocks.filter((b) => b.type === "list") as Extract<Block, { type: "list" }>[];
    expect(lists.map((l) => [l.ordered, l.items.length])).toEqual([[false, 3], [true, 2]]);
    expect(find(doc, "table").rows.map((r) => r.map(plainText))).toEqual([["A1", "B1"], ["A2", "B2"]]);
    const image = find(doc, "image");
    expect(image.mime).toBe("image/png");
    expect([image.width, image.height]).toEqual([expect.any(Number), expect.any(Number)]);
    expect(image.width).toBeGreaterThan(0);
    expect(doc.blocks.some((b) => b.type === "paragraph" && plainText(b.inlines) === HINDI)).toBe(true);
  });

  it("rejects a truncated file as unreadable", async () => {
    await expect(readDocx(fixture("broken.docx"))).rejects.toMatchObject({ code: "unreadable", message: "Not a readable document" });
  });
});

describe("other readers", () => {
  it("drops scripts and remote images from html", () => {
    const doc = readHtml(text("sample.html"));
    expect(JSON.stringify(doc)).not.toContain("alert");
    expect(types(doc)).toEqual(["heading", "paragraph", "list", "table"]);
    expect(types(doc)).not.toContain("image");
  });
  it("keeps data images and safe links only", () => {
    const png = readFileSync(path.join(__dirname, "../../../e2e/fixtures/sample.png")).toString("base64");
    const doc = readHtml(`<p><a href="javascript:alert(1)">x</a> <a href="https://a.b">y</a></p><img src="data:image/png;base64,${png}">`);
    const para = find(doc, "paragraph");
    expect(para.inlines.map((i) => i.href)).toEqual([undefined, undefined, "https://a.b"]);
    expect(find(doc, "image").width).toBeGreaterThan(0);
  });
  it("reads markdown structure", () => {
    const doc = readMarkdown(text("sample.md"));
    expect(shape(doc.blocks)).toEqual([
      { type: "heading", text: "Sample markdown" },
      { type: "paragraph", text: "A paragraph with bold, italic and a link." },
      { type: "list", ordered: false, items: [[{ type: "paragraph", text: "Apples" }], [{ type: "paragraph", text: "Oranges" }], [{ type: "paragraph", text: "Pears" }]] },
      { type: "table", rows: [["Fruit", "Count"], ["Apple", "3"], ["Pear", "5"]] },
    ]);
    const para = find(doc, "paragraph");
    expect(para.inlines.find((i) => i.text === "bold")?.bold).toBe(true);
    expect(para.inlines.find((i) => i.text === "link")?.href).toBe("https://example.com");
  });
  it("reads plain text paragraphs and keeps single newlines", () => {
    const doc = readText("one\ntwo\n\n\nthree\r\n\r\nfour");
    expect(doc.blocks.map((b) => plainText((b as Extract<Block, { type: "paragraph" }>).inlines))).toEqual(["one\ntwo", "three", "four"]);
  });
  it("decodes text and rejects invalid or oversized bytes", () => {
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 104, 105]))).toBe("hi");
    expect(() => decodeText(new Uint8Array([0xff, 0xfe]))).toThrow(ConvertError);
    expect(() => decodeText(new Uint8Array(10 * 1024 * 1024 + 1))).toThrow(/too large/);
  });
});

describe("writers", () => {
  it("round trips markdown through docx", async () => {
    const source = readMarkdown(text("sample.md"));
    const back = await readDocx(await writeDocx(source));
    expect(shape(back.blocks.filter((b) => b.type !== "image"))).toEqual(shape(source.blocks));
  });
  it("round trips the docx fixture through docx", async () => {
    const source = await readDocx(fixture("sample.docx"));
    const back = await readDocx(await writeDocx(source));
    expect(shape(back.blocks)).toEqual(shape(source.blocks));
  });
  it("writes stable markdown", () => {
    const once = writeMarkdown(readMarkdown(text("sample.md")));
    expect(writeMarkdown(readMarkdown(once))).toBe(once);
    const tricky: Doc = { blocks: [{ type: "paragraph", inlines: [{ text: "1. not a list * and _ [x] <y> #" }, { text: "\n" }, { text: "- dash" }] }] };
    const md = writeMarkdown(tricky);
    expect(shape(readMarkdown(md).blocks)).toEqual(shape(tricky.blocks));
    expect(writeMarkdown(readMarkdown(md))).toBe(md);
  });
  it("writes html with a CSP meta and reads it back", async () => {
    const source = await readDocx(fixture("sample.docx"));
    const html = writeHtml(source, "Sample");
    expect(html).toContain('http-equiv="Content-Security-Policy"');
    expect(html).toContain("<title>Sample</title>");
    expect(shape(readHtml(html).blocks)).toEqual(shape(source.blocks));
  });
  it("escapes markup in html output", () => {
    const html = writeHtml({ blocks: [{ type: "paragraph", inlines: [{ text: "<script>alert(1)</script>" }] }] }, "<b>");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<title>&lt;b&gt;</title>");
  });
  it("writes plain text", () => {
    const out = writeText(readMarkdown("# T\n\n- a\n  - b\n\n1. x\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n---\n\n> q\n"));
    expect(out).toBe("T\n\n- a\n  - b\n\n1. x\n\na\tb\n1\t2\n\n---\n\n> q\n");
  });
});

describe("writePdf", () => {
  it("makes a readable pdf with Devanagari text", async () => {
    const doc: Doc = { blocks: [...(await readDocx(fixture("sample.docx"))).blocks] };
    const bytes = await writePdf(doc, nodeFonts());
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe("%PDF-");
    expect(new TextDecoder("latin1").decode(bytes)).toContain("NotoSansDevanagari");
    const pdf = await openPdf(bytes, nodeAssets);
    expect(pdf.numPages).toBeGreaterThanOrEqual(1);
    const { pages } = await readPdfLines(pdf);
    const lines = pages.flat().map((l) => l.text);
    expect(lines.join("\n")).toContain("Sample document");
    expect(lines.map((l) => cleanPageText(l).text.normalize("NFC"))).toContain(HINDI);
  });
  it("starts a new page at a page break", async () => {
    const bytes = await writePdf({ blocks: [{ type: "paragraph", inlines: [{ text: "one" }] }, { type: "pageBreak" }, { type: "paragraph", inlines: [{ text: "two" }] }] }, nodeFonts());
    expect((await openPdf(bytes, nodeAssets)).numPages).toBe(2);
  });
});

describe("readPdfText", () => {
  it("finds the heading, page breaks and page text", async () => {
    const { doc } = await readPdfText(await openPdf(fixture("sample.pdf"), nodeAssets));
    const h1 = find(doc, "heading");
    expect([h1.level, plainText(h1.inlines)]).toEqual([1, "Sample document"]);
    expect(types(doc).filter((t) => t === "pageBreak")).toHaveLength(2);
    const all = doc.blocks.map((b) => (b.type === "paragraph" ? plainText(b.inlines) : "")).join("\n");
    expect(all).toContain("Page 2");
    expect(all).toContain("Page 3");
  });
  it("reports a scanned pdf", async () => {
    await expect(readPdfText(await openPdf(fixture("scanned.pdf"), nodeAssets))).rejects.toMatchObject({ code: "unreadable", message: expect.stringContaining("No text found") });
  });
  it("reports a password-protected pdf", async () => {
    await expect(openPdf(fixture("encrypted.pdf"), nodeAssets)).rejects.toMatchObject({ code: "unsupported", message: expect.stringContaining("password-protected") });
  });
});
