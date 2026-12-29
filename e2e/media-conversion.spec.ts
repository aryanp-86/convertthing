import { addFiles, bytesOf, convertAndDownload, expect, openApp, payload, pick, row, sniff, status, test, unzip } from "./helpers";

test.describe("audio conversion", () => {
  test("lists the audio targets for a wav file", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.wav");
    await expect(row(page, "sample.wav").locator(".ext-tag")).toHaveText("wav");
    await expect(page.getByRole("button", { name: "Convert 1 file", exact: true })).toBeVisible();
    await page.getByRole("combobox", { name: "Convert all files to" }).click();
    expect(await page.getByRole("option").allTextContents()).toEqual(["mp3", "ogg", "flac", "aac", "m4a"]);
  });

  for (const to of ["mp3", "flac", "ogg"] as const) {
    test(`converts wav to ${to}`, async ({ page }) => {
      await openApp(page);
      await addFiles(page, "sample.wav");
      await pick(page, "Convert all files to", to);
      const download = await convertAndDownload(page);
      expect(download.suggestedFilename()).toBe(`sample.${to}`);
      expect(sniff(await bytesOf(download))).toBe(to);
    });
  }

  test("converts wav to m4a", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.wav");
    await pick(page, "Convert all files to", "m4a");
    const download = await convertAndDownload(page);
    expect(download.suggestedFilename()).toBe("sample.m4a");
    expect(sniff(await bytesOf(download))).toBe("mp4");
  });
});

test.describe("video conversion", () => {
  test("lists the video targets a webm can produce", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.webm");
    await expect(row(page, "sample.webm").locator(".ext-tag")).toHaveText("webm");
    await expect(page.getByRole("button", { name: "Convert 1 file", exact: true })).toBeVisible();
    await page.getByRole("combobox", { name: "Convert all files to" }).click();
    const options = await page.getByRole("option").allTextContents();
    expect(options).toEqual(expect.arrayContaining(["mp4", "gif", "mp3"]));
    expect(options).not.toContain("webm");
  });

  test("converts webm to gif", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.webm");
    await pick(page, "Convert all files to", "gif");
    const download = await convertAndDownload(page);
    expect(download.suggestedFilename()).toBe("sample.gif");
    expect(sniff(await bytesOf(download))).toBe("gif");
  });

  test("extracts the audio track of a webm as mp3", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.webm");
    await pick(page, "Convert all files to", "mp3");
    const download = await convertAndDownload(page);
    expect(download.suggestedFilename()).toBe("sample.mp3");
    expect(sniff(await bytesOf(download))).toBe("mp3");
  });

  test("rejects a video file with unreadable bytes", async ({ page }) => {
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles({ name: "broken.mp4", mimeType: "video/mp4", buffer: Buffer.from("not a video") });
    await expect(row(page, "broken.mp4")).toContainText("Not a readable media file");
    await expect(page.getByRole("button", { name: /^Convert \d+ files?$/ })).toBeDisabled();
  });
});

test.describe("mixed batches", () => {
  test("converts an image and an audio file, each to its own format", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png", "sample.wav");
    await expect(page.getByRole("button", { name: /^Convert \d+ files?$/ })).toContainText("2 files");
    await expect(page.getByRole("combobox", { name: "Convert all files to" })).toHaveCount(0);
    await expect(status(page)).toContainText("Pick a format for each.");
    await pick(page, "Convert sample.png to", "webp");
    await pick(page, "Convert sample.wav to", "flac");
    const files = await unzip(await convertAndDownload(page));
    expect(Object.keys(files).sort()).toEqual(["sample.flac", "sample.webp"]);
    expect(sniff(files["sample.webp"])).toBe("webp");
    expect(sniff(files["sample.flac"])).toBe("flac");
  });

  test("converts supported files and leaves an unsupported one out of the run", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await page.locator('input[type="file"]').setInputFiles(payload("notes.txt", "deck.pptx"));
    await expect(row(page, "deck.pptx")).toContainText("Coming soon");
    await pick(page, "Convert sample.png to", "bmp");
    const download = await convertAndDownload(page);
    expect(download.suggestedFilename()).toBe("sample.bmp");
    expect(sniff(await bytesOf(download))).toBe("bmp");
  });
});
