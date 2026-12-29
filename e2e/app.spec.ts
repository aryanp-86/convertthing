import { readFileSync } from "node:fs";
import { addFiles, expect, SIZE, fixture, openApp, payload, row, rows, status, test } from "./helpers";

test.describe("front desk", () => {
  test("loads with the headline and an empty converter", async ({ page }) => {
    await openApp(page);
    await expect(page).toHaveTitle(/ConvertThing/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hand your file to the front desk.");
    await expect(page.getByText("Choose files", { exact: true })).toBeVisible();
    await expect(page.getByRole("list", { name: "Files on the converter" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Convert \d+ files?$/ })).toHaveCount(0);
  });

  test("sends the security headers", async ({ page }) => {
    const response = await page.goto("/");
    const headers = response!.headers();
    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    expect(headers["content-security-policy"]).not.toContain("'unsafe-eval'");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
  });

  test("toggles night mode and remembers it after a reload", async ({ page }) => {
    await openApp(page);
    const toggle = page.getByRole("switch", { name: "Night mode" });
    await toggle.click();
    await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
    await expect(toggle).toBeChecked();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
    await toggle.click();
    await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  });

  test("lists a picked file with its size and a format picker", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await expect(row(page, "sample.png")).toContainText(SIZE);
    await expect(page.getByRole("button", { name: /^Convert \d+ files?$/ })).toContainText("1 file");
    await expect(status(page)).toContainText("Gon put 1 image on the converter. Pick a format.");
    await expect(page.getByRole("combobox", { name: "Convert all files to" })).toHaveText("jpg");
    await expect(page.getByText("Add more files")).toBeVisible();
  });

  test("offers every image target except the source format", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    await page.getByRole("combobox", { name: "Convert all files to" }).click();
    const options = await page.getByRole("option").allTextContents();
    expect(options).toEqual(["jpg", "webp", "avif", "gif", "bmp", "tiff", "ico", "svg (traced)", "svg (embedded)", "pdf"]);
  });

  test("selects a format with the keyboard", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png");
    const select = page.getByRole("combobox", { name: "Convert all files to" });
    await select.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(select).toHaveText("webp");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect(select).toHaveAttribute("aria-expanded", "false");
    await expect(select).toHaveText("webp");
  });

  test("accepts files dropped on the page", async ({ page }) => {
    await openApp(page);
    const bytes = [...readFileSync(fixture("sample.png"))];
    await page.evaluate((data) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(data)], "dropped.png", { type: "image/png" }));
      window.dispatchEvent(new DragEvent("dragenter", { dataTransfer: transfer, bubbles: true, cancelable: true }));
      window.dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
    }, bytes);
    await expect(row(page, "dropped.png")).toBeVisible();
    await expect(status(page)).toContainText("Gon put 1 image on the converter");
  });

  test("removes a file, and returns to the empty state after the last one", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png", "sample.jpg");
    await page.getByRole("button", { name: "Remove sample.png" }).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(status(page)).toContainText("sample.png removed.");
    await page.getByRole("button", { name: "Remove sample.jpg" }).click();
    await expect(page.getByRole("list", { name: "Files on the converter" })).toHaveCount(0);
    await expect(page.getByText("Choose files", { exact: true })).toBeVisible();
  });

  test("marks a file with no converter as coming soon and disables Convert", async ({ page }) => {
    await openApp(page);
    await page.locator('input[type="file"]').setInputFiles(payload("notes.txt", "deck.pptx"));
    await expect(row(page, "deck.pptx")).toContainText("Coming soon");
    await expect(page.getByRole("button", { name: /^Convert \d+ files?$/ })).toBeDisabled();
  });

  test("rejects an image with unreadable bytes", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "broken.png");
    await expect(row(page, "broken.png")).toContainText("Not a readable image");
    await expect(page.getByText("Nothing to convert")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Convert \d+ files?$/ })).toBeDisabled();
    await expect(status(page)).toContainText("1 file couldn't be read.");
  });

  test("keeps a readable image convertible next to an unreadable one", async ({ page }) => {
    await openApp(page);
    await addFiles(page, "sample.png", "broken.png");
    await expect(row(page, "broken.png")).toContainText("Not a readable image");
    await expect(page.getByRole("button", { name: /^Convert \d+ files?$/ })).toBeEnabled();
  });
});
