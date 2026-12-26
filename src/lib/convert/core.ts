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
import { ConvertError, type ImageFormat, type TargetFormat } from "./protocol";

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
  svg: MagickFormat.Svg,
};

const WRITE: Record<TargetFormat, { format: MagickFormatName; mime: string }> = {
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

const QUALITY: Partial<Record<TargetFormat, number>> = { jpg: 88, webp: 85, avif: 65 };
const MULTI = new Set<TargetFormat>(["gif", "webp", "tiff", "pdf"]);
const ICO_MAX = 256;

export const LIMITS = { width: 20000, height: 20000, area: 200_000_000, frames: 500 };

export function applyLimits() {
  ResourceLimits.width = BigInt(LIMITS.width);
  ResourceLimits.height = BigInt(LIMITS.height);
  ResourceLimits.area = BigInt(LIMITS.area);
  ResourceLimits.listLength = BigInt(LIMITS.frames);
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

function prepare(image: IMagickImage, to: TargetFormat) {
  image.autoOrient();
  if (to === "jpg") {
    image.backgroundColor = MagickColors.White;
    image.alpha(AlphaAction.Remove);
  }
  if (to === "ico" && (image.width > ICO_MAX || image.height > ICO_MAX)) {
    image.resize(new MagickGeometry(ICO_MAX, ICO_MAX));
  }
  const quality = QUALITY[to];
  if (quality) image.quality = quality;
}

export function convertImage(
  input: Uint8Array,
  from: ImageFormat,
  to: TargetFormat,
): { bytes: Uint8Array; mime: string } {
  const target = WRITE[to];
  try {
    const settings = new MagickReadSettings({ format: READ[from] });
    if (MULTI.has(to)) {
      return ImageMagick.readCollection(input, settings, (images) => {
        if (images.length > 1 && (to === "gif" || to === "webp")) images.coalesce();
        for (const image of images) prepare(image, to);
        return images.write(target.format, (data) => ({ bytes: data.slice(), mime: target.mime }));
      });
    }
    settings.frameIndex = 0;
    settings.frameCount = 1;
    return ImageMagick.read(input, settings, (image) => {
      prepare(image, to);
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
