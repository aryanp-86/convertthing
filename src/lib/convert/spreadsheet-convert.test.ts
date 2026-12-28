// @vitest-environment node
import { readOds, readXlsx, SheetError, writeOds, writeXlsx } from "sheetthing";
import type { Cell, Sheet } from "sheetthing";
import { describe, expect, it } from "vitest";
import { ConvertError } from "./protocol";
import { MAX_DOC_COLS, MAX_DOC_ROWS } from "./spreadsheet-plan";
import { convertSheetBytes, csvToWorkbook, mapSheetError, readWorkbook, selectSheets, sheetsToDoc, typeCsvCell, warningNote } from "./spreadsheet-convert";

const sheet = (name: string, rows: Cell[][], hidden = false): Sheet => ({ name, rows, merges: [], hidden });
const xlsx = (...sheets: Sheet[]) => writeXlsx({ sheets }).bytes;
const decode = (bytes: Uint8Array) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
const fail = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ConvertError);
    return error as ConvertError;
  }
  throw new Error("expected a ConvertError");
};

describe("csv output", () => {
  it("writes a BOM, pads rows and renders every cell type", () => {
    const bytes = xlsx(sheet("S", [["a", 1.5, true, false, { date: "2026-12-28" }, { date: "2026-12-28T14:45:00" }], ["x", { error: "#DIV/0!" }]]));
    const [file] = convertSheetBytes(bytes, "xlsx", "csv", "book").files;
    expect(file.name).toBe("S.csv");
    expect(file.mime).toBe("text/csv;charset=utf-8");
    expect(decode(file.bytes)).toBe("\uFEFFa,1.5,TRUE,FALSE,2026-12-28,2026-12-28T14:45:00\nx,#DIV/0!,,,,\n");
  });

  it("defuses formula-like strings but not numbers, booleans, dates or errors", () => {
    const row: Cell[] = ["=1+1", "+x", "-abc", "@x", "\tx", "\rx", "safe", -3, true, { date: "10:30:00" }, { error: "#N/A" }];
    const text = decode(convertSheetBytes(xlsx(sheet("S", [row])), "xlsx", "csv", "b").files[0].bytes);
    expect(text).toBe("\uFEFF'=1+1,'+x,'-abc,'@x,'\tx,\"'\rx\",safe,-3,TRUE,10:30:00,#N/A\n");
  });

  it("writes one file per selected sheet and quotes commas and newlines", () => {
    const bytes = xlsx(sheet("One", [["a,b", 'q"r', "l1\nl2"]]), sheet("Two", [["x"]]));
    const { files } = convertSheetBytes(bytes, "xlsx", "csv", "b");
    expect(files.map((f) => f.name)).toEqual(["One.csv", "Two.csv"]);
    expect(decode(files[0].bytes)).toBe('\uFEFF"a,b","q""r","l1\nl2"\n');
  });
});

describe("sheet selection", () => {
  const book = (...sheets: Sheet[]) => ({ sheets });

  it("skips hidden and empty sheets with notes", () => {
    const { sheets, notes } = selectSheets(book(sheet("A", [["x"]]), sheet("H", [["y"]], true), sheet("E1", []), sheet("E2", [[null, null]]), sheet("H2", [], true)));
    expect(sheets.map((s) => s.name)).toEqual(["A"]);
    expect(notes).toEqual(["2 hidden sheets skipped", "2 empty sheets skipped"]);
  });

  it("uses singular notes", () => {
    expect(selectSheets(book(sheet("A", [["x"]]), sheet("H", [["y"]], true), sheet("E", []))).notes).toEqual(["1 hidden sheet skipped", "1 empty sheet skipped"]);
  });

  it("explains when nothing is left", () => {
    expect(fail(() => selectSheets(book(sheet("H", [["x"]], true)))).message).toBe("Every sheet is hidden");
    expect(fail(() => selectSheets(book(sheet("E", [])))).message).toBe("The spreadsheet is empty");
    expect(fail(() => selectSheets(book(sheet("H", [], true), sheet("E", [])))).message).toBe("The spreadsheet is empty");
    expect(fail(() => selectSheets(book())).code).toBe("unsupported");
  });

  it("keeps hidden sheets for xlsx and ods targets", () => {
    const bytes = writeXlsx({ sheets: [sheet("A", [["x"]]), sheet("H", [["y"]], true)] }).bytes;
    const out = convertSheetBytes(bytes, "xlsx", "ods", "b");
    expect(readOds(out.files[0].bytes).sheets.map((s) => [s.name, s.hidden])).toEqual([["A", false], ["H", true]]);
  });
});

describe("json and yaml output", () => {
  const rows: Cell[][] = [
    ["Name", "Name", "", 2023, "Name"],
    ["Asha", 1, null, { date: "2026-12-28" }, { error: "#REF!" }],
    [null, null, null, null],
    ["Ram", true, "x", null, 2.5],
  ];

  it("uses the first row as unique headers and skips blank rows", () => {
    const text = decode(convertSheetBytes(xlsx(sheet("S", rows)), "xlsx", "json", "b").files[0].bytes);
    expect(text).toBe(
      `[\n  {\n    "Name": "Asha",\n    "Name_2": 1,\n    "column3": null,\n    "2023": "2026-12-28",\n    "Name_3": "#REF!"\n  },\n` +
        `  {\n    "Name": "Ram",\n    "Name_2": true,\n    "column3": "x",\n    "2023": null,\n    "Name_3": 2.5\n  }\n]\n`,
    );
    expect(JSON.parse(text)).toHaveLength(2);
  });

  it("matches JSON.stringify formatting", () => {
    const text = decode(convertSheetBytes(xlsx(sheet("S", [["a", "b"], [1, "x"]])), "xlsx", "json", "b").files[0].bytes);
    expect(text).toBe(JSON.stringify([{ a: 1, b: "x" }], null, 2) + "\n");
  });

  it("writes an empty list for a header-only sheet", () => {
    expect(decode(convertSheetBytes(xlsx(sheet("S", [["a", "b"]])), "xlsx", "json", "b").files[0].bytes)).toBe("[]\n");
    expect(decode(convertSheetBytes(xlsx(sheet("S", [["a", "b"]])), "xlsx", "yaml", "b").files[0].bytes)).toBe("[]\n");
  });

  it("writes yaml with ordered keys", () => {
    const text = decode(convertSheetBytes(xlsx(sheet("S", rows)), "xlsx", "yaml", "b").files[0].bytes);
    expect(text).toBe(
      '- Name: Asha\n  Name_2: 1\n  column3: null\n  "2023": 2026-12-28\n  Name_3: "#REF!"\n- Name: Ram\n  Name_2: true\n  column3: x\n  "2023": null\n  Name_3: 2.5\n',
    );
  });
});

describe("document output", () => {
  it("builds a heading and table per sheet with page breaks between", () => {
    const doc = sheetsToDoc([sheet("One", [["a", { date: "2026-12-28T14:45:00" }, null], ["b"]]), sheet("Two", [[true]])], "pdf");
    expect(doc.blocks.map((b) => b.type)).toEqual(["heading", "table", "pageBreak", "heading", "table"]);
    expect(doc.blocks[0]).toEqual({ type: "heading", level: 2, inlines: [{ text: "One" }] });
    expect(doc.blocks[1]).toEqual({ type: "table", rows: [[[{ text: "a" }], [{ text: "2026-12-28 14:45:00" }], []], [[{ text: "b" }], [], []]] });
    expect(doc.blocks[4]).toEqual({ type: "table", rows: [[[{ text: "TRUE" }]]] });
  });

  it("refuses sheets over the limits with the exact message", () => {
    const tall = sheet("T", Array.from({ length: MAX_DOC_ROWS + 1 }, () => ["x"]));
    const wide = sheet("W", [Array.from({ length: MAX_DOC_COLS + 1 }, () => "x")]);
    expect(fail(() => sheetsToDoc([tall], "pdf"))).toMatchObject({ code: "too_large", message: "Too big for PDF (over 5,000 rows or 30 columns in a sheet). Try CSV or XLSX." });
    expect(fail(() => sheetsToDoc([wide], "docx")).message).toBe("Too big for DOCX (over 5,000 rows or 30 columns in a sheet). Try CSV or XLSX.");
    expect(fail(() => sheetsToDoc([wide], "html")).message).toContain("HTML");
  });

  it("allows exactly the limits", () => {
    const edge = sheet("E", Array.from({ length: MAX_DOC_ROWS }, () => Array.from({ length: MAX_DOC_COLS }, () => "x")));
    expect(sheetsToDoc([edge], "pdf").blocks).toHaveLength(2);
  });

  it("returns a doc with notes from the conversion", () => {
    const out = convertSheetBytes(xlsx(sheet("A", [["x"]]), sheet("H", [["y"]], true)), "xlsx", "html", "b");
    expect(out.doc?.blocks).toHaveLength(2);
    expect(out.files).toEqual([]);
    expect(out.notes).toEqual(["1 hidden sheet skipped"]);
  });
});

describe("typeCsvCell", () => {
  it.each<[string, Cell]>([
    ["", null],
    ["TRUE", true],
    ["true", true],
    ["FALSE", false],
    ["false", false],
    ["True", "True"],
    ["42", 42],
    ["-3", -3],
    ["0", 0],
    ["0.5", 0.5],
    ["1e5", 100000],
    ["-1.25E-2", -0.0125],
    ["123456789012345", 123456789012345],
    ["007", "007"],
    ["1,000", "1,000"],
    ["+5", "+5"],
    ["0x1A", "0x1A"],
    [" 12", " 12"],
    ["12 ", "12 "],
    [".5", ".5"],
    ["5.", "5."],
    ["1234567890123456", "1234567890123456"],
    ["0.1234567890123456", "0.1234567890123456"],
    ["1e999", "1e999"],
    ["2026-12-28", { date: "2026-12-28" }],
    ["2026-12-28T14:45:00", { date: "2026-12-28T14:45:00" }],
    ["2026-12-28 14:45:00", { date: "2026-12-28T14:45:00" }],
    ["2026-12-28T14:45:00.250", { date: "2026-12-28T14:45:00.250" }],
    ["14:45:00", { date: "14:45:00" }],
    ["2023-02-30", "2023-02-30"],
    ["2024-02-29", { date: "2024-02-29" }],
    ["2023-13-01", "2023-13-01"],
    ["25:00:00", "25:00:00"],
    ["12:60:00", "12:60:00"],
    ["2026-12-28T24:00:00", "2026-12-28T24:00:00"],
    ["2026-12-28T14:45:00Z", "2026-12-28T14:45:00Z"],
    ["2026-12-28T14:45:00+05:30", "2026-12-28T14:45:00+05:30"],
    ["1850-01-01", "1850-01-01"],
    ["hello", "hello"],
  ])("types %j", (text, expected) => expect(typeCsvCell(text)).toEqual(expected));
});

describe("csv to workbook", () => {
  it("makes one sheet named after the file with every row as data", () => {
    const book = csvToWorkbook("id,name\n1,Asha\n\n2,\n", "people");
    expect(book.sheets).toEqual([{ name: "people", rows: [["id", "name"], [1, "Asha"], [2, null]], merges: [], hidden: false }]);
  });

  it("rejects bad quotes and empty files", () => {
    expect(fail(() => csvToWorkbook('a,"b\n', "x"))).toMatchObject({ code: "unreadable", message: "Not valid CSV" });
    expect(fail(() => csvToWorkbook("\n\n", "x"))).toMatchObject({ code: "unreadable", message: "The CSV file is empty" });
  });

  it("converts to xlsx and ods with typed cells", () => {
    const text = "\uFEFFid,price,when,ok,zip\n1,2.5,2026-12-28,TRUE,007\n";
    const encoded = new TextEncoder().encode(text);
    for (const to of ["xlsx", "ods"] as const) {
      const out = convertSheetBytes(encoded, "csv", to, "data");
      expect(out.files[0].name).toBe(`data.${to}`);
      const book = (to === "xlsx" ? readXlsx : readOds)(out.files[0].bytes);
      expect(book.sheets[0]).toMatchObject({ name: "data", rows: [["id", "price", "when", "ok", "zip"], [1, 2.5, { date: "2026-12-28" }, true, "007"]] });
    }
  });

  it("rejects invalid utf-8", () => {
    expect(fail(() => convertSheetBytes(new Uint8Array([0xff, 0xfe, 0x41]), "csv", "xlsx", "x")).message).toBe("Not a readable data file");
  });
});

describe("errors and warnings", () => {
  it("maps SheetError codes", () => {
    expect(mapSheetError(new SheetError("too_large", "big"))).toMatchObject({ code: "too_large", message: "big" });
    expect(mapSheetError(new SheetError("encrypted", "pw"))).toMatchObject({ code: "unsupported", message: "pw" });
    expect(mapSheetError(new SheetError("unsupported", "no"))).toMatchObject({ code: "unsupported", message: "no" });
    expect(mapSheetError(new SheetError("unreadable", "bad"))).toMatchObject({ code: "unreadable", message: "bad" });
    const other = new Error("x");
    expect(mapSheetError(other)).toBe(other);
  });

  it("keeps the technical detail of a damaged file", () => {
    const bytes = xlsx(sheet("S", [["x"]]));
    const error = fail(() => readWorkbook(bytes.subarray(0, bytes.length - 10), "xlsx"));
    expect(error).toMatchObject({ code: "unreadable", message: "This spreadsheet is damaged and can't be read" });
    expect(error.detail).toBeTruthy();
  });

  it("caps the detail at 200 characters and leaves it off when absent", () => {
    expect((mapSheetError(new SheetError("unreadable", "m", "x".repeat(300))) as ConvertError).detail).toBe("x".repeat(200));
    const plain = mapSheetError(new SheetError("unsupported", "m")) as ConvertError;
    expect(plain.detail).toBeUndefined();
    expect("detail" in plain).toBe(false);
  });

  it("maps reader errors during conversion", () => {
    expect(fail(() => convertSheetBytes(new TextEncoder().encode("hello"), "xlsx", "csv", "x")).code).toBe("unreadable");
    const cfb = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
    expect(fail(() => convertSheetBytes(cfb, "xlsx", "csv", "x"))).toMatchObject({ code: "unsupported", message: "Old .xls files aren't supported. Save it as .xlsx and try again" });
    const encrypted = new Uint8Array([...cfb, ...[..."EncryptedPackage"].flatMap((c) => [c.charCodeAt(0), 0])]);
    expect(fail(() => convertSheetBytes(encrypted, "xlsx", "csv", "x"))).toMatchObject({ code: "unsupported", message: "This spreadsheet is password protected" });
  });

  it("formats writer warnings as one note", () => {
    expect(warningNote([])).toEqual([]);
    expect(warningNote(["one"])).toEqual(["one"]);
    expect(warningNote(["one", "two", "three"])).toEqual(["one and 2 more"]);
  });

  it("turns writer warnings into notes", () => {
    const long = "x".repeat(40);
    const out = convertSheetBytes(writeOds({ sheets: [sheet(long, [["x"]])] }).bytes, "ods", "xlsx", "b");
    expect(out.warnings).toEqual([`Sheet "${long}" was renamed to "${"x".repeat(31)}"`]);
    expect(out.notes).toEqual(out.warnings);
  });
});

describe("round trips", () => {
  it("converts xlsx to ods and back keeping values", () => {
    const book = { sheets: [sheet("S", [["a", 1, true, { date: "2026-12-28T14:45:00" }, { error: "#N/A" }], [null, "é"]])] };
    const ods = convertSheetBytes(writeXlsx(book).bytes, "xlsx", "ods", "b").files[0].bytes;
    expect(readOds(ods)).toEqual(book);
    expect(readXlsx(convertSheetBytes(ods, "ods", "xlsx", "b").files[0].bytes)).toEqual(book);
  });
});
