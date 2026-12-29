import {
  AlphaAction,
  ImageMagick,
  MagickColors,
  MagickFormat,
  MagickGeometry,
  MagickImage,
  MagickImageCollection,
  MagickReadSettings,
  ResourceLimits,
  type IMagickImage,
  type MagickFormat as MagickFormatName,
} from "@imagemagick/magick-wasm";
import { DEFAULT_MAX_PIXELS } from "./limits";
import { ConvertError, type ImageFormat, type SvgTarget, type TargetFormat } from "./protocol";
import { DEFAULT_QUALITY, isQualityTarget } from "./quality";
import { embedSvg, SVG_MIME, TRACE_MAX_SIDE, traceSvg } from "./svg-write";

const READ: Record<ImageFormat, MagickFormatName> = {
  png: MagickFormat.Png,
  jpg: MagickFormat.Jpeg,
  gif: MagickFormat.Gif,
  webp: MagickFormat.WebP,
  bmp: MagickFormat.Bmp,
  tiff: MagickFormat.Tiff,
  ico: MagickFormat.Ico,
  avif: MagickFormat.Avif,
  heic: MagickFormat.Heic,
  jxl: MagickFormat.Jxl,
  svg: MagickFormat.Msvg,
};

const WRITE: Record<Exclude<TargetFormat, SvgTarget>, { format: MagickFormatName; mime: string }> = {
  png: { format: MagickFormat.Png, mime: "image/png" },
  jpg: { format: MagickFormat.Jpeg, mime: "image/jpeg" },
  webp: { format: MagickFormat.WebP, mime: "image/webp" },
  avif: { format: MagickFormat.Avif, mime: "image/avif" },
  gif: { format: MagickFormat.Gif, mime: "image/gif" },
  bmp: { format: MagickFormat.Bmp, mime: "image/bmp" },
  tiff: { format: MagickFormat.Tiff, mime: "image/tiff" },
  ico: { format: MagickFormat.Ico, mime: "image/x-icon" },
  pdf: { format: MagickFormat.Pdf, mime: "application/pdf" },
};

const MULTI = new Set<TargetFormat>(["gif", "webp", "tiff", "pdf"]);
const ICO_MAX = 256;

export const LIMITS = { width: 20000, height: 20000, area: 200_000_000, frames: 500 };

const MIB = 1024 * 1024;

export const MEMORY_LIMITS = {
  normal: { memory: BigInt(1024 * MIB), disk: BigInt(512 * MIB) },
  low: { memory: BigInt(512 * MIB), disk: BigInt(256 * MIB) },
};

export function applyLimits(lowMemory = false) {
  ResourceLimits.width = BigInt(LIMITS.width);
  ResourceLimits.height = BigInt(LIMITS.height);
  ResourceLimits.area = BigInt(LIMITS.area);
  ResourceLimits.listLength = BigInt(LIMITS.frames);
  const { memory, disk } = lowMemory ? MEMORY_LIMITS.low : MEMORY_LIMITS.normal;
  ResourceLimits.memory = memory;
  ResourceLimits.disk = disk;
}

const MAGICK_MESSAGE = /@ (error|warning)\/|Exceeds|ImproperImageHeader|CorruptImage/;

export function isFatal(error: unknown): boolean {
  if (error instanceof ConvertError) return false;
  if (error instanceof WebAssembly.RuntimeError || error instanceof RangeError) return true;
  return !(error instanceof Error && MAGICK_MESSAGE.test(error.message));
}

function toConvertError(error: unknown): ConvertError {
  if (error instanceof ConvertError) return error;
  const text = error instanceof Error ? error.message : String(error);
  if (/ExceedsLimit|ResourceLimit|MemoryAllocation|CacheResources|ListLength|too large/i.test(text))
    return new ConvertError("too_large", "Image is too large to convert");
  if (/ImproperImageHeader|CorruptImage|NoDecodeDelegate|MissingDelegate|UnableToRead|InsufficientImageData|UnexpectedEnd|ReadPNG|ReadJPEG|corrupt|not a readable/i.test(text))
    return new ConvertError("unreadable", "Not a readable image");
  return new ConvertError("failed", "Conversion failed");
}

const PDF_AUTHOR = "convertthing";

function prepare(image: IMagickImage, to: TargetFormat, title = "", quality?: number) {
  image.autoOrient();
  if (to === "pdf") {
    image.settings.setDefine(MagickFormat.Pdf, "title", title);
    image.settings.setDefine(MagickFormat.Pdf, "author", PDF_AUTHOR);
    image.settings.setDefine(MagickFormat.Pdf, "producer", PDF_AUTHOR);
  }
  if (to === "jpg") {
    image.backgroundColor = MagickColors.White;
    image.alpha(AlphaAction.Remove);
  }
  if (to === "ico" && (image.width > ICO_MAX || image.height > ICO_MAX)) {
    image.resize(new MagickGeometry(ICO_MAX, ICO_MAX));
  }
  if (isQualityTarget(to)) image.quality = quality ?? DEFAULT_QUALITY[to];
}


function toSvg(image: IMagickImage, from: ImageFormat, to: SvgTarget): Uint8Array {
  image.autoOrient();
  const { width, height } = image;
  if (to === "svg-embed") {
    const jpeg = from === "jpg";
    const bytes = image.write(jpeg ? MagickFormat.Jpeg : MagickFormat.Png, (data) => data.slice());
    return embedSvg(bytes, jpeg ? "image/jpeg" : "image/png", width, height);
  }
  if (Math.max(width, height) > TRACE_MAX_SIDE) image.resize(new MagickGeometry(TRACE_MAX_SIDE, TRACE_MAX_SIDE));
  image.depth = 8;
  const pixels = image.write(MagickFormat.Rgba, (data) => data.slice());
  return traceSvg(pixels, image.width, image.height, width, height);
}

function decodedPixels(input: Uint8Array, settings: MagickReadSettings, firstFrameOnly: boolean): number {
  const frames = MagickImageCollection.create();
  try {
    frames.ping(input, settings);
    let total = 0;
    for (const frame of frames) {
      total += Math.max(frame.width, frame.page.width) * Math.max(frame.height, frame.page.height);
      if (firstFrameOnly) break;
    }
    return total;
  } finally {
    frames.dispose();
  }
}

export function convertImage(
  input: Uint8Array,
  from: ImageFormat,
  to: TargetFormat,
  options: { maxTotalPixels?: number; title?: string; quality?: number } = {},
): { bytes: Uint8Array; mime: string } {
  try {
    const settings = new MagickReadSettings({ format: READ[from] });
    if (decodedPixels(input, settings, !MULTI.has(to)) > (options.maxTotalPixels ?? DEFAULT_MAX_PIXELS)) {
      throw new ConvertError("too_large", "Image is too large to convert");
    }
    if (to === "svg" || to === "svg-embed") {
      settings.frameIndex = 0;
      settings.frameCount = 1;
      return ImageMagick.read(input, settings, (image) => ({ bytes: toSvg(image, from, to), mime: SVG_MIME }));
    }
    const target = WRITE[to];
    if (MULTI.has(to)) {
      return ImageMagick.readCollection(input, settings, (images) => {
        if (images.length > 1 && (to === "gif" || to === "webp")) images.coalesce();
        for (const image of images) prepare(image, to, options.title, options.quality);
        return images.write(target.format, (data) => ({ bytes: data.slice(), mime: target.mime }));
      });
    }
    settings.frameIndex = 0;
    settings.frameCount = 1;
    return ImageMagick.read(input, settings, (image) => {
      prepare(image, to, options.title, options.quality);
      return image.write(target.format, (data) => ({ bytes: data.slice(), mime: target.mime }));
    });
  } catch (error) {
    if (isFatal(error)) throw error;
    throw toConvertError(error);
  }
}


export function framesToGif(
  frames: Uint8Array[],
  width: number,
  height: number,
  delayCs: number,
): { bytes: Uint8Array; mime: string } {
  if (frames.length * width * height * 4 > 150 * 1024 * 1024) throw new ConvertError("too_large", "Image is too large to convert");
  try {
    const collection = MagickImageCollection.create();
    try {
      for (const pixels of frames) {
        const image = MagickImage.create(pixels, new MagickReadSettings({ format: MagickFormat.Rgba, width, height }));
        image.animationDelay = delayCs;
        image.animationIterations = 0;
        collection.push(image);
      }
      collection.optimizePlus();
      return collection.write(MagickFormat.Gif, (data) => ({ bytes: data.slice(), mime: "image/gif" }));
    } finally {
      collection.dispose();
    }
  } catch (error) {
    if (isFatal(error)) throw error;
    throw toConvertError(error);
  }
}
