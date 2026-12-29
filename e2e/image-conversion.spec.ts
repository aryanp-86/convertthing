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
    await page.getByRole("button", { name: /^Convert \d+ files?$/ }).click();
    await expect(status(page)).toContainText("Done. 1 converted. Your download is ready.");
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled({ timeout: 5000 });
  });

  test("zips several images converted to one format", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png", "sample.jpg", "sample.webp");
    await expect(page.getByRole("button", { name: /^Convert \d+ files?$/ })).toContainText("3 files");
    await pick(page, "Convert all files to", "gif");
    const download = await convertAndDownload(page);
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
    const files = await unzip(await convertAndDownload(page));
    expect(Object.keys(files).sort()).toEqual(["a.webp", "b.webp"]);
    for (const bytes of Object.values(files)) expect(sniff(bytes)).toBe("webp");
  });

  test("skips files already in the chosen format", async ({ page }) => {
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles([payload("sample.png", "a.png"), payload("sample.jpg", "b.jpg")]);
    await expect(rows(page)).toHaveCount(2);
    await pick(page, "Convert all files to", "png");
    await expect(row(page, "a.png")).toContainText("already png");
    const download = await convertAndDownload(page);
    await expect(status(page)).toContainText("Done. 1 converted, 1 skipped. Your download is ready.");
    const files = await unzip(download);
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
    const files = await unzip(await convertAndDownload(page));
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
    await page.getByRole("button", { name: /^Convert \d+ files?$/ }).click();
    await expect(status(page)).toContainText("Your download is ready");
    await addFiles(page, "sample.jpg");
    await expect(page.getByRole("button", { name: /^Convert \d+ files?$/ })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Download", exact: true })).toHaveCount(0);
    const download = await convertAndDownload(page);
    const files = await unzip(download);
    expect(Object.keys(files)).toHaveLength(2);
  });

  test("resets the result when the format changes", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "webp");
    await page.getByRole("button", { name: /^Convert \d+ files?$/ }).click();
    await expect(status(page)).toContainText("Your download is ready");
    await pick(page, "Convert all files to", "bmp");
    await expect(page.getByRole("button", { name: /^Convert \d+ files?$/ })).toBeEnabled();
    const download = await convertAndDownload(page);
    expect(sniff(await bytesOf(download))).toBe("bmp");
  });
});

test.describe("auto download", () => {
  const convertButton = (page: import("@playwright/test").Page) => page.getByRole("button", { name: /^Convert \d+ files?$/ });

  test("downloads on convert, shows Downloaded for 3 seconds, then Download", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "bmp");
    const download = await convertAndDownload(page);
    expect(sniff(await bytesOf(download))).toBe("bmp");
    const downloaded = page.getByRole("button", { name: "Downloaded", exact: true });
    await expect(downloaded).toBeDisabled();
    const again = page.getByRole("button", { name: "Download", exact: true });
    await expect(again).toBeEnabled({ timeout: 5000 });
  });

  test("a manual click downloads again and shows Downloaded", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "bmp");
    await convertAndDownload(page);
    const again = page.getByRole("button", { name: "Download", exact: true });
    await expect(again).toBeEnabled({ timeout: 5000 });
    const second = page.waitForEvent("download");
    await again.click();
    expect(sniff(await bytesOf(await second))).toBe("bmp");
    await expect(page.getByRole("button", { name: "Downloaded", exact: true })).toBeDisabled();
  });

  test("changing the format ends the Downloaded state", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "bmp");
    await convertAndDownload(page);
    await expect(page.getByRole("button", { name: "Downloaded", exact: true })).toBeDisabled();
    await pick(page, "Convert all files to", "gif");
    await expect(convertButton(page)).toBeEnabled();
  });
});

test.describe("quality", () => {
  const quality = (page: import("@playwright/test").Page) => page.getByRole("combobox", { name: "Quality" });
  const slider = (page: import("@playwright/test").Page) => page.getByRole("slider", { name: "Custom quality" });

  test("is hidden for a png target and for a mixed list", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.jpg");
    await pick(page, "Convert all files to", "png");
    await expect(quality(page)).toHaveCount(0);
    await pick(page, "Convert all files to", "webp");
    await expect(quality(page)).toBeVisible();
    await addFiles(page, "sample.md");
    await expect(quality(page)).toHaveCount(0);
  });

  test("shows the default for each lossy target", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "jpg");
    await expect(quality(page)).toHaveText(/^90%/);
    await pick(page, "Convert all files to", "webp");
    await expect(quality(page)).toHaveText("85%");
    await pick(page, "Convert all files to", "avif");
    await expect(quality(page)).toHaveText("50%");
  });

  const dialog = (page: import("@playwright/test").Page) => page.getByRole("dialog", { name: "Custom quality" });
  const chooseCustom = async (page: import("@playwright/test").Page) => {
    await quality(page).click();
    await page.getByRole("option", { name: "Custom", exact: true }).click();
  };

  test("custom opens a popup with a slider that sets the value", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "jpg");
    await expect(dialog(page)).toBeHidden();
    await chooseCustom(page);
    await expect(dialog(page)).toBeVisible();
    await expect(slider(page)).toHaveValue("90");
    await slider(page).fill("33");
    await expect(slider(page)).toHaveValue("33");
    await expect(dialog(page).locator("output")).toHaveText(/^33%/);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
    await expect(quality(page)).toHaveText(/^33%/);
    await expect(quality(page)).toBeFocused();
    await chooseCustom(page);
    await expect(dialog(page)).toBeVisible();
    const download = await convertAndDownload(page);
    expect(sniff(await bytesOf(download))).toBe("jpg");
  });

  test("clicking outside closes the custom popup", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "jpg");
    await chooseCustom(page);
    await expect(dialog(page)).toBeVisible();
    await page.getByRole("heading", { level: 1 }).click();
    await expect(dialog(page)).toBeHidden();
  });

  test("a lower quality gives a smaller jpg", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "jpg");
    await pick(page, "Quality", /^50%/);
    const low = (await bytesOf(await convertAndDownload(page))).length;
    await pick(page, "Quality", /^95%/);
    const high = (await bytesOf(await convertAndDownload(page))).length;
    expect(low).toBeLessThan(high);
  });

  test("remembers the choice per format across a reload", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "jpg");
    await pick(page, "Quality", /^60%/);
    await page.reload();
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "jpg");
    await expect(quality(page)).toHaveText(/^60%/);
    await pick(page, "Convert all files to", "webp");
    await expect(quality(page)).toHaveText("85%");
  });

  const WITH_SIZE = /^\d+% \(\d[\d.,]* (kB|MB|bytes)\)$/;
  const PRESETS = ["50%", "60%", "70%", "80%", "85%", "90%", "95%"];
  const presetOptions = (page: import("@playwright/test").Page) =>
    page.getByRole("listbox", { name: "Quality" }).getByRole("option");

  test("shows the output size on every preset for a single png to jpg", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "jpg");
    await quality(page).click();
    const options = presetOptions(page);
    await expect(options).toHaveCount(8);
    for (let i = 0; i < PRESETS.length; i++) await expect(options.nth(i)).toHaveText(WITH_SIZE);
    await expect(options.nth(7)).toHaveText("Custom");
  });

  test("shows no sizes for webp", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "webp");
    await quality(page).click();
    await expect(presetOptions(page)).toHaveText([...PRESETS, "Custom"]);
  });

  test("shows no sizes for two files", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png", "sample.webp");
    await pick(page, "Convert all files to", "jpg");
    await quality(page).click();
    await expect(presetOptions(page)).toHaveText([...PRESETS, "Custom"]);
  });

  test("shows the size next to the custom slider value and on the trigger", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "jpg");
    await quality(page).click();
    await page.getByRole("option", { name: "Custom", exact: true }).click();
    await slider(page).fill("72");
    await expect(dialog(page).locator("output")).toHaveText(WITH_SIZE);
    await expect(quality(page)).toHaveText(WITH_SIZE);
  });

  test("slider commits to the trigger shortly after input and resets a finished run", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await pick(page, "Convert all files to", "jpg");
    await chooseCustom(page);
    await slider(page).fill("55");
    await expect(dialog(page).locator("output")).toContainText(/^55%/);
    await expect(quality(page)).toHaveText(/^55%/);
    await convertAndDownload(page);
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled({ timeout: 5000 });
    await chooseCustom(page);
    await expect(dialog(page)).toBeVisible();
    await slider(page).fill("56");
    await expect(page.getByRole("button", { name: "Convert 1 file", exact: true })).toBeEnabled();
    await expect(quality(page)).toHaveText(/^56%/);
  });

  test.describe("on a desktop screen", () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test("the popup sits above the quality trigger with its arrow on the trigger", async ({ page }) => {
      await openApp(page);
      await addFiles(page, "sample.png");
      await pick(page, "Convert all files to", "jpg");
      await chooseCustom(page);
      await expect(dialog(page)).toBeVisible();
      const popup = (await dialog(page).boundingBox())!;
      const trigger = (await quality(page).boundingBox())!;
      const arrow = (await page.locator(".quality-popup__arrow").boundingBox())!;
      expect(popup.y + popup.height).toBeLessThanOrEqual(trigger.y);
      expect(Math.abs(arrow.x + arrow.width / 2 - (trigger.x + trigger.width / 2))).toBeLessThanOrEqual(2);
    });

    test("the popup keeps its width while the slider and sizes change", async ({ page }) => {
      await openApp(page);
      await addFiles(page, "sample.png");
      await pick(page, "Convert all files to", "jpg");
      await chooseCustom(page);
      await expect(dialog(page)).toBeVisible();
      const widths = [(await dialog(page).boundingBox())!.width];
      for (const value of ["20", "55", "90"]) {
        await slider(page).fill(value);
        await page.waitForTimeout(100);
        widths.push((await dialog(page).boundingBox())!.width);
      }
      await expect(dialog(page).locator("[data-pending]")).toHaveCount(0);
      widths.push((await dialog(page).boundingBox())!.width);
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
    });

    test("the footer has no count and keeps its controls on one row", async ({ page }) => {
      await openApp(page);
      await addFiles(page, "sample.png", "sample.jpg", "sample.webp");
      await pick(page, "Convert all files to", "jpg");
      await expect(page.locator(".panel__count")).toHaveCount(0);
      const button = page.getByRole("button", { name: "Convert 3 files", exact: true });
      await expect(button).toBeVisible();
      const middle = (box: { y: number; height: number } | null) => box!.y + box!.height / 2;
      const middles = [
        middle(await quality(page).boundingBox()),
        middle(await page.getByRole("combobox", { name: "Convert all files to" }).boundingBox()),
        middle(await button.boundingBox()),
      ];
      expect(Math.max(...middles) - Math.min(...middles)).toBeLessThanOrEqual(2);
    });

    test("trigger labels are not clipped", async ({ page }) => {
      await openApp(page);
      await addFiles(page, "sample.webp");
      const clipped = (trigger: import("@playwright/test").Locator) =>
        trigger.locator("> span").evaluate((el) => el.scrollHeight > el.clientHeight);
      const target = page.getByRole("combobox", { name: "Convert all files to" });
      await pick(page, "Convert all files to", "png");
      expect(await clipped(target)).toBe(false);
      await pick(page, "Convert all files to", "jpg");
      expect(await clipped(target)).toBe(false);
      await expect(quality(page)).toBeVisible();
      expect(await clipped(quality(page))).toBe(false);
    });
  });

  test.describe("on a phone screen", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("Downloaded stays on one line", async ({ page }) => {
      await openApp(page);
      await addFiles(page, "sample.png");
      await pick(page, "Convert all files to", "bmp");
      await convertAndDownload(page);
      const done = page.locator(".btn__done");
      await expect(done).toBeVisible();
      const { height, lineHeight } = await done.evaluate((el) => {
        const style = getComputedStyle(el);
        return { height: el.getBoundingClientRect().height, lineHeight: parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2 };
      });
      expect(height).toBeLessThan(lineHeight * 1.6);
    });
  });
});
