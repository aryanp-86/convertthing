// @vitest-environment node
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildDownload, dedupe, outputName, zipLevel } from "./package";

describe("outputName", () => {
  it("replaces or appends the extension", () => {
    expect(outputName("photo.png", "jpg")).toBe("photo.jpg");
    expect(outputName("my.photo.PNG", "webp")).toBe("my.photo.webp");
    expect(outputName("noext", "jpg")).toBe("noext.jpg");
    expect(outputName(".hidden", "png")).toBe(".hidden.png");
  });
});

describe("dedupe", () => {
  it("numbers repeats case-insensitively", () => {
    expect(dedupe(["a.jpg", "A.JPG", "b.jpg", "a.jpg"])).toEqual(["a.jpg", "A (2).JPG", "b.jpg", "a (3).jpg"]);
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
});
