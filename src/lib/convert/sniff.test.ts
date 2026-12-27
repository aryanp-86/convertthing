// @vitest-environment node
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import { ImageMagick, initializeImageMagick, MagickColors, MagickFormat } from "@imagemagick/magick-wasm";
import { sniffData, sniffDocument, sniffImage } from "./sniff";
import { fixture } from "./test-support";
import { readZipDirectory } from "./zip";

const require = createRequire(import.meta.url);
const enc = (s: string) => new TextEncoder().encode(s);

function ftyp(major: string, compatible: string[]): Uint8Array {
  const size = 16 + compatible.length * 4;
  const b = new Uint8Array(size + 8);
  b.set([0, 0, 0, size], 0);
  b.set(enc("ftyp"), 4);
  b.set(enc(major), 8);
  compatible.forEach((c, i) => b.set(enc(c), 16 + i * 4));
  return b;
}

beforeAll(async () => {
  await initializeImageMagick(readFileSync(require.resolve("@imagemagick/magick-wasm/magick.wasm")));
}, 60_000);

describe("sniffImage", () => {
  const formats = [
    ["png", MagickFormat.Png],
    ["jpg", MagickFormat.Jpeg],
    ["gif", MagickFormat.Gif],
    ["webp", MagickFormat.WebP],
    ["bmp", MagickFormat.Bmp],
    ["tiff", MagickFormat.Tiff],
    ["ico", MagickFormat.Ico],
    ["avif", MagickFormat.Avif],
  ] as const;
  for (const [name, format] of formats) {
    it(`detects ${name}`, () => {
      const bytes = ImageMagick.read(MagickColors.Red, 12, 12, (i) => i.write(format, (d) => d.slice()));
      expect(sniffImage(bytes)).toBe(name);
    });
  }

  it("detects big-endian tiff", () => expect(sniffImage(new Uint8Array([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8]))).toBe("tiff"));
  it("detects jxl codestream and container", () => {
    expect(sniffImage(new Uint8Array([0xff, 0x0a, 1, 2]))).toBe("jxl");
    expect(sniffImage(new Uint8Array([0, 0, 0, 0x0c, 0x4a, 0x58, 0x4c, 0x20, 0x0d, 0x0a, 0x87, 0x0a]))).toBe("jxl");
  });
  it("detects avif by major brand", () => expect(sniffImage(ftyp("avif", ["mif1"]))).toBe("avif"));
  it("detects avif by compatible brand under a mif1 major", () => expect(sniffImage(ftyp("mif1", ["miaf", "avif"]))).toBe("avif"));
  it("detects heic brands", () => {
    expect(sniffImage(ftyp("heic", ["mif1"]))).toBe("heic");
    expect(sniffImage(ftyp("mif1", ["heic"]))).toBe("heic");
    expect(sniffImage(ftyp("msf1", []))).toBe("heic");
  });
  it("ignores unrelated ISO-BMFF brands", () => expect(sniffImage(ftyp("isom", ["mp42"]))).toBeNull());

  it("detects svg with BOM, xml declaration, comment and doctype", () => {
    expect(sniffImage(enc('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe("svg");
    expect(sniffImage(enc('\ufeff<?xml version="1.0"?>\n<!-- c -->\n<!DOCTYPE svg PUBLIC "x" "y">\n<svg width="1"/>'))).toBe("svg");
    expect(sniffImage(enc("<html><svg></svg></html>"))).toBeNull();
  });

  it("rejects empty, truncated, random, text and pdf input", () => {
    expect(sniffImage(new Uint8Array())).toBeNull();
    expect(sniffImage(new Uint8Array([0x89, 0x50]))).toBeNull();
    expect(sniffImage(new Uint8Array([0x00]))).toBeNull();
    expect(sniffImage(new Uint8Array([7, 33, 99, 120, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]))).toBeNull();
    expect(sniffImage(enc("hello world, this is plain text"))).toBeNull();
    expect(sniffImage(enc("%PDF-1.7\n1 0 obj"))).toBeNull();
  });
});

describe("sniffDocument", () => {
  const sniff = (bytes: Uint8Array, ext = "", mime = "") => sniffDocument(bytes, ext, mime, readZipDirectory(bytes, bytes.length));
  const docx = fixture("sample.docx");

  it("detects a pdf, with or without leading junk", () => {
    expect(sniff(fixture("sample.pdf"), "pdf")).toBe("pdf");
    expect(sniff(new Uint8Array([...enc("junk\n"), ...enc("%PDF-1.7")]), "pdf")).toBe("pdf");
    expect(sniff(new Uint8Array([...new Uint8Array(1100), ...enc("%PDF-1.7")]), "pdf")).toBeNull();
  });
  it("detects a docx and refuses a plain zip", () => {
    expect(sniff(docx, "docx")).toBe("docx");
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new Uint8Array(30)]);
    expect(sniff(zip, "docx")).toBeNull();
  });
  it("detects text by extension", () => {
    expect(sniff(enc("hello"), "txt")).toBe("txt");
    expect(sniff(enc("# hi"), "md")).toBe("md");
    expect(sniff(enc("# hi"), "markdown")).toBe("md");
    expect(sniff(enc("<p>hi</p>"), "html")).toBe("html");
    expect(sniff(enc("<p>hi</p>"), "htm")).toBe("html");
  });
  it("detects text by mime when there is no extension", () => {
    expect(sniff(enc("hello"), "", "text/plain")).toBe("txt");
    expect(sniff(enc("hello"), "", "text/markdown")).toBe("md");
    expect(sniff(enc("hello"), "", "text/html; charset=utf-8")).toBe("html");
    expect(sniff(enc("hello"), "", "application/octet-stream")).toBeNull();
  });
  it("accepts a BOM and a multibyte character cut at the end", () => {
    expect(sniff(new Uint8Array([0xef, 0xbb, 0xbf, ...enc("hi")]), "txt")).toBe("txt");
    const cut = enc("नमस्ते").subarray(0, 8);
    expect(sniff(cut, "txt")).toBe("txt");
  });
  it("rejects NUL bytes and invalid UTF-8", () => {
    expect(sniff(new Uint8Array([104, 0, 105]), "txt")).toBeNull();
    expect(sniff(new Uint8Array([0xff, 0xfe, 0x41]), "txt")).toBeNull();
  });
  it("does not trust a pdf name on png bytes", () => {
    expect(sniff(fixture("sample.png"), "pdf")).toBeNull();
  });
});

describe("sniffData", () => {
  it("detects json, yaml and csv by extension", () => {
    expect(sniffData(enc("{}"), "json", "")).toBe("json");
    expect(sniffData(enc("a: 1"), "yaml", "")).toBe("yaml");
    expect(sniffData(enc("a: 1"), "YML", "")).toBe("yaml");
    expect(sniffData(enc("a,b"), "csv", "")).toBe("csv");
  });
  it("detects by mime when there is no extension", () => {
    expect(sniffData(enc("{}"), "", "application/json")).toBe("json");
    expect(sniffData(enc("a: 1"), "", "text/yaml")).toBe("yaml");
    expect(sniffData(enc("a,b"), "", "text/csv; charset=utf-8")).toBe("csv");
    expect(sniffData(enc("a,b"), "", "application/octet-stream")).toBeNull();
  });
  it("ignores other extensions and binary content", () => {
    expect(sniffData(enc("<a/>"), "xml", "")).toBeNull();
    expect(sniffData(enc("a\tb"), "tsv", "")).toBeNull();
    expect(sniffData(new Uint8Array([123, 0, 125]), "json", "")).toBeNull();
    expect(sniffData(new Uint8Array([0xff, 0xfe, 0x41]), "csv", "")).toBeNull();
  });
  it("accepts a BOM", () => {
    expect(sniffData(new Uint8Array([0xef, 0xbb, 0xbf, ...enc("a,b")]), "csv", "")).toBe("csv");
  });
});
