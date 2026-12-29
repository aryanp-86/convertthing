import { addFiles, expect, openApp, pick, test } from "./helpers";

const MESSAGE = "Gon dropped that one. Try again, or copy the trace ID for a bug report";

async function fail(page: import("@playwright/test").Page) {
  await openApp(page);
  await addFiles(page, "encrypted.pdf");
  await pick(page, "Convert all files to", "txt");
  await page.getByRole("button", { name: /^Convert( \d+ files?)?$/ }).click();
}

test.describe("failure notice on a wide screen", () => {
  test("shows a bubble without a trace ID, and Close hides it", async ({ page }) => {
    await fail(page);
    const note = page.locator(".bubble--alert");
    await expect(note).toBeVisible();
    await expect(note).toContainText(MESSAGE);
    await expect(note).not.toContainText("Trace ID");
    await expect(page.locator(".toast")).toBeHidden();
    await note.getByRole("button", { name: "Close" }).click();
    await expect(note).toHaveCount(0);
  });

  test("stays until the user interacts elsewhere", async ({ page }) => {
    await page.clock.install();
    await fail(page);
    const note = page.locator(".bubble--alert");
    await expect(note).toBeVisible();
    await page.clock.runFor(30_000);
    await expect(note).toBeVisible();
    await note.click({ position: { x: 5, y: 5 } });
    await expect(note).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(note).toHaveCount(0);
  });

  test("shows again after a second failure", async ({ page }) => {
    await fail(page);
    const note = page.locator(".bubble--alert");
    await expect(note).toBeVisible();
    await note.getByRole("button", { name: "Close" }).click();
    await expect(note).toHaveCount(0);
    await page.getByRole("button", { name: /^Convert \d+ files?$/ }).click();
    await expect(note).toBeVisible();
  });

  test("clears when files are added", async ({ page }) => {
    await fail(page);
    await expect(page.locator(".bubble--alert")).toBeVisible();
    await addFiles(page, "sample.png");
    await expect(page.locator(".bubble--alert")).toHaveCount(0);
  });
});

test.describe("failure notice on a narrow screen", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("shows a toast pinned to the top of the viewport, and Close hides it", async ({ page }) => {
    await fail(page);
    const toast = page.locator(".toast");
    await expect(toast).toBeVisible();
    await expect(toast).toContainText(MESSAGE);
    await expect(toast).not.toContainText("Trace ID");
    await expect(page.locator(".bubble--alert")).toBeHidden();
    const box = (await toast.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeLessThan(40);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const after = (await toast.boundingBox())!;
    expect(after.y).toBeCloseTo(box.y, 0);
    await toast.getByRole("button", { name: "Close" }).click();
    await expect(toast).toHaveCount(0);
  });

  test("stays until the user interacts elsewhere", async ({ page }) => {
    await page.clock.install();
    await fail(page);
    const toast = page.locator(".toast");
    await expect(toast).toBeVisible();
    await page.clock.runFor(30_000);
    await expect(toast).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(toast).toHaveCount(0);
  });
});
