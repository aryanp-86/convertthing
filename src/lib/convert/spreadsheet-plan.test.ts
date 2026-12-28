// @vitest-environment node
import { describe, expect, it } from "vitest";
import { sharedDataTargets } from "./data-plan";
import { SHEET_TARGETS, sharedSheetTargets } from "./spreadsheet-plan";

describe("sharedSheetTargets", () => {
  it("offers every other format for an xlsx", () => {
    expect(sharedSheetTargets([{ source: "xlsx" }])).toEqual(["csv", "ods", "json", "yaml", "pdf", "html", "docx"]);
    expect(SHEET_TARGETS.ods).toEqual(["csv", "xlsx", "json", "yaml", "pdf", "html", "docx"]);
  });
  it("offers each format for a mixed batch", () => {
    expect(sharedSheetTargets([{ source: "xlsx" }, { source: "ods" }])).toEqual(["csv", "xlsx", "ods", "json", "yaml", "pdf", "html", "docx"]);
  });
  it("drops the shared source format", () => {
    expect(sharedSheetTargets([{ source: "ods" }, { source: "ods" }])).not.toContain("ods");
  });
  it("offers nothing for no files", () => {
    expect(sharedSheetTargets([])).toEqual([]);
  });
});

describe("csv data targets", () => {
  it("adds xlsx and ods for csv", () => {
    expect(sharedDataTargets([{ source: "csv" }])).toEqual(["json", "yaml", "xlsx", "ods"]);
  });
  it("keeps xlsx and ods off when a json file is mixed in", () => {
    expect(sharedDataTargets([{ source: "csv" }, { source: "json" }])).toEqual(["json", "yaml", "csv"]);
  });
});
