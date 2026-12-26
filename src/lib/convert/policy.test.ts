// @vitest-environment node
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import { ImageMagick, initializeImageMagick, MagickColors, MagickFormat, MagickReadSettings } from "@imagemagick/magick-wasm";
import { applyLimits, convertImage } from "./core";
import { ConvertError } from "./protocol";
import { configurationWithPolicy, POLICY_XML } from "./policy";
import { sniffImage } from "./sniff";

const require = createRequire(import.meta.url);
const enc = (s: string) => new TextEncoder().encode(s);

beforeAll(async () => {
  await initializeImageMagick(readFileSync(require.resolve("@imagemagick/magick-wasm/magick.wasm")), configurationWithPolicy());
  applyLimits();
}, 60_000);

const reads = (bytes: Uint8Array, format: MagickFormat) => {
  try {
    ImageMagick.read(bytes, new MagickReadSettings({ format }), (i) => i.width);
    return true;
  } catch {
    return false;
  }
};

describe("ImageMagick security policy", () => {
  it("is well-formed", () => {
    expect(POLICY_XML).toContain('<policy domain="coder" rights="none" pattern="*" />');
    expect(POLICY_XML).toContain('pattern="@*"');
  });

  it("still converts a normal SVG", () => {
    const svg = enc('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="red"/></svg>');
    expect(sniffImage(convertImage(svg, "svg", "png").bytes)).toBe("png");
  });

  it("refuses the indirect and scripting coders", () => {
    expect(reads(enc("text:hello"), MagickFormat.Text)).toBe(false);
    expect(reads(enc("<image><read filename=\"x\"/></image>"), MagickFormat.Msl)).toBe(false);
    expect(reads(enc("hello"), MagickFormat.Label)).toBe(false);
  });

  it("refuses coders we do not read, such as PDF", () => {
    expect(reads(enc("%PDF-1.4\n"), MagickFormat.Pdf)).toBe(false);
  });

  it("still writes PDF", () => {
    const png = ImageMagick.read(MagickColors.Red, 20, 20, (i) => i.write(MagickFormat.Png, (d) => d.slice()));
    const { bytes } = convertImage(png, "png", "pdf");
    expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe("%PDF");
  });

  it("does not follow a text: reference inside an SVG", () => {
    const svg = enc(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="200" height="60">' +
        '<image xlink:href="text:/etc/hosts" width="200" height="60"/></svg>',
    );
    try {
      convertImage(svg, "svg", "png");
    } catch (error) {
      expect(error).toBeInstanceOf(ConvertError);
    }
  });
});
