import { readFileSync } from "node:fs";
import { addFiles, bytesOf, convertAndDownload, expect, fixture, openApp, payload, pick, row, status, test, unzip } from "./helpers";

const decode = (bytes: Uint8Array) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
const source = (name: string) => new Uint8Array(readFileSync(fixture(name)));
const sheetthing = () => import("sheetthing");

async function convertTo(page: import("@playwright/test").Page, target: string) {
  await pick(page, "Convert all files to", target);
  return convertAndDownload(page);
}

test.describe("spreadsheet to csv", () => {
  test("zips one csv per visible sheet and skips hidden and empty ones", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "multi.xlsx");
    const download = await convertTo(page, "csv");
    expect(download.suggestedFilename()).toBe("multi.zip");
    const files = await unzip(download);
    expect(Object.keys(files).sort()).toEqual(["multi/People.csv", "multi/Sales.csv"]);
    expect(Array.from(files["multi/Sales.csv"].subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const sales = decode(files["multi/Sales.csv"]).replace(/^\uFEFF/, "").split("\n");
    expect(sales[0]).toBe("Item,Qty,Price,Shipped,Date");
    expect(sales[1]).toBe("Chai,3,4.5,TRUE,2026-12-28");
    expect(sales[2]).toBe("'=SUM(B2:B3),12,0.3,FALSE,2026-12-29T14:45:00");
    expect(sales[3]).toBe("'+91 98765,-3,#DIV/0!,,");
    const people = decode(files["multi/People.csv"]);
    expect(people).toContain("राम,दिल्ली,'-cmd|' /C calc'!A0");
    expect(people).toContain("Asha,Pune,'@SUM(1)");
    await expect(row(page, "multi.xlsx")).toContainText("1 hidden sheet skipped, 1 empty sheet skipped");
  });

  test("downloads a single csv for a one-sheet workbook", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "real_excel-fixture.xlsx");
    const download = await convertTo(page, "csv");
    expect(download.suggestedFilename()).toBe("real_excel-fixture.csv");
    const lines = decode(await bytesOf(download)).replace(/^\uFEFF/, "").split("\n");
    expect(lines[0]).toBe('Text,"Hello, Excel!",Plain text,,Date only,2026-12-28,,Category,Value');
    expect(lines[1]).toBe("Whole number,42,Integer,,Date + time,2026-12-28T14:45:00,,Alpha,12");
    expect(lines[2]).toBe("Decimal,3.14159,Decimal number,,Time only,10:30:00,,Beta,19");
    expect(lines[5]).toContain("Division error,#DIV/0!");
  });

  test("skips the hidden sheet of a workbook with a chart sheet", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "excel_format_test.xlsx");
    const download = await convertTo(page, "csv");
    expect(download.suggestedFilename()).toBe("excel_format_test.csv");
    await expect(row(page, "excel_format_test.xlsx")).toContainText("1 hidden sheet skipped");
  });
});

test.describe("spreadsheet formats", () => {
  test("converts xlsx to ods keeping every value", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "real_excel-fixture.xlsx");
    const download = await convertTo(page, "ods");
    expect(download.suggestedFilename()).toBe("real_excel-fixture.ods");
    const { readOds, readXlsx } = await sheetthing();
    expect(readOds(await bytesOf(download))).toEqual(readXlsx(source("real_excel-fixture.xlsx")));
  });

  test("converts ods to xlsx keeping every value", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "real_excel-fixture-ods.ods");
    const download = await convertTo(page, "xlsx");
    expect(download.suggestedFilename()).toBe("real_excel-fixture-ods.xlsx");
    const { readOds, readXlsx } = await sheetthing();
    expect(readXlsx(await bytesOf(download))).toEqual(readOds(source("real_excel-fixture-ods.ods")));
  });

  test("keeps hidden sheets when writing xlsx to ods", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "multi.xlsx");
    const { readOds, readXlsx } = await sheetthing();
    const download = await convertTo(page, "ods");
    expect(readOds(await bytesOf(download))).toEqual(readXlsx(source("multi.xlsx")));
  });

  test("converts to json with headers", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "multi.xlsx");
    const files = await unzip(await convertTo(page, "json"));
    expect(Object.keys(files).sort()).toEqual(["multi/People.json", "multi/Sales.json"]);
    expect(JSON.parse(decode(files["multi/Sales.json"]))).toEqual([
      { Item: "Chai", Qty: 3, Price: 4.5, Shipped: true, Date: "2026-12-28" },
      { Item: "=SUM(B2:B3)", Qty: 12, Price: 0.3, Shipped: false, Date: "2026-12-29T14:45:00" },
      { Item: "+91 98765", Qty: -3, Price: "#DIV/0!", Shipped: null, Date: null },
    ]);
  });

  test("converts to yaml", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "multi.xlsx");
    const files = await unzip(await convertTo(page, "yaml"));
    expect(Object.keys(files).sort()).toEqual(["multi/People.yaml", "multi/Sales.yaml"]);
    const people = decode(files["multi/People.yaml"]);
    expect(people).toContain("- Name: राम\n  City: दिल्ली");
    expect(people).toContain("Name: Asha");
  });

  test("makes a pdf", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "real_excel-fixture.xlsx");
    const download = await convertTo(page, "pdf");
    expect(download.suggestedFilename()).toBe("real_excel-fixture.pdf");
    expect(decode(await bytesOf(download)).startsWith("%PDF-")).toBe(true);
  });

  test("makes a pdf with Hindi sheets and a page break", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "multi.xlsx");
    const download = await convertTo(page, "pdf");
    expect(decode(await bytesOf(download)).startsWith("%PDF-")).toBe(true);
    await expect(row(page, "multi.xlsx")).toContainText("1 hidden sheet skipped, 1 empty sheet skipped");
  });

  test("makes an html table", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "real_excel-fixture.xlsx");
    const html = decode(await bytesOf(await convertTo(page, "html")));
    expect(html).toContain("<table");
    expect(html).toContain("Hello, Excel!");
    expect(html).toContain("2026-12-28 14:45:00");
  });

  test("makes a docx", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "real_excel-fixture.xlsx");
    const download = await convertTo(page, "docx");
    expect(download.suggestedFilename()).toBe("real_excel-fixture.docx");
    const files = await unzip(download);
    expect(decode(files["word/document.xml"])).toContain("Hello, Excel!");
  });

  test("refuses a sheet that is too big for a document", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "tall.xlsx");
    await pick(page, "Convert all files to", "pdf");
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(status(page)).toContainText("Too big for PDF (over 5,000 rows or 30 columns in a sheet). Try CSV or XLSX.");
  });

  test("still converts the big sheet to csv", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "tall.xlsx");
    const text = decode(await bytesOf(await convertTo(page, "csv")));
    expect(text.trimEnd().split("\n")).toHaveLength(5001);
  });
});

test.describe("csv to spreadsheet", () => {
  test("types numbers when writing xlsx", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.csv");
    const download = await convertTo(page, "xlsx");
    expect(download.suggestedFilename()).toBe("sample.xlsx");
    const { readXlsx } = await sheetthing();
    expect(readXlsx(await bytesOf(download)).sheets).toEqual([
      { name: "sample", hidden: false, merges: [], rows: [["id", "name", "city"], [1, "Asha", "Pune"], [2, "राम", "Delhi"]] },
    ]);
  });

  test("writes ods too and offers four targets", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.csv");
    await page.getByRole("combobox", { name: "Convert all files to" }).click();
    await expect(page.getByRole("option")).toHaveText(["json", "yaml", "xlsx", "ods"]);
    await page.getByRole("option", { name: "ods", exact: true }).click();
    const download = await convertAndDownload(page);
    const { readOds } = await sheetthing();
    expect(readOds(await bytesOf(download)).sheets[0].rows[1]).toEqual([1, "Asha", "Pune"]);
  });
});

test.describe("intake and errors", () => {
  test("offers every other format for an xlsx", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "real_excel-fixture.xlsx");
    await expect(row(page, "real_excel-fixture.xlsx").locator(".ext-tag")).toHaveText("xlsx");
    await page.getByRole("combobox", { name: "Convert all files to" }).click();
    await expect(page.getByRole("option")).toHaveText(["csv", "ods", "json", "yaml", "pdf", "html", "docx"]);
  });

  test("identifies an ods by its bytes when the extension lies", async ({ page }) => {
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles(payload("real_excel-fixture-ods.ods", "book.dat"));
    await expect(row(page, "book.dat").locator(".ext-tag")).toHaveText("ods");
  });

  test("rejects a text file renamed to xlsx", async ({ page }) => {
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles(payload("notes.txt", "not-a-sheet.xlsx"));
    await expect(row(page, "not-a-sheet.xlsx")).toContainText("Not a readable spreadsheet");
    await expect(page.getByRole("button", { name: "Convert", exact: true })).toBeDisabled();
  });

  test("keeps xls as coming soon", async ({ page }) => {
    const cfb = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles({ name: "legacy.xls", mimeType: "application/vnd.ms-excel", buffer: cfb });
    await expect(row(page, "legacy.xls")).toContainText("Coming soon");
    await expect(page.getByRole("button", { name: "Convert", exact: true })).toBeDisabled();
  });

  test("reports a password-protected xlsx", async ({ page }) => {
    const marker = [..."EncryptedPackage"].flatMap((c) => [c.charCodeAt(0), 0]);
    const buffer = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0, ...marker]);
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles({ name: "secret.xlsx", mimeType: "application/octet-stream", buffer });
    await pick(page, "Convert all files to", "csv");
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(status(page)).toContainText("This spreadsheet is password protected");
  });

  test("recovers after the spreadsheet engine fails", async ({ page }) => {
    let broken = true;
    await page.route(/turbopack-worker/, (route) => {
      if (!broken) return route.continue();
      return route.fulfill({
        contentType: "text/javascript",
        body: 'self.onmessage = (e) => self.postMessage({ type: "error", id: e.data.id, code: "failed", message: "The spreadsheet engine crashed. Try again.", fatal: true });',
      });
    });
    await openApp(page);
    await addFiles(page, "real_excel-fixture.xlsx");
    await pick(page, "Convert all files to", "csv");
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(status(page)).toContainText("The spreadsheet engine crashed. Try again.");
    broken = false;
    const download = await convertAndDownload(page);
    expect(download.suggestedFilename()).toBe("real_excel-fixture.csv");
  });
});
