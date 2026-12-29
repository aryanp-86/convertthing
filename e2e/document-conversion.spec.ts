import { readFileSync } from "node:fs";
import { addFiles, bytesOf, convertAndDownload, expect, fixture, openApp, payload, pick, row, rows, sniff, status, test, unzip } from "./helpers";

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const HINDI_LINES = readFileSync(fixture("hindi-lines.txt"), "utf8").split("\n").filter(Boolean).map((l) => l.normalize("NFC"));

async function convertTo(page: import("@playwright/test").Page, target: string) {
  await pick(page, "Convert all files to", target);
  return convertAndDownload(page);
}

test.describe("pdf to images", () => {
  test("zips every page as png", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.pdf");
    const download = await convertTo(page, "png");
    expect(download.suggestedFilename()).toBe("sample.zip");
    const files = await unzip(download);
    expect(Object.keys(files).sort()).toEqual(["page-001.png", "page-002.png", "page-003.png"]);
    for (const bytes of Object.values(files)) expect(sniff(bytes)).toBe("png");
    await expect(row(page, "sample.pdf")).toContainText("3 pages");
  });

  for (const target of ["jpg", "webp"]) {
    test(`makes real ${target} pages`, async ({ page }) => {
      await openApp(page);
      await addFiles(page, "sample.pdf");
      const files = await unzip(await convertTo(page, target));
      expect(Object.keys(files).sort()).toEqual([`page-001.${target}`, `page-002.${target}`, `page-003.${target}`]);
      for (const bytes of Object.values(files)) expect(sniff(bytes)).toBe(target);
    });
  }

  test("zips each pdf's pages in its own folder", async ({ page }) => {
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles([payload("sample.pdf"), payload("sample.pdf", "second.pdf")]);
    await expect(rows(page)).toHaveCount(2);
    const download = await convertTo(page, "png");
    expect(download.suggestedFilename()).toBe("converted-files.zip");
    expect(Object.keys(await unzip(download)).sort()).toEqual([
      "sample/page-001.png",
      "sample/page-002.png",
      "sample/page-003.png",
      "second/page-001.png",
      "second/page-002.png",
      "second/page-003.png",
    ]);
  });
});

test.describe("pdf to text formats", () => {
  test("makes a docx and says it kept only the text", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.pdf");
    const files = await unzip(await convertTo(page, "docx"));
    expect(Object.keys(files)).toContain("word/document.xml");
    await expect(row(page, "sample.pdf")).toContainText("text only");
  });

  test("makes a txt with every page's text", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.pdf");
    const download = await convertTo(page, "txt");
    expect(download.suggestedFilename()).toBe("sample.txt");
    const text = decode(await bytesOf(download));
    expect(text).toContain("Sample document");
    expect(text).toContain("Page 3");
  });

  test("restores Hindi letter order from a pdfmake pdf", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "hindi-pdfmake.pdf");
    const lines = decode(await bytesOf(await convertTo(page, "txt"))).normalize("NFC").split("\n");
    expect(HINDI_LINES.filter((l) => lines.includes(l)).length).toBeGreaterThanOrEqual(42);
  });

  test("says when characters were lost", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "hindi-chromium.pdf");
    await convertTo(page, "txt");
    await expect(row(page, "hindi-chromium.pdf")).toContainText("some characters lost");
  });
});

test.describe("documents to pdf and other formats", () => {
  test("makes a pdf with Devanagari fonts from a docx", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.docx");
    const download = await convertTo(page, "pdf");
    expect(download.suggestedFilename()).toBe("sample.pdf");
    const bytes = await bytesOf(download);
    expect(decode(bytes.subarray(0, 5))).toBe("%PDF-");
    expect(new TextDecoder("latin1").decode(bytes)).toContain("NotoSansDevanagari");
  });

  test("makes a safe html from a docx", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.docx");
    const html = decode(await bytesOf(await convertTo(page, "html")));
    expect(html).toContain("<h1>Sample document</h1>");
    expect(html).toContain("Content-Security-Policy");
    expect(html).toContain("हिन्दी में क्षमा");
  });

  test("makes a docx from markdown", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.md");
    const files = await unzip(await convertTo(page, "docx"));
    expect(Object.keys(files)).toContain("word/document.xml");
  });

  test("drops scripts and remote images when making markdown from html", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.html");
    const md = decode(await bytesOf(await convertTo(page, "md")));
    expect(md).toContain("# Sample html");
    expect(md).not.toContain("alert(1)");
    expect(md).not.toContain("example.com/x.png");
  });

  test("makes a pdf from a text file", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "notes.txt");
    const download = await convertTo(page, "pdf");
    expect(download.suggestedFilename()).toBe("notes.pdf");
    expect(sniff(await bytesOf(download))).toBe("pdf");
  });
});

test.describe("batches and labels", () => {
  test("offers the targets both documents share and dedupes names", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.pdf", "sample.docx");
    await page.getByRole("combobox", { name: "Convert all files to" }).click();
    await expect(page.getByRole("option")).toHaveText(["pdf", "docx", "html", "md", "txt"]);
    await page.getByRole("option", { name: "md", exact: true }).click();
    const files = await unzip(await convertAndDownload(page));
    expect(Object.keys(files).sort()).toEqual(["sample (2).md", "sample.md"]);
  });

  test("identifies a pdf by its bytes when the extension lies", async ({ page }) => {
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles(payload("sample.pdf", "report.txt"));
    await expect(row(page, "report.txt").locator(".ext-tag")).toHaveText("pdf");
  });
});

test.describe("errors", () => {
  test("reports a password-protected pdf", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "encrypted.pdf");
    await pick(page, "Convert all files to", "txt");
    await page.getByRole("button", { name: /^Convert \d+ files?$/ }).click();
    await expect(status(page)).toContainText("This PDF is password-protected");
  });

  test("reports a scanned pdf", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "scanned.pdf");
    await pick(page, "Convert all files to", "txt");
    await page.getByRole("button", { name: /^Convert \d+ files?$/ }).click();
    await expect(status(page)).toContainText("No text found. The PDF may be scanned.");
  });

  test("rejects a broken docx at intake", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "broken.docx");
    await expect(row(page, "broken.docx")).toContainText("Not a readable document");
    await expect(page.getByRole("button", { name: /^Convert \d+ files?$/ })).toBeDisabled();
  });

  test("recovers after the document engine fails", async ({ page }) => {
    let broken = true;
    await page.route(/turbopack-worker/, (route) => {
      if (!broken) return route.continue();
      return route.fulfill({
        contentType: "text/javascript",
        body: 'self.onmessage = (e) => self.postMessage({ type: "error", id: e.data.id, code: "failed", message: "The document engine crashed. Try again.", fatal: true });',
      });
    });
    await openApp(page);
    await addFiles(page, "sample.pdf");
    await pick(page, "Convert all files to", "png");
    await page.getByRole("button", { name: /^Convert \d+ files?$/ }).click();
    await expect(status(page)).toContainText("The document engine crashed. Try again.");
    broken = false;
    const download = await convertAndDownload(page);
    expect(download.suggestedFilename()).toBe("sample.zip");
  });
});

test.describe("auto download with a failure", () => {
  test("does not download on its own when one file fails", async ({ page }) => {
    let downloads = 0;
    page.on("download", () => (downloads += 1));
    await openApp(page);
    await addFiles(page, "sample.pdf", "encrypted.pdf");
    await pick(page, "Convert all files to", "txt");
    await page.getByRole("button", { name: /^Convert \d+ files?$/ }).click();
    await expect(status(page)).toContainText("Your download is ready");
    await page.waitForTimeout(1000);
    expect(downloads).toBe(0);
    const manual = page.waitForEvent("download");
    await page.getByRole("button", { name: /^Download( zip)?$/ }).click();
    await manual;
  });
});
