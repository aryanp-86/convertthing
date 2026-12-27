import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test as base, type Download, type Page } from "@playwright/test";
import { unzipSync } from "fflate";

export const fixture = (name: string) => path.join(__dirname, "fixtures", name);

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif", bmp: "image/bmp" };

export const payload = (source: string, as = source) => ({
  name: as,
  mimeType: MIME[as.split(".").pop()!] ?? "application/octet-stream",
  buffer: readFileSync(fixture(source)),
});

export const test = base.extend<{ page: Page }>({
  page: async ({ page }, provide) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(`console: ${message.text()}`);
    });
    await page.route("**/_vercel/**", (r) => r.fulfill({ contentType: "text/javascript", body: "" }));
    await provide(page);
    expect(problems, "browser errors during the test").toEqual([]);
  },
});

export { expect };

const startsWith = (bytes: Uint8Array, ...sig: (number | null)[]) => sig.every((b, i) => b === null || bytes[i] === b);
const ascii = (bytes: Uint8Array, at: number, length: number) => new TextDecoder().decode(bytes.subarray(at, at + length));

export function sniff(bytes: Uint8Array): string {
  if (startsWith(bytes, 0x89, 0x50, 0x4e, 0x47)) return "png";
  if (startsWith(bytes, 0xff, 0xd8, 0xff)) return "jpg";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return "webp";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WAVE") return "wav";
  if (ascii(bytes, 0, 3) === "GIF") return "gif";
  if (ascii(bytes, 0, 2) === "BM") return "bmp";
  if (startsWith(bytes, 0x49, 0x49, 0x2a, 0x00) || startsWith(bytes, 0x4d, 0x4d, 0x00, 0x2a)) return "tiff";
  if (startsWith(bytes, 0x00, 0x00, 0x01, 0x00)) return "ico";
  if (ascii(bytes, 0, 4) === "%PDF") return "pdf";
  if (ascii(bytes, 0, 4) === "fLaC") return "flac";
  if (ascii(bytes, 0, 4) === "OggS") return "ogg";
  const frame = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
  if (ascii(bytes, 0, 3) === "ID3" || (frame && ((bytes[1] >> 1) & 3) === 1)) return "mp3";
  if (frame && ((bytes[1] >> 1) & 3) === 0) return "aac";
  if (ascii(bytes, 4, 4) === "ftyp") return ascii(bytes, 8, 4).startsWith("avi") ? "avif" : "mp4";
  if (startsWith(bytes, 0x1a, 0x45, 0xdf, 0xa3)) return "webm";
  if (startsWith(bytes, 0x50, 0x4b, 0x03, 0x04)) return "zip";
  return "unknown";
}

export async function openApp(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

export async function addFiles(page: Page, ...names: string[]) {
  const before = await rows(page).count();
  await page.locator('input[type="file"]').setInputFiles(names.map(fixture));
  await expect(rows(page)).toHaveCount(before + names.length);
}

export const SIZE = /\d+ ?(bytes?|kB|MB)/;

export const rows = (page: Page) => page.getByRole("list", { name: "Files on the converter" }).getByRole("listitem");

export const row = (page: Page, name: string) => rows(page).filter({ hasText: name });

export const status = (page: Page) => page.locator("p[role=status]");

export async function pick(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
  await expect(page.getByRole("combobox", { name: label })).toHaveText(option);
}

export async function convertAndDownload(page: Page, button: "Download" | "Download zip" = "Download"): Promise<Download> {
  await page.getByRole("button", { name: "Convert", exact: true }).click();
  await expect(status(page)).toContainText("Your download is ready");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: button, exact: true }).click();
  return download;
}

export async function bytesOf(download: Download): Promise<Uint8Array> {
  return new Uint8Array(readFileSync((await download.path())!));
}

export async function unzip(download: Download): Promise<Record<string, Uint8Array>> {
  return unzipSync(await bytesOf(download));
}
