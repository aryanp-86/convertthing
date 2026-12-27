// @vitest-environment node
import { describe, expect, it } from "vitest";
import { sharedDocTargets } from "./document-plan";

describe("sharedDocTargets", () => {
  it("offers every pdf target for a pdf", () => {
    expect(sharedDocTargets([{ source: "pdf" }])).toEqual(["docx", "html", "md", "txt", "png", "jpg", "webp"]);
  });
  it("keeps only targets both sources reach", () => {
    expect(sharedDocTargets([{ source: "pdf" }, { source: "docx" }])).toEqual(["pdf", "docx", "html", "md", "txt"]);
  });
  it("covers the sources' own formats for md and txt", () => {
    expect(sharedDocTargets([{ source: "md" }, { source: "txt" }])).toEqual(["pdf", "docx", "html", "md", "txt"]);
  });
  it("drops the shared source format", () => {
    expect(sharedDocTargets([{ source: "docx" }, { source: "docx" }])).toEqual(["pdf", "html", "md", "txt"]);
  });
  it("offers nothing for no files", () => {
    expect(sharedDocTargets([])).toEqual([]);
  });
});
