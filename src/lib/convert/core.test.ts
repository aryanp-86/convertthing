// @vitest-environment node
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import { Drawables, ImageMagick, initializeImageMagick, type IMagickColor, MagickColors, MagickFormat, MagickImage, MagickImageCollection, MagickReadSettings, NoiseType, Orientation } from "@imagemagick/magick-wasm";
import { applyLimits, convertImage, framesToGif } from "./core";
import { configurationWithPolicy } from "./policy";
import { ResourceLimits } from "@imagemagick/magick-wasm";
import { ConvertError, type ImageFormat, type TargetFormat } from "./protocol";
import { sniffImage } from "./sniff";

const require = createRequire(import.meta.url);
const SOURCES: ImageFormat[] = ["png", "jpg", "webp", "avif", "gif", "bmp", "tiff", "ico"];
const TARGETS: TargetFormat[] = ["png", "jpg", "webp", "avif", "gif", "bmp", "tiff", "ico", "pdf"];
const WRITE_AS: Record<string, MagickFormat> = {
  png: MagickFormat.Png,
  jpg: MagickFormat.Jpeg,
  webp: MagickFormat.WebP,
  avif: MagickFormat.Avif,
  gif: MagickFormat.Gif,
  bmp: MagickFormat.Bmp,
  tiff: MagickFormat.Tiff,
  ico: MagickFormat.Ico,
};

const make = (format: ImageFormat, w = 40, h = 24, color: IMagickColor = MagickColors.Orange): Uint8Array =>
  ImageMagick.read(color, w, h, (image) => image.write(WRITE_AS[format], (d) => d.slice()));

const frames = (bytes: Uint8Array, format: ImageFormat) =>
  ImageMagick.readCollection(bytes, new MagickReadSettings({ format: WRITE_AS[format] }), (c) => c.length);

let oversize: Uint8Array;

beforeAll(async () => {
  await initializeImageMagick(readFileSync(require.resolve("@imagemagick/magick-wasm/magick.wasm")), configurationWithPolicy());
  oversize = ImageMagick.read(MagickColors.Red, 25000, 10, (i) => i.write(MagickFormat.Bmp, (d) => d.slice()));
  applyLimits();
}, 60_000);

describe("convertImage matrix", () => {
  for (const from of SOURCES) {
    for (const to of TARGETS) {
      it(`${from} to ${to}`, () => {
        const { bytes } = convertImage(make(from), from, to);
        if (to === "pdf") expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe("%PDF");
        else expect(sniffImage(bytes)).toBe(to);
      });
    }
  }
});

describe("convertImage rules", () => {
  it("flattens transparency onto white for jpg", () => {
    const png = make("png", 20, 20, MagickColors.Transparent);
    const { bytes } = convertImage(png, "png", "jpg");
    const pixel = ImageMagick.read(bytes, (image) => image.getPixels((p) => Array.from(p.getPixel(2, 2)!)));
    expect(pixel.length).toBeGreaterThan(0);
    expect(pixel.every((v) => v > 250)).toBe(true);
  });

  const gif3 = () => {
    const collection = MagickImageCollection.create();
    for (const color of [MagickColors.Red, MagickColors.Green, MagickColors.Blue]) {
      const frame = MagickImage.create(color, 16, 16);
      frame.animationDelay = 10;
      collection.push(frame);
    }
    const bytes = collection.write(MagickFormat.Gif, (d) => d.slice());
    collection.dispose();
    return bytes;
  };

  it("keeps all frames for gif to webp and gif to gif", () => {
    const source = gif3();
    expect(frames(source, "gif")).toBe(3);
    expect(frames(convertImage(source, "gif", "webp").bytes, "webp")).toBe(3);
    expect(frames(convertImage(source, "gif", "gif").bytes, "gif")).toBe(3);
  });

  it("keeps the first frame only for png", () => {
    expect(frames(convertImage(gif3(), "gif", "png").bytes, "png")).toBe(1);
  });

  it("writes one pdf page per frame and one tiff directory per frame", () => {
    const pdf = convertImage(gif3(), "gif", "pdf").bytes;
    expect((new TextDecoder("latin1").decode(pdf).match(/\/Type\s*\/Page\b/g) ?? []).length).toBe(3);
    expect(frames(convertImage(gif3(), "gif", "tiff").bytes, "tiff")).toBe(3);
  });

  const pdfField = (pdf: Uint8Array, key: string): string | undefined => {
    const text = new TextDecoder("latin1").decode(pdf);
    const hex = text.match(new RegExp(`/${key}\\s*<([0-9A-Fa-f]+)>`))?.[1];
    if (hex) {
      const bytes = hex.match(/../g)!.map((b) => parseInt(b, 16));
      return new TextDecoder("utf-16be").decode(new Uint8Array(bytes.slice(2)));
    }
    return text.match(new RegExp(`/${key}\\s*\\(([^)]*)\\)`))?.[1];
  };
  const pdfMetadata = (pdf: Uint8Array) => ["Title", "Author", "Producer"].map((k) => pdfField(pdf, k) ?? "").join("|");
  const rawLatin1 = (pdf: Uint8Array) => new TextDecoder("latin1").decode(pdf);

  it("writes the title, author and producer into pdf metadata without magick names", () => {
    const pdf = convertImage(make("png"), "png", "pdf", { title: "photo" }).bytes;
    expect(pdfField(pdf, "Title")).toBe("photo");
    expect(pdfField(pdf, "Author")).toBe("convertthing");
    expect(pdfField(pdf, "Producer")).toBe("convertthing");
    expect(pdfMetadata(pdf)).not.toMatch(/magick/i);
    expect(rawLatin1(pdf)).not.toMatch(/magick/i);
  });

  it("round-trips a unicode pdf title", () => {
    const pdf = convertImage(make("png"), "png", "pdf", { title: "फोटो (1)" }).bytes;
    expect(pdfField(pdf, "Title")).toBe("फोटो (1)");
  });

  it("sets the pdf title for multi-frame input", () => {
    const pdf = convertImage(gif3(), "gif", "pdf", { title: "anim" }).bytes;
    expect(pdfField(pdf, "Title")).toBe("anim");
  });

  it("leaves no magick name in pdf metadata when no title is given", () => {
    const pdf = convertImage(make("png"), "png", "pdf").bytes;
    expect(pdfMetadata(pdf)).not.toMatch(/magick/i);
    expect(rawLatin1(pdf)).not.toMatch(/magick/i);
    expect(pdf.some((_, i) => i + 10 < pdf.length && [0x6d, 0, 0x61, 0, 0x67].every((b, k) => pdf[i + k] === b))).toBe(false);
  });

  it("caps ico at 256 without upscaling", () => {
    const wide = convertImage(make("png", 600, 300), "png", "ico").bytes;
    const [w, h] = ImageMagick.read(wide, new MagickReadSettings({ format: MagickFormat.Ico }), (i) => [i.width, i.height]);
    expect(w).toBeLessThanOrEqual(256);
    expect(Math.abs(w / h - 2)).toBeLessThan(0.05);
    const small = convertImage(make("png", 32, 32), "png", "ico").bytes;
    const [sw, sh] = ImageMagick.read(small, new MagickReadSettings({ format: MagickFormat.Ico }), (i) => [i.width, i.height]);
    expect([sw, sh]).toEqual([32, 32]);
  });

  it("applies EXIF orientation before writing", () => {
    const plain = make("jpg", 40, 24);
    const tiff = [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
    const payload = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
    const length = payload.length + 2;
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 255, ...payload, ...plain.subarray(2)]);
    expect(ImageMagick.read(jpg, (i) => i.orientation)).toBe(Orientation.RightTop);
    const { bytes } = convertImage(jpg, "jpg", "png");
    const [w, h] = ImageMagick.read(bytes, (i) => [i.width, i.height]);
    expect([w, h]).toEqual([24, 40]);
  });

  it("rejects garbage labelled png as unreadable", () => {
    const run = () => convertImage(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), "png", "jpg");
    expect(run).toThrow(ConvertError);
    try {
      run();
    } catch (error) {
      expect((error as ConvertError).code).toBe("unreadable");
    }
  });

  it("rejects oversize dimensions as too_large", () => {
    try {
      convertImage(oversize, "bmp", "png");
      throw new Error("did not throw");
    } catch (error) {
      expect(error).toBeInstanceOf(ConvertError);
      expect((error as ConvertError).code).toBe("too_large");
    }
  });
});

describe("svg output", () => {
  const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
  const squares = (w: number, h: number) => {
    const image = MagickImage.create(MagickColors.Blue, w, h);
    new Drawables().fillColor(MagickColors.Red).rectangle(w / 4, h / 4, (w * 3) / 4, (h * 3) / 4).draw(image);
    const bytes = image.write(MagickFormat.Png, (d) => d.slice());
    image.dispose();
    return bytes;
  };
  const embedded = (svg: string) => {
    const [, mime, data] = svg.match(/xlink:href="data:([^;]+);base64,([^"]+)"/)!;
    return { mime, bytes: Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) };
  };

  for (const from of SOURCES) {
    for (const to of ["svg", "svg-embed"] as const) {
      it(`${from} to ${to}`, () => {
        const { bytes, mime } = convertImage(make(from), from, to);
        expect(mime).toBe("image/svg+xml");
        expect(text(bytes)).toMatch(/^<svg /);
        expect(sniffImage(bytes)).toBe("svg");
      });
    }
  }

  it("traces shapes into coloured paths sized like the source", () => {
    const svg = text(convertImage(squares(80, 60), "png", "svg").bytes);
    expect(svg).toContain('width="80" height="60" viewBox="0 0 80 60"');
    expect(svg).not.toContain("<image");
    expect(new Set(svg.match(/fill="rgb\([^)]*\)"/g)).size).toBeGreaterThanOrEqual(2);
    expect(svg).toMatch(/<path /);
  });

  it("scales a large image down for tracing but keeps its size", () => {
    const svg = text(convertImage(squares(3000, 2000), "png", "svg").bytes);
    expect(svg).toContain('width="3000" height="2000" viewBox="0 0 1024 683"');
  });

  it("uses only the first frame of an animation", () => {
    const collection = MagickImageCollection.create();
    collection.push(MagickImage.create(MagickColors.Blue, 40, 40));
    collection.push(MagickImage.create(MagickColors.Red, 40, 40));
    const gif = collection.write(MagickFormat.Gif, (d) => d.slice());
    collection.dispose();
    const { bytes } = embedded(text(convertImage(gif, "gif", "svg-embed").bytes));
    const [r, g, b] = ImageMagick.read(bytes, (i) => i.getPixels((p) => Array.from(p.getPixel(2, 2)!)));
    expect([r, g, b]).toEqual([0, 0, 255]);
  });

  it("embeds png sources as png and jpg sources as jpeg", () => {
    const png = embedded(text(convertImage(make("png", 40, 24), "png", "svg-embed").bytes));
    expect(png.mime).toBe("image/png");
    expect(sniffImage(png.bytes)).toBe("png");
    const jpg = embedded(text(convertImage(make("jpg", 40, 24), "jpg", "svg-embed").bytes));
    expect(jpg.mime).toBe("image/jpeg");
    expect(sniffImage(jpg.bytes)).toBe("jpg");
    const svg = text(convertImage(make("webp", 40, 24), "webp", "svg-embed").bytes);
    expect(svg).toContain('width="40" height="24" viewBox="0 0 40 24"');
    expect(embedded(svg).mime).toBe("image/png");
  });

  it("applies EXIF orientation before measuring", () => {
    const plain = make("jpg", 40, 24);
    const tiff = [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
    const payload = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
    const length = payload.length + 2;
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 255, ...payload, ...plain.subarray(2)]);
    expect(text(convertImage(jpg, "jpg", "svg-embed").bytes)).toContain('width="24" height="40"');
    expect(text(convertImage(jpg, "jpg", "svg").bytes)).toContain('width="24" height="40"');
  });

  it("traces transparent areas as invisible", () => {
    const svg = text(convertImage(make("png", 20, 20, MagickColors.Transparent), "png", "svg").bytes);
    const opacities = [...svg.matchAll(/ opacity="([^"]+)"/g)].map((m) => m[1]);
    expect(opacities.length).toBeGreaterThan(0);
    expect(opacities.every((o) => o === "0")).toBe(true);
  });

  it("rejects an oversize image as too_large", () => {
    expect(() => convertImage(oversize, "bmp", "svg")).toThrow(ConvertError);
  });
});

describe("framesToGif", () => {
  it("builds a looping gif from RGBA frames", () => {
    const w = 8;
    const h = 6;
    const solid = (r: number, g: number, b: number) => {
      const px = new Uint8Array(w * h * 4);
      for (let i = 0; i < px.length; i += 4) px.set([r, g, b, 255], i);
      return px;
    };
    const { bytes, mime } = framesToGif([solid(255, 0, 0), solid(0, 255, 0), solid(0, 0, 255)], w, h, 8);
    expect(mime).toBe("image/gif");
    expect(sniffImage(bytes)).toBe("gif");
    const info = ImageMagick.readCollection(bytes, new MagickReadSettings({ format: MagickFormat.Gif }), (c) => ({
      count: c.length,
      delays: c.map((i) => i.animationDelay),
      loops: c[0].animationIterations,
      size: [c[0].width, c[0].height],
    }));
    expect(info.count).toBe(3);
    expect(info.delays).toEqual([8, 8, 8]);
    expect(info.loops).toBe(0);
    expect(info.size).toEqual([w, h]);
  });

  it("refuses frame sets over the memory budget", () => {
    expect(() => framesToGif(new Array(200).fill(new Uint8Array(1)), 1000, 800, 8)).toThrow(ConvertError);
  });
});

describe("memory bound", () => {
  const bigGif = () => {
    const collection = MagickImageCollection.create();
    for (let i = 0; i < 10; i++) {
      const frame = MagickImage.create(i % 2 ? MagickColors.Red : MagickColors.Blue, 1000, 1000);
      frame.animationDelay = 5;
      collection.push(frame);
    }
    const bytes = collection.write(MagickFormat.Gif, (d) => d.slice());
    collection.dispose();
    return bytes;
  };

  it("rejects an animation whose decoded frames exceed the cap", () => {
    const gif = bigGif();
    try {
      convertImage(gif, "gif", "gif", { maxTotalPixels: 5_000_000 });
      throw new Error("did not throw");
    } catch (error) {
      expect(error).toBeInstanceOf(ConvertError);
      expect((error as ConvertError).code).toBe("too_large");
    }
  });

  it("counts only the first frame for single-frame targets", () => {
    const gif = bigGif();
    const { bytes } = convertImage(gif, "gif", "png", { maxTotalPixels: 5_000_000 });
    expect(sniffImage(bytes)).toBe("png");
  });

  it("accepts the same animation under a larger cap", () => {
    const { bytes } = convertImage(bigGif(), "gif", "webp", { maxTotalPixels: 50_000_000 });
    expect(sniffImage(bytes)).toBe("webp");
  });
});

describe("pixel cache limits", () => {
  it("turns an exhausted pixel cache into a clean too_large error", () => {
    const bmp = ImageMagick.read(MagickColors.Red, 4000, 4000, (i) => i.write(MagickFormat.Bmp, (d) => d.slice()));
    ResourceLimits.memory = BigInt(32 * 1024 * 1024);
    ResourceLimits.disk = BigInt(8 * 1024 * 1024);
    try {
      convertImage(bmp, "bmp", "png");
      throw new Error("did not throw");
    } catch (error) {
      expect(error).toBeInstanceOf(ConvertError);
      expect((error as ConvertError).code).toBe("too_large");
    } finally {
      applyLimits();
    }
  });
});

describe("convertImage quality", () => {
  let noisy: Uint8Array;
  beforeAll(() => {
    noisy = ImageMagick.read(MagickColors.Gray, 96, 96, (image) => {
      image.addNoise(NoiseType.Random);
      return image.write(MagickFormat.Png, (d) => d.slice());
    });
  });
  const qualityOf = (bytes: Uint8Array, format: MagickFormat) =>
    ImageMagick.read(bytes, new MagickReadSettings({ format }), (image) => image.quality);
  const size = (to: TargetFormat, quality?: number) => convertImage(noisy, "png", to, { quality }).bytes.length;

  it("uses the format default when no quality is given", () => {
    expect(qualityOf(convertImage(noisy, "png", "jpg").bytes, MagickFormat.Jpeg)).toBe(90);
  });

  it("writes jpg at the requested quality", () => {
    expect(qualityOf(convertImage(noisy, "png", "jpg", { quality: 50 }).bytes, MagickFormat.Jpeg)).toBe(50);
    expect(size("jpg", 50)).toBeLessThan(size("jpg", 95));
  });

  it("writes webp smaller at lower quality", () => {
    expect(size("webp", 50)).toBeLessThan(size("webp", 95));
  });

  it("ignores quality for a png target", () => {
    expect(Array.from(convertImage(noisy, "png", "png", { quality: 50 }).bytes)).toEqual(Array.from(convertImage(noisy, "png", "png").bytes));
  });
});
