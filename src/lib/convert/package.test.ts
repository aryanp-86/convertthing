// @vitest-environment node
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildDownload, dedupe, outputBytes, outputName, safeName, zipLevel } from "./package";

describe("outputName", () => {
  it("replaces or appends the extension", () => {
    expect(outputName("photo.png", "jpg")).toBe("photo.jpg");
    expect(outputName("my.photo.PNG", "webp")).toBe("my.photo.webp");
    expect(outputName("noext", "jpg")).toBe("noext.jpg");
    expect(outputName(".hidden", "png")).toBe("hidden.png");
    expect(outputName("..\\..\\Startup\\evil.png", "jpg")).toBe("_.._Startup_evil.jpg");
    expect(outputName("logo.png", "svg")).toBe("logo.svg");
    expect(outputName("logo.png", "svg-embed")).toBe("logo.svg");
  });
});

describe("dedupe", () => {
  it("numbers repeats case-insensitively", () => {
    expect(dedupe(["a.jpg", "A.JPG", "b.jpg", "a.jpg"])).toEqual(["a.jpg", "A (2).JPG", "b.jpg", "a (3).jpg"]);
  });
  it("never reuses a name that a later original already holds", () => {
    expect(dedupe(["a.jpg", "a.jpg", "a (2).jpg"])).toEqual(["a.jpg", "a (3).jpg", "a (2).jpg"]);
  });
  it("keeps incrementing until the name is free", () => {
    expect(dedupe(["a.jpg", "a.jpg", "a.jpg", "a (2).jpg", "a (3).jpg"])).toEqual(["a.jpg", "a (4).jpg", "a (5).jpg", "a (2).jpg", "a (3).jpg"]);
  });
  it("handles names without an extension", () => {
    expect(dedupe(["x", "x", "X"])).toEqual(["x", "x (2)", "X (3)"]);
  });
  it("yields unique names case-insensitively", () => {
    const out = dedupe(["A.png", "a.PNG", "a (2).png", "A (2).PNG", "a.png"]);
    expect(new Set(out.map((n) => n.toLowerCase())).size).toBe(out.length);
  });
});

describe("safeName", () => {
  it("leaves ordinary names alone", () => expect(safeName("Holiday photo (1).jpg")).toBe("Holiday photo (1).jpg"));
  it("neutralises path traversal", () => {
    expect(safeName("..\\..\\Startup\\evil.jpg")).toBe("_.._Startup_evil.jpg");
    expect(safeName("a/b.png")).toBe("a_b.png");
    expect(safeName("c:\\x*?\"<>|.png")).toBe("c__x______.png");
  });
  it("prefixes Windows reserved names", () => {
    expect(safeName("CON.jpg")).toBe("_CON.jpg");
    expect(safeName("nul")).toBe("_nul");
    expect(safeName("com1.tar.gz")).toBe("_com1.tar.gz");
    expect(safeName("LPT9.png")).toBe("_LPT9.png");
    expect(safeName("console.png")).toBe("console.png");
  });
  it("strips bidi controls", () => {
    expect(safeName("photo\u202Egpj.exe")).toBe("photogpj.exe");
    expect(safeName("a\u200Eb\u2066c\u2069.png")).toBe("abc.png");
  });
  it("replaces control characters", () => expect(safeName("a\u0000b\u001fc\u0085d.png")).toBe("a_b_c_d.png"));
  it("trims dots and spaces", () => {
    expect(safeName("...")).toBe("file");
    expect(safeName("  .hidden.png  ")).toBe("hidden.png");
    expect(safeName("name. .")).toBe("name");
    expect(safeName("")).toBe("file");
  });
  it("truncates to 200 UTF-8 bytes and keeps the extension", () => {
    const out = safeName(`${"a".repeat(400)}.jpg`);
    expect(new TextEncoder().encode(out).length).toBeLessThanOrEqual(200);
    expect(out.endsWith(".jpg")).toBe(true);
  });
  it("never splits a surrogate pair at the boundary", () => {
    for (const pad of [190, 191, 192, 193, 194, 195, 196]) {
      const out = safeName(`${"a".repeat(pad)}\u{1F600}\u{1F600}.png`);
      expect(new TextEncoder().encode(out).length).toBeLessThanOrEqual(200);
      expect(out).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
    }
  });
});

describe("zipLevel", () => {
  it("stores compressed formats and deflates the rest", () => {
    for (const f of ["png", "jpg", "webp", "avif", "gif", "ico", "pdf", "mp4", "mov", "mkv", "webm", "ogg", "mp3", "aac", "m4a", "flac"]) expect(zipLevel(f)).toBe(0);
    for (const f of ["bmp", "tiff", "wav"]) expect(zipLevel(f)).toBe(6);
  });
});

describe("buildDownload", () => {
  it("returns a single file as is", async () => {
    const blob = new Blob(["x"]);
    const out = await buildDownload([{ name: "a.jpg", blob, format: "jpg" }]);
    expect(out.filename).toBe("a.jpg");
    expect(out.blob).toBe(blob);
  });

  it("zips several files with unique names", async () => {
    const out = await buildDownload([
      { name: "a.jpg", blob: new Blob(["one"]), format: "jpg" },
      { name: "a.jpg", blob: new Blob(["two"]), format: "jpg" },
      { name: "b.bmp", blob: new Blob(["three"]), format: "bmp" },
    ]);
    expect(out.filename).toBe("converted-files.zip");
    const files = unzipSync(new Uint8Array(await out.blob.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual(["a (2).jpg", "a.jpg", "b.bmp"]);
    expect(new TextDecoder().decode(files["b.bmp"])).toBe("three");
  });

  it("keeps prototype-like names as real zip entries", async () => {
    const names = ["__proto__", "constructor", "toString"];
    const out = await buildDownload(names.map((name, i) => ({ name, blob: new Blob([`body-${i}`]), format: "png" })));
    const files = unzipSync(new Uint8Array(await out.blob.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual([...names].sort());
    names.forEach((name, i) => expect(new TextDecoder().decode(files[name])).toBe(`body-${i}`));
  });

  it("round-trips stored and deflated entries byte for byte", async () => {
    const random = new Uint8Array(70_000).map((_, i) => (i * 2654435761) >>> 24);
    const text = new TextEncoder().encode("wav ".repeat(50_000));
    const out = await buildDownload([
      { name: "a.png", blob: new Blob([random]), format: "png" },
      { name: "b.wav", blob: new Blob([text]), format: "wav" },
      { name: "empty.bmp", blob: new Blob([]), format: "bmp" },
    ]);
    const files = unzipSync(new Uint8Array(await out.blob.arrayBuffer()));
    expect(Array.from(files["a.png"])).toEqual(Array.from(random));
    expect(Array.from(files["b.wav"])).toEqual(Array.from(text));
    expect(files["empty.bmp"].length).toBe(0);
  });
});

describe("page outputs", () => {
  const pages = (n: number) => Array.from({ length: n }, (_, i) => new Blob([`p${i + 1}`]));
  const unzip = async (blob: Blob) => unzipSync(new Uint8Array(await blob.arrayBuffer()));

  it("sums the bytes of every page", () => {
    expect(outputBytes({ name: "a", format: "png", pages: pages(3) })).toBe(6);
    expect(outputBytes({ name: "a.png", format: "png", blob: new Blob(["abc"]) })).toBe(3);
  });

  it("returns a lone page as a file", async () => {
    const [page] = pages(1);
    const out = await buildDownload([{ name: "report", format: "png", pages: [page] }]);
    expect(out.filename).toBe("report.png");
    expect(out.blob).toBe(page);
  });

  it("zips the pages of one output under the stem", async () => {
    const out = await buildDownload([{ name: "report", format: "png", pages: pages(3) }]);
    expect(out.filename).toBe("report.zip");
    expect(Object.keys(await unzip(out.blob)).sort()).toEqual(["page-001.png", "page-002.png", "page-003.png"]);
  });

  it("pads page numbers to the page count", async () => {
    const out = await buildDownload([{ name: "big", format: "jpg", pages: pages(1000) }]);
    const names = Object.keys(await unzip(out.blob));
    expect(names).toContain("page-0001.jpg");
    expect(names).toContain("page-1000.jpg");
  });

  it("puts each pages output in its own folder and dedupes folder names", async () => {
    const out = await buildDownload([
      { name: "sample", format: "png", pages: pages(2) },
      { name: "Sample", format: "png", pages: pages(1) },
      { name: "notes.txt", format: "txt", blob: new Blob(["n"]) },
    ]);
    expect(out.filename).toBe("converted-files.zip");
    expect(Object.keys(await unzip(out.blob)).sort()).toEqual(["Sample (2)/page-001.png", "notes.txt", "sample/page-001.png", "sample/page-002.png"]);
  });

  it("stores docx entries without compressing", () => {
    expect(zipLevel("docx")).toBe(0);
  });
});

describe("files outputs", () => {
  const files = (...names: string[]) => names.map((name, i) => ({ name, blob: new Blob([`f${i}`]) }));
  const unzip = async (blob: Blob) => unzipSync(new Uint8Array(await blob.arrayBuffer()));

  it("sums the bytes of every file", () => {
    expect(outputBytes({ name: "book", format: "csv", files: files("a.csv", "b.csv") })).toBe(4);
  });

  it("puts a lone files output in a folder inside a zip named after it", async () => {
    const out = await buildDownload([{ name: "multi", format: "csv", files: files("One.csv", "Two.csv") }]);
    expect(out.filename).toBe("multi.zip");
    expect(Object.keys(await unzip(out.blob)).sort()).toEqual(["multi/One.csv", "multi/Two.csv"]);
  });

  it("dedupes sheet names case-insensitively and sanitizes them", async () => {
    const out = await buildDownload([{ name: "book", format: "csv", files: files("Data.csv", "data.CSV", "a/b.csv", "..\\x.csv") }]);
    expect(Object.keys(await unzip(out.blob)).sort()).toEqual(["book/Data.csv", "book/_x.csv", "book/a_b.csv", "book/data (2).CSV"]);
  });

  it("keeps folders apart in a multi-output download", async () => {
    const out = await buildDownload([
      { name: "book", format: "csv", files: files("A.csv") },
      { name: "Book", format: "json", files: files("A.json") },
      { name: "note.txt", format: "txt", blob: new Blob(["n"]) },
    ]);
    expect(out.filename).toBe("converted-files.zip");
    expect(Object.keys(await unzip(out.blob)).sort()).toEqual(["Book (2)/A.json", "book/A.csv", "note.txt"]);
  });
});
