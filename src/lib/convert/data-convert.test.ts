// @vitest-environment node
import { describe, expect, it } from "vitest";
import { convertData } from "./data-convert";
import { sharedDataTargets } from "./data-plan";
import { ConvertError } from "./protocol";

const fail = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ConvertError);
    return error as ConvertError;
  }
  throw new Error("expected a ConvertError");
};

describe("json and yaml", () => {
  it("converts json to yaml", () => {
    expect(convertData('{"name":"a","tags":["x","y"],"n":1.5,"ok":true,"none":null}', "json", "yaml")).toBe(
      "name: a\ntags:\n  - x\n  - y\nn: 1.5\nok: true\nnone: null\n",
    );
  });
  it("converts yaml to json", () => {
    expect(JSON.parse(convertData("a: 1\nb:\n  - x\n  - {c: d}\n", "yaml", "json"))).toEqual({ a: 1, b: ["x", { c: "d" }] });
  });
  it("round-trips json through yaml", () => {
    const value = { s: "it's: \"tricky\"", n: [1, 2.5, -3], deep: { a: { b: [] } }, e: "", t: "true", d: "2020-01-01" };
    const yaml = convertData(JSON.stringify(value), "json", "yaml");
    expect(JSON.parse(convertData(yaml, "yaml", "json"))).toEqual(value);
  });
  it("does not wrap long lines in yaml", () => {
    const long = "word ".repeat(60).trim();
    expect(convertData(JSON.stringify({ long }), "json", "yaml")).toBe(`long: ${long}\n`);
  });
  it("pretty prints json with a trailing newline", () => {
    expect(convertData("a: 1", "yaml", "json")).toBe('{\n  "a": 1\n}\n');
  });
  it("resolves yaml anchors and merge keys", () => {
    const yaml = "base: &b {x: 1}\nuse:\n  <<: *b\n  y: 2\n";
    expect(JSON.parse(convertData(yaml, "yaml", "json"))).toEqual({ base: { x: 1 }, use: { x: 1, y: 2 } });
  });
  it("turns an empty yaml document into null", () => {
    expect(convertData("", "yaml", "json")).toBe("null\n");
  });
  it("rejects invalid json and yaml", () => {
    expect(fail(() => convertData("{a:", "json", "yaml")).message).toBe("Not valid JSON");
    expect(fail(() => convertData("a: [1, 2", "yaml", "json")).message).toBe("Not valid YAML");
    expect(fail(() => convertData("a: 1\n  b: 2\n", "yaml", "json")).code).toBe("unreadable");
  });
  it("rejects several yaml documents", () => {
    const error = fail(() => convertData("a: 1\n---\nb: 2\n", "yaml", "json"));
    expect(error.code).toBe("unsupported");
    expect(error.message).toBe("Multiple YAML documents aren't supported");
  });
  it("rejects a yaml alias bomb", () => {
    const names = "abcdefghi".split("");
    const lines = ['a: &a ["lol", "lol", "lol", "lol", "lol", "lol", "lol", "lol", "lol"]'];
    for (let i = 1; i < names.length; i++) lines.push(`${names[i]}: &${names[i]} [${Array(9).fill(`*${names[i - 1]}`).join(", ")}]`);
    expect(fail(() => convertData(lines.join("\n"), "yaml", "json")).code).toBe("unreadable");
  });
});

describe("to csv", () => {
  it("writes a list of records with the union of keys", () => {
    const json = '[{"a":1,"b":"x"},{"b":"y","c":true},{"a":null,"c":false}]';
    expect(convertData(json, "json", "csv")).toBe("a,b,c\n1,x,\n,y,true\n,,false\n");
  });
  it("quotes commas, quotes and newlines", () => {
    expect(convertData('[{"t":"a,b","u":"say \\"hi\\"","v":"l1\\nl2"}]', "json", "csv")).toBe('t,u,v\n"a,b","say ""hi""","l1\nl2"\n');
  });
  it("keeps non-ascii text", () => {
    expect(convertData('[{"नाम":"राम"}]', "json", "csv")).toBe("नाम\nराम\n");
  });
  it("writes yaml records too", () => {
    expect(convertData("- {a: 1}\n- {a: 2}\n", "yaml", "csv")).toBe("a\n1\n2\n");
  });
  it("refuses nested values", () => {
    for (const json of ['[{"a":{"b":1}}]', '[{"a":[1,2]}]', '[{"a":1},{"a":[]}]']) {
      const error = fail(() => convertData(json, "json", "csv"));
      expect(error.code).toBe("unsupported");
      expect(error.message).toBe("Nested data can't be written as CSV");
    }
  });
  it("refuses anything that is not a list of records", () => {
    for (const json of ['{"data":[{"a":1}]}', "[1,2]", "[[1,2]]", '"text"', "null"]) {
      expect(fail(() => convertData(json, "json", "csv")).message).toBe("CSV needs a list of records");
    }
  });
  it("refuses an empty list", () => {
    expect(fail(() => convertData("[]", "json", "csv")).code).toBe("unsupported");
  });
});

describe("from csv", () => {
  it("makes records of strings", () => {
    expect(JSON.parse(convertData("id,zip,ok\n1,007,true\n2,,false\n", "csv", "json"))).toEqual([
      { id: "1", zip: "007", ok: "true" },
      { id: "2", zip: "", ok: "false" },
    ]);
  });
  it("reads quoted fields, embedded newlines, crlf and a trailing blank line", () => {
    const csv = 'a,b\r\n"x, y","l1\nl2"\r\n"say ""hi""",z\r\n\r\n';
    expect(JSON.parse(convertData(csv, "csv", "json"))).toEqual([
      { a: "x, y", b: "l1\nl2" },
      { a: 'say "hi"', b: "z" },
    ]);
  });
  it("detects semicolon and tab delimiters", () => {
    expect(JSON.parse(convertData("a;b\n1;2\n", "csv", "json"))).toEqual([{ a: "1", b: "2" }]);
    expect(JSON.parse(convertData("a\tb\n1\t2\n", "csv", "json"))).toEqual([{ a: "1", b: "2" }]);
  });
  it("names empty and repeated headers", () => {
    expect(JSON.parse(convertData("a,a,,a\n1,2,3,4\n", "csv", "json"))).toEqual([{ a: "1", a_2: "2", column3: "3", a_3: "4" }]);
  });
  it("keeps cells in rows longer than the header and fills short rows", () => {
    expect(JSON.parse(convertData("a,b\n1\n1,2,3\n", "csv", "json"))).toEqual([
      { a: "1", b: "", column3: "" },
      { a: "1", b: "2", column3: "3" },
    ]);
  });
  it("gives an empty list for a header only file", () => {
    expect(convertData("a,b\n", "csv", "json")).toBe("[]\n");
  });
  it("writes yaml", () => {
    expect(convertData("a,b\n1,x y\n", "csv", "yaml")).toBe('- a: "1"\n  b: x y\n');
  });
  it("rejects an empty file and an unclosed quote", () => {
    expect(fail(() => convertData("", "csv", "json")).message).toBe("The CSV file is empty");
    expect(fail(() => convertData('a,b\n"x,2\n', "csv", "json")).message).toBe("Not valid CSV");
  });
  it("does not let a __proto__ header change the prototype", () => {
    const [row] = JSON.parse(convertData("__proto__,b\n1,2\n", "csv", "json"));
    expect(row.b).toBe("2");
    expect(({} as { b?: string }).b).toBeUndefined();
  });
  it("handles a large file", () => {
    const rows = Array.from({ length: 200_000 }, (_, i) => `${i},name${i}`);
    expect(JSON.parse(convertData(`id,name\n${rows.join("\n")}\n`, "csv", "json"))).toHaveLength(200_000);
  });
});

describe("csv round trip", () => {
  it("returns the same records", () => {
    const records = [{ a: "1", b: "x, y" }, { a: "", b: 'q"r' }];
    const csv = convertData(JSON.stringify(records), "json", "csv");
    expect(JSON.parse(convertData(csv, "csv", "json"))).toEqual(records);
  });
});

describe("sharedDataTargets", () => {
  it("offers the other two formats", () => {
    expect(sharedDataTargets([{ source: "json" }])).toEqual(["yaml", "csv"]);
    expect(sharedDataTargets([{ source: "csv" }])).toEqual(["json", "yaml", "xlsx", "ods"]);
  });
  it("keeps targets every source reaches", () => {
    expect(sharedDataTargets([{ source: "json" }, { source: "yaml" }])).toEqual(["json", "yaml", "csv"]);
    expect(sharedDataTargets([{ source: "json" }, { source: "csv" }])).toEqual(["json", "yaml", "csv"]);
  });
  it("drops the shared source format and offers nothing for no files", () => {
    expect(sharedDataTargets([{ source: "yaml" }, { source: "yaml" }])).toEqual(["json", "csv"]);
    expect(sharedDataTargets([])).toEqual([]);
  });
});
