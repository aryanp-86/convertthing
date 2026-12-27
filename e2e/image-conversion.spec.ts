import {
  addFiles,
  bytesOf,
  convertAndDownload,
  expect,
  openApp,
  payload,
  pick,
  row,
  rows,
  sniff,
  SIZE,
  status,
  test,
  unzip,
} from "./helpers";

const FROM_PNG = ["jpg", "webp", "avif", "gif", "bmp", "tiff", "ico", "pdf"];
const TO_PNG = ["jpg", "webp", "gif", "bmp"];

test.describe("image conversion", () => {
  for (const to of FROM_PNG) {
    test(`converts png to ${to} and downloads it`, async ({ page }) => {
      await openApp(page);
      await addFiles(page, "sample.png");
      await pick(page, "Convert all files to", to);
      const download = await convertAndDownload(page);
      expect(download.suggestedFilename()).toBe(`sample.${to}`);
      expect(sniff(await bytesOf(download))).toBe(to);
      await expect(row(page, "sample.png")).toContainText(SIZE);
    });
  }

  for (const from of TO_PNG) {
    test(`converts ${from} to png`, async ({ page }) => {
      await openApp(page);
      await addFiles(page, `sample.${from}`);
      await pick(page, "Convert all files to", "png");
      const download = await convertAndDownload(page);
      expect(download.suggestedFilename()).toBe("sample.png");
      expect(sniff(await bytesOf(download))).toBe("png");
    });
  }

  test("identifies a file by its bytes when the extension lies", async ({ page }) => {
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles(payload("sample.png", "photo.jpg"));
    await expect(row(page, "photo.jpg")).toBeVisible();
    await expect(row(page, "photo.jpg").locator(".ext-tag")).toHaveText("png");
    await pick(page, "Convert all files to", "webp");
    const download = await convertAndDownload(page);
    expect(download.suggestedFilename()).toBe("photo.webp");
    expect(sniff(await bytesOf(download))).toBe("webp");
  });

  test("reports the result and enables the download", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "bmp");
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(status(page)).toContainText("Done. 1 converted. Your download is ready.");
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled();
  });

  test("zips several images converted to one format", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png", "sample.jpg", "sample.webp");
    await expect(page.getByText("3 images", { exact: true })).toBeVisible();
    await pick(page, "Convert all files to", "gif");
    const download = await convertAndDownload(page, "Download zip");
    expect(download.suggestedFilename()).toBe("converted-files.zip");
    const files = await unzip(download);
    expect(Object.keys(files).sort()).toEqual(["sample (2).gif", "sample (3).gif", "sample.gif"]);
    for (const bytes of Object.values(files)) expect(sniff(bytes)).toBe("gif");
  });

  test("zips images with different names under their own names", async ({ page }) => {
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles([payload("sample.png", "a.png"), payload("sample.jpg", "b.jpg")]);
    await expect(rows(page)).toHaveCount(2);
    await pick(page, "Convert all files to", "webp");
    const files = await unzip(await convertAndDownload(page, "Download zip"));
    expect(Object.keys(files).sort()).toEqual(["a.webp", "b.webp"]);
    for (const bytes of Object.values(files)) expect(sniff(bytes)).toBe("webp");
  });

  test("skips files already in the chosen format", async ({ page }) => {
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles([payload("sample.png", "a.png"), payload("sample.jpg", "b.jpg")]);
    await expect(rows(page)).toHaveCount(2);
    await pick(page, "Convert all files to", "png");
    await expect(row(page, "a.png")).toContainText("already png");
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(status(page)).toContainText("Done. 1 converted, 1 skipped. Your download is ready.");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download zip", exact: true }).click();
    const files = await unzip(await download);
    expect(Object.keys(files).sort()).toEqual(["a.png", "b.png"]);
    for (const bytes of Object.values(files)) expect(sniff(bytes)).toBe("png");
  });

  test("does not offer the source format as a target", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await page.getByRole("combobox", { name: "Convert all files to" }).click();
    await expect(page.getByRole("option", { name: "png", exact: true })).toHaveCount(0);
  });

  test("traces a png into a vector svg", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "svg (traced)");
    const download = await convertAndDownload(page);
    expect(download.suggestedFilename()).toBe("sample.svg");
    const svg = new TextDecoder().decode(await bytesOf(download));
    expect(svg).toMatch(/^<svg width="48" height="32" viewBox="0 0 48 32"/);
    expect(svg).toContain("<path");
    expect(svg).not.toContain("<image");
  });

  test("embeds a jpg inside an svg", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.jpg");
    await pick(page, "Convert all files to", "svg (embedded)");
    const download = await convertAndDownload(page);
    expect(download.suggestedFilename()).toBe("sample.svg");
    expect(new TextDecoder().decode(await bytesOf(download))).toContain('xlink:href="data:image/jpeg;base64,');
  });

  test("zips both svg styles of one image under separate names", async ({ page }) => {
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles([payload("sample.png", "a.png"), payload("sample.png", "b.png")]);
    await expect(rows(page)).toHaveCount(2);
    await pick(page, "Convert all files to", "svg (embedded)");
    const files = await unzip(await convertAndDownload(page, "Download zip"));
    expect(Object.keys(files).sort()).toEqual(["a.svg", "b.svg"]);
  });

  test("offers no embedded svg for an svg source", async ({ page }) => {
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles({
      name: "logo.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="red"/></svg>'),
    });
    await expect(rows(page)).toHaveCount(1);
    await page.getByRole("combobox", { name: "Convert all files to" }).click();
    await expect(page.getByRole("option", { name: /^svg/ })).toHaveCount(0);
    await expect(page.getByRole("option", { name: "png", exact: true })).toHaveCount(1);
  });

  test("resets the result when another file is added", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "webp");
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(status(page)).toContainText("Your download is ready");
    await addFiles(page, "sample.jpg");
    await expect(page.getByRole("button", { name: "Convert", exact: true })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Download", exact: true })).toHaveCount(0);
    const download = await convertAndDownload(page, "Download zip");
    const files = await unzip(download);
    expect(Object.keys(files)).toHaveLength(2);
  });

  test("resets the result when the format changes", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "webp");
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(status(page)).toContainText("Your download is ready");
    await pick(page, "Convert all files to", "bmp");
    await expect(page.getByRole("button", { name: "Convert", exact: true })).toBeEnabled();
    const download = await convertAndDownload(page);
    expect(sniff(await bytesOf(download))).toBe("bmp");
  });
});
