// @vitest-environment node
import { describe, expect, it } from "vitest";
import { fixture } from "./test-support";
import { readZipDirectory } from "./zip";

const docx = fixture("sample.docx");

describe("readZipDirectory", () => {
  it("lists the docx parts from the whole file", () => {
    const names = readZipDirectory(docx, docx.length)!.map((e) => e.name);
    expect(names).toContain("[Content_Types].xml");
    expect(names).toContain("word/document.xml");
  });

  it("gives the same answer from a tail that covers only the central directory", () => {
    const full = readZipDirectory(docx, docx.length)!;
    const eocd = docx.length - 22;
    const dirSize = new DataView(docx.buffer, docx.byteOffset).getUint32(eocd + 12, true);
    const tail = docx.subarray(docx.length - 22 - dirSize);
    expect(readZipDirectory(tail, docx.length)).toEqual(full);
  });

  it("returns null when the tail does not reach the central directory", () => {
    expect(readZipDirectory(docx.subarray(docx.length - 40), docx.length)).toBeNull();
  });

  it("returns null for a non-zip", () => {
    expect(readZipDirectory(new Uint8Array(200).fill(7), 200)).toBeNull();
  });

  it("returns null for ZIP64 markers", () => {
    const tail = new Uint8Array(22);
    const view = new DataView(tail.buffer);
    view.setUint32(0, 0x06054b50, true);
    view.setUint16(10, 0xffff, true);
    view.setUint32(12, 0xffffffff, true);
    view.setUint32(16, 0xffffffff, true);
    expect(readZipDirectory(tail, 22)).toBeNull();
  });
});
