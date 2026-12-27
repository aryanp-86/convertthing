import ImageTracer from "imagetracerjs";

export const TRACE_MAX_SIDE = 1024;
export const SVG_MIME = "image/svg+xml";

const TRACE_OPTIONS = { numberofcolors: 24, colorquantcycles: 3, pathomit: 8, ltres: 1, qtres: 1, roundcoords: 1, viewbox: true, desc: false };
const CHUNK = 0x8000;
const encoder = new TextEncoder();

function base64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += CHUNK) text += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(text);
}

export function traceSvg(rgba: Uint8Array, traceWidth: number, traceHeight: number, width: number, height: number): Uint8Array {
  const svg = ImageTracer.imagedataToSVG({ width: traceWidth, height: traceHeight, data: rgba }, TRACE_OPTIONS);
  return encoder.encode(svg.replace("<svg ", `<svg width="${width}" height="${height}" `));
}

export function embedSvg(image: Uint8Array, mime: string, width: number, height: number): Uint8Array {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<image width="${width}" height="${height}" xlink:href="data:${mime};base64,${base64(image)}"/></svg>\n`;
  return encoder.encode(svg);
}
