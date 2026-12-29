import { addFiles, bytesOf, convertAndDownload, expect, openApp, payload, pick, row, rows, status, test, unzip } from "./helpers";

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

async function convertTo(page: import("@playwright/test").Page, target: string) {
  await pick(page, "Convert all files to", target);
  return convertAndDownload(page);
}

test.describe("data conversion", () => {
  test("converts json to yaml", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.json");
    const download = await convertTo(page, "yaml");
    expect(download.suggestedFilename()).toBe("sample.yaml");
    const text = decode(await bytesOf(download));
    expect(text).toContain("- id: 1\n  name: Asha");
    expect(text).toContain("name: राम");
  });

  test("converts json to csv", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.json");
    const download = await convertTo(page, "csv");
    expect(download.suggestedFilename()).toBe("sample.csv");
    expect(decode(await bytesOf(download))).toBe("id,name,city,active\n1,Asha,Pune,true\n2,राम,Delhi,false\n");
  });

  test("converts yaml to json", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.yaml");
    const download = await convertTo(page, "json");
    expect(download.suggestedFilename()).toBe("sample.json");
    expect(JSON.parse(decode(await bytesOf(download)))).toEqual([
      { id: 1, name: "Asha", city: "Pune" },
      { id: 2, name: "राम", city: "Delhi" },
    ]);
  });

  test("converts csv to json with string values", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.csv");
    const download = await convertTo(page, "json");
    expect(JSON.parse(decode(await bytesOf(download)))).toEqual([
      { id: "1", name: "Asha", city: "Pune" },
      { id: "2", name: "राम", city: "Delhi" },
    ]);
  });

  test("reads a .yml file and names the output .yaml", async ({ page }) => {
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles(payload("sample.yaml", "config.yml"));
    await expect(row(page, "config.yml").locator(".ext-tag")).toHaveText("yaml");
    const download = await convertTo(page, "json");
    expect(download.suggestedFilename()).toBe("config.json");
  });

  test("offers only the other two formats", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.json");
    await page.getByRole("combobox", { name: "Convert all files to" }).click();
    await expect(page.getByRole("option")).toHaveText(["yaml", "csv"]);
  });

  test("zips several data files", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.json", "sample.yaml");
    await expect(page.getByRole("button", { name: "Convert 2 files", exact: true })).toBeVisible();
    await pick(page, "Convert all files to", "csv");
    const download = await convertAndDownload(page);
    const files = await unzip(download);
    expect(Object.keys(files).sort()).toEqual(["sample (2).csv", "sample.csv"]);
  });

  test("says why nested json can't become csv", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "nested.json");
    await pick(page, "Convert all files to", "csv");
    await page.getByRole("button", { name: /^Convert \d+ files?$/ }).click();
    await expect(status(page)).toContainText("Nested data can't be written as CSV");
    await expect(row(page, "nested.json")).toContainText("Nested data can't be written as CSV");
  });

  test("says when the json is invalid", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "broken.json");
    await pick(page, "Convert all files to", "yaml");
    await page.getByRole("button", { name: /^Convert \d+ files?$/ }).click();
    await expect(row(page, "broken.json")).toContainText("Not valid JSON");
  });

  test("rejects a data file that is not text", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "binary.csv");
    await expect(row(page, "binary.csv")).toContainText("Not a readable data file");
    await expect(page.getByRole("button", { name: /^Convert \d+ files?$/ })).toBeDisabled();
  });

  test("keeps xml as coming soon", async ({ page }) => {
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles({ name: "feed.xml", mimeType: "text/xml", buffer: Buffer.from("<a/>") });
    await expect(rows(page)).toHaveCount(1);
    await expect(row(page, "feed.xml")).toContainText("Coming soon");
  });
});
