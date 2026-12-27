// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cleanPageText, isVisualOrder, toLogical } from "./devanagari";
import { openPdf } from "./pdf-open";
import { readPdfLines } from "./pdf-text";
import { fixture, nodeAssets } from "./test-support";

const expected = readFileSync(path.join(__dirname, "../../../e2e/fixtures/hindi-lines.txt"), "utf8").split("\n").filter(Boolean).map((l) => l.normalize("NFC"));

async function extract(name: string) {
  const pdf = await openPdf(fixture(name), nodeAssets);
  const { pages, lost } = await readPdfLines(pdf);
  const lines = pages.flat().map((l) => l.text.trim()).filter(Boolean);
  const misses = expected.map((line, i) => ({ line, got: lines[i] })).filter((r) => r.got !== r.line);
  return { exact: expected.length - misses.length, misses: misses.map((m) => m.line), lost };
}

describe("hindi extraction", () => {
  it("restores logical order for pdfmake output", async () => {
    const r = await extract("hindi-pdfmake.pdf");
    expect(r.exact).toBeGreaterThanOrEqual(42);
    expect(r.misses.every((m) => m === "धर्मों")).toBe(true);
  });
  it("restores logical order for Quartz output", async () => {
    expect((await extract("hindi-quartz.pdf")).exact).toBeGreaterThanOrEqual(41);
  });
  it("flags lost characters in Chromium output", async () => {
    const r = await extract("hindi-chromium.pdf");
    expect(r.lost).toBe(true);
  });
});

describe("devanagari fixes", () => {
  it("leaves logical text unchanged", () => {
    for (const line of expected) {
      expect(isVisualOrder(line)).toBe(false);
      expect(cleanPageText(line)).toEqual({ text: line, lost: false });
    }
  });
  it("moves the i matra and reph back", () => {
    expect(toLogical("िहन्दी")).toBe("हिन्दी");
    expect(toLogical("कायर्")).toBe("कार्य");
    expect(toLogical("आिथर्क")).toBe("आर्थिक");
    expect(toLogical("कीितर्")).toBe("कीर्ति");
  });
  it("joins a stray space before a combining mark", () => {
    expect(cleanPageText("क ृ").text).toBe("कृ");
  });
});
